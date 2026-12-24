import { equity, isStock } from './stocks.mjs'
import { brokers } from './brokers.mjs'
import { openFinance } from './openfinance.mjs'
import { gzipSync } from 'node:zlib'

export const assets = ['BTC', 'ETH', 'SOL', 'HYPE']
const day = 86_400_000
const cache = new Map()

// Coalesce simultaneous requests, including across multiple tabs. A ticker that
// fails is remembered for a minute, and only a few tickers load at once, so
// nobody can use this server to flood Nasdaq or fill its memory.
let loadingStocks = 0
export function cached(key, ttl, read) {
  const hit = cache.get(key)
  if (hit?.until > Date.now()) return hit.value
  for (const [k, v] of cache) if (v.until <= Date.now()) cache.delete(k)
  const stock = key.startsWith('stock:')
  if (stock) {
    if (loadingStocks >= 4) return Promise.reject(new Error('Busy'))
    const saved = [...cache.keys()].filter((k) => k.startsWith('stock:'))
    if (saved.length >= 40) cache.delete(saved[0])
    loadingStocks++
  }
  const item = { until: Infinity }
  item.value = read()
    .then((result) => {
      item.until = Date.now() + ttl
      return result
    })
    .catch((error) => {
      if (stock) item.until = Date.now() + 60_000
      else cache.delete(key)
      throw error
    })
    .finally(() => {
      if (stock) loadingStocks--
    })
  cache.set(key, item)
  return item.value
}

// Pace public quote requests across tabs. Back off once if the venue throttles us.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let nextRead = 0
async function deribit(method, params, retry = true) {
  const delay = Math.max(0, nextRead - Date.now())
  nextRead = Date.now() + delay + 235
  if (delay) await sleep(delay)
  const url = new URL('https://www.deribit.com/api/v2/public/' + method)
  url.search = new URLSearchParams(params).toString()
  const res = await fetch(url, { signal: AbortSignal.timeout(7500), headers: { accept: 'application/json' } })
  if (res.status === 429 && retry) {
    const pause = Math.max(2, Number(res.headers.get('retry-after')) || 2)
    if (pause <= 6) {
      nextRead = Math.max(nextRead, Date.now() + pause * 1000)
      return deribit(method, params, false)
    }
  }
  if (!res.ok) throw new Error(method + ' HTTP ' + res.status)
  const body = await res.json()
  if (body.testnet || body.error || body.result == null) throw new Error('No production data from ' + method)
  return body.result
}

const instrument = (coin) => coin + '_USDC-PERPETUAL'
const params = { currency: 'USDC', kind: 'option' }

function instruments() {
  return cached('instruments', 900_000, async () => {
    const rows = await deribit('get_instruments', params)
    return new Map(
      rows
        .filter((r) => r.is_active && r.state === 'open' && r.instrument_type === 'linear')
        .map((r) => [r.instrument_name, r]),
    )
  })
}

export async function market() {
  return cached('chain', 12_000, async () => {
    const [specs, books, ...indices] = await Promise.all([
      instruments(),
      deribit('get_book_summary_by_currency', params),
      ...assets.map((symbol) => deribit('ticker', { instrument_name: instrument(symbol) }).catch(() => null)),
    ])
    const asOf = Math.max(...books.map((b) => b.creation_timestamp))
    if (!Number.isFinite(asOf) || Math.abs(Date.now() - asOf) > 80_000)
      throw new Error('Stale exchange timestamp')
    const markets = assets
      .map((symbol, i) => {
        const ticker = indices[i]
        const rows = books.filter(
          (b) =>
            b.base_currency === symbol &&
            b.quote_currency === 'USDC' &&
            specs.has(b.instrument_name) &&
            Math.abs(asOf - b.creation_timestamp) < 30_000,
        )
        const fresh = ticker && ticker.index_price > 0 && Math.abs(ticker.timestamp - asOf) < 30_000
        // Outside the delivery window the estimated delivery field follows the index.
        const spot = fresh ? ticker.index_price : rows[0]?.estimated_delivery_price
        if (!(spot > 0)) return null
        const options = []
        for (const b of rows) {
          const s = specs.get(b.instrument_name)
          if (
            !(
              s.expiration_timestamp > asOf &&
              s.strike > 0 &&
              s.min_trade_amount > 0 &&
              s.contract_size > 0 &&
              b.mark_iv > 0 &&
              b.underlying_price > 0 &&
              b.mark_price >= 0
            )
          )
            continue
          options.push({
            id: b.instrument_name,
            side: s.option_type,
            expiry: s.expiration_timestamp,
            strike: s.strike,
            bid: b.bid_price > 0 ? b.bid_price : null,
            ask: b.ask_price > 0 ? b.ask_price : null,
            mark: b.mark_price,
            iv: b.mark_iv,
            forward: b.underlying_price,
            mult: s.contract_size,
            step: s.min_trade_amount / s.contract_size,
            fee: s.taker_commission,
            daily: s.settlement_period === 'day',
            oi: b.open_interest,
            volume: b.volume,
          })
        }
        options.sort((a, b) => a.expiry - b.expiry || a.strike - b.strike)
        if (!options.some((o) => o.ask)) return null
        return {
          symbol,
          spot,
          estimated: !fresh,
          change: fresh ? (ticker.stats?.price_change ?? null) : null,
          options,
        }
      })
      .filter(Boolean)
    if (!markets.some((m) => m.symbol === 'BTC')) throw new Error('Empty option chain')
    return { asOf, markets }
  })
}

