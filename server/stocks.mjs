// Read-only US market adapter. Only standard, unadjusted stock and ETF
// contracts are eligible. Never forward account information or use trade routes.
const day = 86400000
const etfs = new Set(
  'SPY QQQ IWM DIA GLD SLV USO TLT ARKK XLF XLE XLK XLV XBI VOO SMH SPXL TQQQ SQQQ IBIT BITO SOXL SOXS VTI IVV VXX HYG KRE EEM FXI'.split(
    ' ',
  ),
)
const early = new Set(['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24'])
const zone = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: '2-digit',
  hourCycle: 'h23',
})
const iso = (t) => new Date(t).toISOString().slice(0, 10)
const number = (v) => Number(String(v ?? '').replace(/[$,]/g, '')) || 0
function toUtc(date, hour, minutes = 0) {
  const noon = Date.parse(date + 'T12:00:00Z')
  return noon + ((hour - Number(zone.format(noon))) * 60 + minutes) * 60000
}
export const sessionClose = (date) => toUtc(date, early.has(date) ? 13 : 16)
const symbolPattern = /^[A-Z]{1,5}$/
export const isStock = (symbol) => symbolPattern.test(symbol)
const types = new Map()
async function nasdaq(symbol, path, params) {
  if (!isStock(symbol)) throw new Error('Invalid ticker')
  const preferred = types.get(symbol) || (etfs.has(symbol) ? 'etf' : 'stocks')
  for (const assetclass of [preferred, preferred === 'stocks' ? 'etf' : 'stocks']) {
    const query = new URLSearchParams({ assetclass, ...params })
    const res = await fetch('https://api.nasdaq.com/api/quote/' + symbol + '/' + path + '?' + query, {
      signal: AbortSignal.timeout(9500),
    })
    if (!res.ok) throw new Error('Nasdaq HTTP ' + res.status)
    const { data } = await res.json()
    if (data && (data.table?.rows?.length || data.tradesTable?.rows?.length)) {
      types.set(symbol, assetclass)
      return data
    }
  }
  throw new Error('No market data for ' + symbol)
}
function normal(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const p =
    0.3989422804014327 *
    Math.exp((-z * z) / 2) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z >= 0 ? 1 - p : p
}
export function implied(f, k, t, mid) {
  if (!(mid > 0 && mid < Math.min(f, k) && t > 0)) return null
  let lo = 0.001,
    hi = 5
  const s = f > k ? -1 : 1
  for (let j = 0; j < 32; j++) {
    const v = (hi + lo) / 2,
      sd = v * Math.sqrt(t),
      d = Math.log(f / k) / sd + sd / 2
    const model = s * (f * normal(s * d) - k * normal(s * (d - sd)))
    if (model < mid) lo = v
    else hi = v
  }
  return hi > 4.999 ? null : Math.round(hi * 10000) / 100
}
export function parseEquity(symbol, raw, now) {
  const text = raw.lastTrade || ''
  const match = text.match(
    /\$([\d,.]+).*?as of\s+([a-z]+\s+\d+,\s+\d{4})(?:\s+(\d+):(\d+)\s*(am|pm))?\s*(?:ET|EST|EDT)?\)/i,
  )
  if (!match) throw new Error('Missing Nasdaq timestamp')
  const spot = number(match[1])
  const tradeDate = iso(Date.parse(match[2] + ' UTC'))
  const dateOnly = !match[3]
  const asOf = dateOnly
    ? Math.min(now, sessionClose(tradeDate))
    : toUtc(tradeDate, (Number(match[3]) % 12) + (match[5].toUpperCase() === 'PM' ? 12 : 0), +match[4])
  if (tradeDate > iso(now) || !(spot > 0) || !Number.isFinite(asOf) || asOf > now + 60000)
    throw new Error('Invalid stock reference')
  const series = new Map()
  let expiry = 0
  const quote = (row, s) => {
    const bid = number(row[s + '_Bid']) || null,
      ask = number(row[s + '_Ask']) || null
    return {
      bid,
      ask,
      mid: bid && ask && ask >= bid ? (bid + ask) / 2 : null,
      volume: number(row[s + '_Volume']),
      oi: number(row[s + '_Openinterest']),
    }
  }
  for (const row of raw.table.rows) {
    if (row.expirygroup) {
      expiry = sessionClose(iso(Date.parse(row.expirygroup + ' UTC')))
      continue
    }
    if (!Number.isFinite(expiry) || expiry <= Math.max(now, asOf)) continue
    const strike = number(row.strike)
    const root = row.drillDownURL?.split('/').at(-1)?.replaceAll('-', '').toUpperCase()
    const standard =
      symbol +
      iso(expiry).slice(2).replaceAll('-', '') +
      'C' +
      String(Math.round(strike * 1000)).padStart(8, '0')
    if (!Number.isFinite(expiry) || !(strike > 0) || !root || root !== standard) continue
    if (!series.has(expiry)) series.set(expiry, [])
    series.get(expiry).push({ strike, c: quote(row, 'c'), p: quote(row, 'p') })
  }
  const options = []
  for (const [expiry, rows] of series) {
    const t = (expiry - asOf) / (365 * day)
    const near = rows
      .filter((r) => r.c.mid && r.p.mid)
      .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
      .slice(0, 7)
    const forwards = near.map((r) => r.strike + r.c.mid - r.p.mid).sort((a, b) => a - b)
    const forward = forwards[Math.floor(forwards.length / 2)] || spot
    const smile = rows
      .map((r) => ({ k: r.strike, iv: implied(forward, r.strike, t, (r.strike < forward ? r.p : r.c).mid) }))
      .filter((x) => x.iv)
    if (smile.length < 3) continue
    for (const { strike, c, p } of rows) {
      const adjacent = smile.reduce((a, b) => (Math.abs(a.k - strike) < Math.abs(b.k - strike) ? a : b))
      for (const [side, v] of [
        ['call', c],
        ['put', p],
      ]) {
        if (!v.ask && !v.bid) continue
        const id = symbol + '-' + iso(expiry).replaceAll('-', '') + '-' + strike + '-' + side[0].toUpperCase()
        options.push({
          equity: true,
          id,
          expiry,
          strike,
          side,
          bid: v.bid,
          ask: v.ask,
          oi: v.oi,
          volume: v.volume,
          mark: v.mid,
          iv: adjacent.iv,
          estimatedIv: adjacent.k !== strike,
          forward,
          mult: 100,
          step: 1,
          fee: 0,
          daily: false,
        })
      }
    }
  }
  if (!options.some((o) => o.side === 'call' && o.ask) || !options.some((o) => o.side === 'put' && o.ask))
    throw new Error('No standard equity series')
  options.sort((a, b) => a.expiry - b.expiry || a.strike - b.strike)
  return { symbol, equity: true, asOf, dateOnly, fetched: now, spot, change: null, estimated: false, options }
}
export async function equity(symbol) {
  const now = Date.now()
  const [raw, daily] = await Promise.all([
    nasdaq(symbol, 'option-chain', {
      limit: 5000,
      fromdate: iso(now),
      todate: iso(now + 90 * day),
      money: 'all',
      type: 'all',
    }),
    history(symbol, now).catch(() => []),
  ])
  const result = parseEquity(symbol, raw, Date.now())
  return { ...result, daily }
}

async function history(symbol, now) {
  const data = await nasdaq(symbol, 'historical', {
    fromdate: iso(now - 640 * day),
    todate: iso(now),
    limit: 600,
  })
  const series = new Map()
  for (const row of data.tradesTable.rows) {
    const ms = Date.parse(row.date + ' UTC')
    if (!Number.isFinite(ms) || sessionClose(iso(ms)) > now) continue
    const values = [row.open, row.high, row.low, row.close].map(number)
    if (values.every((n) => Number.isFinite(n) && n > 0)) series.set(ms, [ms, ...values, number(row.volume)])
  }
  return [...series.values()].sort((a, b) => a[0] - b[0])
}
