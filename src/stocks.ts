import { useEffect, useRef, useState } from 'react'
import { initial, expiries, type Market, type Idea, type Plan, round } from './trading'
import { loadIdea } from './data'

export const tickers: Record<string, string> = {
  SPY: 'S&P 500 ETF',
  QQQ: 'Nasdaq 100 ETF',
  NVDA: 'NVIDIA',
  AAPL: 'Apple',
  TSLA: 'Tesla',
  COIN: 'Coinbase',
  MSFT: 'Microsoft',
  AMZN: 'Amazon',
  IBIT: 'Bitcoin ETF',
  META: 'Meta',
}

export function stockInput(text: string) {
  const ticker = text.trim().toUpperCase()
  if (/^[A-Z]{1,5}$/.test(ticker)) return { symbol: ticker }
  try {
    const url = new URL(text)
    if (url.protocol !== 'https:' || !['www.coinbase.com', 'coinbase.com'].includes(url.hostname)) return
    const path = url.pathname.match(/^\/advanced-trade\/equity-options\/([a-z]{1,5})\/?$/i)
    const date = url.searchParams.get('expiry')
    if (path && (!date || /^\d{4}-\d\d-\d\d$/.test(date)))
      return { symbol: path[1].toUpperCase(), date: date ?? undefined }
  } catch {
    return
  }
}
export function coinbaseLink(symbol: string, expiry: number) {
  if (!/^[A-Z]{1,5}$/.test(symbol) || !Number.isFinite(expiry)) return
  return (
    'https://www.coinbase.com/advanced-trade/equity-options/' +
    symbol +
    '?expiry=' +
    new Date(expiry).toISOString().slice(0, 10)
  )
}
export function brokerDraft(symbol: string, p: Plan, limit: number, count: number) {
  return (
    'Use my connected Robinhood account to check this US option and prepare a preview only. Buy to open ' +
    count +
    ' ' +
    symbol +
    ' ' +
    new Date(p.long.expiry).toISOString().slice(0, 10) +
    ' $' +
    p.long.strike +
    ' ' +
    p.long.side +
    ' contract' +
    (count === 1 ? '' : 's') +
    ' (100 shares each). Day limit $' +
    limit.toFixed(2) +
    ' per share, maximum premium $' +
    round(count * 100 * limit).toFixed(2) +
    ' before fees. Verify the exact contract, current quote, buying power, fees and total cost. If anything differs or is unavailable, stop. Do not submit an order. Show me the details and wait for my separate confirmation.'
  )
}
export type Stock = Market & { equity: true; fetched: number; asOf: number }
export function useStock(apply: (i: Idea) => void, notify: (t: string) => void) {
  const [market, set] = useState<Stock>()
  const [pending, wait] = useState('')
  const [error, flag] = useState('')
  const [stale, mark] = useState(false)
  const active = useRef<AbortController | null>(null)
  const last = useRef('SPY')
  function stop() {
    active.current?.abort()
    active.current = null
    wait('')
    flag('')
  }
  function clear() {
    stop()
    set(undefined)
    mark(false)
  }
  async function load(symbol: string, options: { date?: string; refresh?: boolean; shared?: boolean } = {}) {
    if (!/^[A-Z]{1,5}$/.test(symbol)) return false
    stop()
    const request = new AbortController()
    active.current = request
    wait(symbol)
    try {
      const res = await fetch('/api/stocks/' + symbol, {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(18500)]),
        cache: 'no-store',
        credentials: 'omit',
      })
      if (!res.ok) throw Error()
      const data: Stock = await res.json()
      if (request.signal.aborted) return false
      if (
        data.symbol !== symbol ||
        data.equity !== true ||
        !(data.spot > 0) ||
        !Number.isFinite(data.fetched) ||
        !Number.isFinite(data.asOf) ||
        !expiries(data).length
      )
        throw Error()
      set(data)
      last.current = symbol
      mark(false)
      if (!options.refresh) {
        const idea = options.shared
          ? loadIdea({ markets: [data], asOf: data.fetched })
          : initial(data, data.fetched)
        if (options.date) {
          const exact = expiries(data).find((e) => new Date(e).toISOString().startsWith(options.date!))
          if (exact) idea.expiry = exact
          else notify('Requested expiry unavailable. Showing ' + symbol + ' with a listed expiry.')
        }
        apply(idea)
      }
      return true
    } catch {
      if (!request.signal.aborted) {
        if (options.refresh) mark(true)
        else flag('No current US option chain for ' + symbol + '. Try another ticker or retry.')
      }
      return false
    } finally {
      if (active.current === request) {
        active.current = null
        wait('')
      }
    }
  }
  useEffect(() => {
    if (!market) return
    function refresh() {
      if (!document.hidden && !active.current && market && Date.now() - market.fetched > 95000)
        void load(market.symbol, { refresh: true })
    }
    const id = window.setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [market])
  useEffect(() => () => active.current?.abort(), [])
  return { market, pending, error, stale, last, load, stop, clear }
}