async function deliveries(coin) {
  return cached('delivery:' + coin, 90000, async () => {
    const index_name = coin.toLowerCase() + '_usdc'
    const prices = []
    for (let offset = 0; offset < 400; offset += 100) {
      const page = await deribit('get_delivery_prices', { index_name, count: 100, offset }).catch((error) => {
        if (!offset) throw error
        return null
      })
      if (!page?.data?.length) break
      prices.push(...page.data)
      if (page.data.length < 100 || prices.length >= page.records_total) break
    }
    const values = prices
      .map((d) => ({ time: Date.parse(d.date + 'T08:00:00Z'), price: d.delivery_price }))
      .filter((d) => d.price > 0 && d.time <= Date.now())
      .sort((a, b) => a.time - b.time)
    if (!values.length) throw new Error('No settlements')
    return values
  })
}

// Hourly bars also supply aligned 4 h and 12 h intervals. Use UTC buckets.
export async function candles(coin, daily = false) {
  return cached((daily ? 'daily:' : 'bars:') + coin, daily ? 600000 : 120000, async () => {
    const end = Date.now()
    const data = await deribit('get_tradingview_chart_data', {
      instrument_name: instrument(coin),
      start_timestamp: end - (daily ? 401 : 32) * day,
      end_timestamp: end,
      resolution: daily ? '1D' : '60',
    })
    const bars = data.ticks
      .map((time, i) => [time, data.open[i], data.high[i], data.low[i], data.close[i], data.volume[i] ?? 0])
      .filter((b) => b.every(Number.isFinite) && b[3] > 0 && b[0] <= end)
    if (bars.length < (daily ? 7 : 100) || end - bars.at(-1)[0] > (daily ? 2 * day : 2 * 3600000))
      throw new Error('Missing bars')
    return bars
  })
}

export async function api(req, res, next) {
  if (!req.url.startsWith('/api/')) return next()
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  const path = req.url.split('?')[0]
  if (path === '/api/of') return openFinance(req, res)
  if (path === '/api/brokers') return brokers(req, res)
  const coin = path.split('/').at(-1)
  const stock = isStock(coin) && path === '/api/stocks/' + coin
  const query = stock
    ? () => cached('stock:' + coin, 90_000, () => equity(coin))
    : path === '/api/market'
      ? market
      : assets.includes(coin) &&
        (path === '/api/bars/' + coin
          ? () => candles(coin)
          : path === '/api/daily/' + coin
            ? () => candles(coin, true)
            : path === '/api/delivery/' + coin
              ? () => deliveries(coin)
              : null)
  if (req.method !== 'GET' || !query) {
    res.writeHead(404).end('{}')
    return
  }
  try {
    const json = JSON.stringify(await query())
    if (req.headers['accept-encoding']?.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip')
      res.end(gzipSync(json, { level: 2 }))
    } else res.end(json)
  } catch (error) {
    console.warn(stock ? 'Nasdaq feed' : 'Deribit feed', error.message)
    res.writeHead(503).end(JSON.stringify({ error: 'No current data' }))
  }
}
