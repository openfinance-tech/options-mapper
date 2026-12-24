import { useCallback, useEffect, useRef, useState } from 'react'
import { cash, expiries, initial, payout, type Bar, type Feed, type Idea, type Position } from './trading'

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path, { signal: AbortSignal.timeout(13000), cache: 'no-store' })
  if (!res.ok) throw new Error('Unavailable')
  return await res.json()
}
export function useMarket() {
  const [feed, set] = useState<Feed>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [snapshot, setSnapshot] = useState(true)
  const busy = useRef(false)
  const refresh = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setLoading(true)
    try {
      const f = await get<Feed>('/api/market')
      if (
        Math.abs(f.asOf - Date.now()) > 90_000 ||
        !f.markets.length ||
        f.markets.some((m) => !expiries(m).length)
      )
        throw new Error('Stale feed')
      set((old) => ({
        ...f,
        markets: f.markets.map((m) => {
          const saved = old?.markets.find((x) => x.symbol === m.symbol)?.bars
          return { ...m, bars: saved?.length && f.asOf - saved.at(-1)![0] < 7200000 ? saved : undefined }
        }),
      }))
      setSnapshot(false)
      setError(false)
    } catch {
      setError(true)
    } finally {
      busy.current = false
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    get<Feed>('/snapshot.json')
      .then((s) => set((f) => f ?? s))
      .catch(() => {})
    refresh()
    const poll = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', poll)
    const id = setInterval(poll, 30000)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [refresh])
  return { feed, error, snapshot, loading, refresh }
}
export function useHistory(symbol: string, snapshot: boolean, daily = false) {
  const [state, set] = useState<{ symbol: string; bars: Bar[] }>()
  useEffect(() => {
    if (snapshot) return
    let cancelled = false
    const read = () => {
      if (!document.hidden)
        get<Bar[]>((daily ? '/api/daily/' : '/api/bars/') + symbol)
          .then((bars) => {
            if (!cancelled && bars.length) set({ symbol, bars })
          })
          .catch(() => {})
    }
    read()
    const timer = setInterval(read, daily ? 600000 : 120000)
    document.addEventListener('visibilitychange', read)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
    }
  }, [symbol, snapshot, daily])
  return state?.symbol === symbol ? state.bars : undefined
}

export function loadIdea(feed: Feed): Idea {
  const params = new URLSearchParams(location.hash.slice(1))
  const m = feed.markets.find((m) => m.symbol === params.get('asset')) ?? feed.markets[0]
  const idea = initial(m, feed.asOf)
  const expiry = Number(params.get('expiry')),
    budget = Number(params.get('budget')),
    target = Number(params.get('target'))
  if (
    !expiries(m).includes(expiry) ||
    !(budget >= 1 && budget <= 1e6 && target >= 0.01 && target <= m.spot * 4)
  )
    return idea
  const key = params.get('contract')
  const side = target >= m.spot ? 'call' : 'put'
  const chosen =
    key &&
    key.split('~').every((id) => m.options.some((q) => q.id === id && q.side === side && q.expiry === expiry))
      ? key
      : undefined
  const callMultiple = params.get('example') === '5' ? 5 : 3
  return { symbol: m.symbol, side, expiry, budget, target, chosen, callMultiple }
}
export function localLink(
  { symbol, expiry, target, budget, region, callMultiple }: Idea,
  key?: string,
  equity = false,
) {
  const params = new URLSearchParams({
    asset: symbol,
    expiry: String(expiry),
    target: String(target),
    budget: String(budget),
  })
  if (callMultiple === 5) params.set('example', '5')
  if (region) {
    params.set('low', String(region[0]))
    params.set('high', String(region[1]))
  }
  if (equity) params.set('market', 'stock')
  if (key) params.set('contract', key)
  return location.origin + location.pathname + '#' + params
}
const store = 'openfinance.options-mapper.paper.v1'
function read() {
  const data = JSON.parse(localStorage.getItem(store) || '[]', (_, v) => (v === 'uncapped' ? Infinity : v))
  if (!Array.isArray(data) || data.some((v) => !v?.id || !(v?.plan?.cost > 0) || !v?.idea?.symbol))
    throw new Error('Invalid history')
  return data as Position[]
}
function readOrEmpty() {
  try {
    return read()
  } catch {
    return []
  }
}
export function usePositions() {
  const [items, set] = useState(readOrEmpty)
  const update = useCallback((fn: (a: Position[]) => Position[]) => {
    try {
      const next = fn(read())
      if (cash(next) < 0) return false
      localStorage.setItem(
        store,
        JSON.stringify(next, (_, v) => (v === Infinity ? 'uncapped' : v)),
      )
      set(next)
      return true
    } catch {
      return false
    }
  }, [])
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === store) set(readOrEmpty())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    // Wait for a published delivery price, never settle at the current index.
    let cancelled = false
    const settle = async () => {
      const symbols = new Set(
        items.filter((p) => !p.close && p.idea.expiry <= Date.now()).map((p) => p.idea.symbol),
      )
      for (const symbol of symbols) {
        const data = await get<{ time: number; price: number }[]>('/api/delivery/' + symbol).catch(() => [])
        if (cancelled) return
        const prices = new Map(data.map((x) => [x.time, x.price]))
        if (!items.some((p) => !p.close && p.idea.symbol === symbol && prices.has(p.idea.expiry))) continue
        update((positions) =>
          positions.map((p) => {
            const final = prices.get(p.idea.expiry)
            if (!final || p.close || p.idea.symbol !== symbol) return p
            return { ...p, close: { time: p.idea.expiry, amount: payout(p.plan, final), final } }
          }),
        )
      }
    }
    settle()
    const timer = setInterval(settle, 120000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [items, update])
  return { items, update }
}
