export type Side = 'call' | 'put'
export type Quote = {
  id: string
  strike: number
  expiry: number
  side: Side
  ask: number | null
  bid: number | null
  iv: number
  fee: number
  mult: number
  step: number
}
export type Bar = [time: number, open: number, high: number, low: number, close: number, volume: number]
export type Market = {
  equity?: boolean
  asOf?: number
  fetched?: number
  dateOnly?: boolean
  symbol: string
  spot: number
  change: number | null
  estimated: boolean
  options: Quote[]
  bars?: Bar[]
  daily?: Bar[]
}
export type Feed = { asOf: number; markets: Market[] }
export type CallMultiple = 3 | 5
export type Idea = {
  callMultiple?: CallMultiple
  symbol: string
  side: Side
  expiry: number
  target: number
  budget: number
  chosen?: string
  region?: [number, number]
  cleared?: boolean
}
export type Plan = {
  key: string
  long: Quote
  short?: Quote
  name: string
  units: number
  quantity: number
  premium: number
  fees: number
  cost: number
  minimum: number
  even: number
  max: number
}
export type Position = {
  id: string
  opened: number
  asOf: number
  snapshot: boolean
  idea: Idea
  plan: Plan
  close?: { time: number; amount: number; final?: number }
}
export const DAY = 86400000
export const STARTING_CASH = 10000
export const DEFAULT_BUDGET = 5000
export const names: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  HYPE: 'Hyperliquid',
}
export const round = (value: number, digits = 2) => Number(value.toFixed(digits))
export const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(value, hi))
export const sign = (side: Side) => (side === 'call' ? 1 : -1)
export const change = (a: number, b: number) => (a / b - 1) * 100
export const increment = (spot: number) => (spot >= 10000 ? 100 : spot >= 1000 ? 10 : spot >= 100 ? 1 : 0.1)
export function defaultTarget(spot: number, side: Side) {
  const step = increment(spot) * 10
  return round(Math.round((spot * (1 + sign(side) * 0.14)) / step) * step)
}
export function expiries(m: Market) {
  return [...new Set(m.options.filter((q) => usable(q, 'ask')).map((q) => q.expiry))].sort((a, b) => a - b)
}
const nearest = (a: number[], p: number) =>
  a.reduce((prev, x) => (Math.abs(x - p) < Math.abs(prev - p) ? x : prev))
export function initial(m: Market, asOf: number, previous?: Partial<Idea>): Idea {
  const side = previous?.side ?? 'call'
  return {
    symbol: m.symbol,
    side,
    target: m.equity ? round(m.spot * (1 + 0.05 * sign(side))) : defaultTarget(m.spot, side),
    budget: previous?.budget ?? DEFAULT_BUDGET,
    expiry: nearest(expiries(m), previous?.expiry ?? asOf + (m.equity ? 21 : 42) * DAY),
  }
}
export function usable(q: Quote, field: 'ask' | 'bid') {
  return (q[field] ?? 0) > 0 && !(q.bid && q.ask && q.bid > q.ask)
}
function taker(q: Quote, price: number, spot: number) {
  return Math.min(price * 0.125, spot * q.fee)
}
// Quotes are per underlying unit in USD for equities and USDC for crypto. Never round the quantity up
// to a minimum lot. A zero-sized preview exposes the required minimum instead.
export function quotePlan(m: Market, budget: number, long: Quote, short?: Quote): Plan | undefined {
  const d = sign(long.side)
  if (m.equity && (short || long.step !== 1 || long.mult !== 100)) return
  if (!usable(long, 'ask') || !Number.isFinite(budget) || budget < 0) return
  if (
    short &&
    (!usable(short, 'bid') ||
      long.expiry !== short.expiry ||
      long.side !== short.side ||
      long.step !== short.step ||
      long.mult !== short.mult ||
      d * (short.strike - long.strike) <= 0)
  )
    return
  const premium = long.ask! - (short?.bid ?? 0)
  const fees = taker(long, long.ask!, m.spot) + (short ? taker(short, short.bid!, m.spot) : 0)
  const debit = premium + fees
  const cap = short ? Math.abs(long.strike - short.strike) : long.side === 'call' ? Infinity : long.strike
  if (!(premium > 0 && debit < cap)) return
  const perLot = debit * long.step * long.mult
  const lots = Math.floor(budget / perLot + 1e-10)
  const quantity = round(lots * long.step, 8)
  const units = round(quantity * long.mult, 8)
  const cost = round(debit * units)
  return {
    key: long.id + (short ? '~' + short.id : ''),
    long,
    short,
    name: short ? (d > 0 ? 'Call spread' : 'Put spread') : d > 0 ? 'Long call' : 'Long put',
    units,
    quantity,
    cost,
    premium: round(premium * units),
    fees: round(cost - round(premium * units)),
    minimum: Math.ceil(perLot * 100 - 1e-8) / 100,
    even: long.strike + d * (units ? cost / units : debit),
    max: cap === Infinity ? Infinity : round(cap * units - cost),
  }
}
export const capFor = (p: Plan) => (p.short ? Math.abs(p.short.strike - p.long.strike) : Infinity)
export function payout(p: Plan, price: number) {
  return round(p.units * clamp(sign(p.long.side) * (price - p.long.strike), 0, capFor(p)))
}
export const pnl = (p: Plan, price: number) => round(payout(p, price) - p.cost)
export const roi = (p: Plan, price: number) => (p.cost ? (pnl(p, price) * 100) / p.cost : 0)

// Compare dollar results at the same expiry and target, including opening fees.
// The label only applies to profitable candidates. Equal results favor less capital at risk.
export function bestAtTarget(plans: Plan[], target: number) {
  let best: Plan | undefined
  let gain = 0
  for (const plan of plans) {
    const result = pnl(plan, target)
    if (result > gain || (best && result === gain && plan.cost < best.cost)) {
      best = plan
      gain = result
    }
  }
  return best
}

// A multiple is profit after the entry cost. A 3× profit therefore needs a 4× payout.
// Price to a tradable cent and recompute the displayed profit at exactly that price.
export function callExample(plan: Plan, multiple: CallMultiple = 3) {
  if (plan.short || plan.long.side !== 'call' || !(plan.units > 0 && plan.cost > 0)) return
  const required = plan.long.strike + ((1 + multiple) * plan.cost) / plan.units
  const at = Math.ceil(required * 100 - 1e-7) / 100
  return { at, profit: pnl(plan, at) }
}

export function upside(plan: Plan, spot: number) {
  const step = increment(spot) * 10
  return { step, extra: round(plan.units * step) }
}

// Price the complete chain once for a given side, expiry and budget.
// Moving the target or choosing a row only changes the order or selection.
export function priceTrades(m: Market, side: Side, expiry: number, budget: number) {
  const series = m.options.filter((q) => q.expiry === expiry && q.side === side)
  const sells = m.equity ? [] : series.filter((q) => usable(q, 'bid'))
  const trades = new Map<string, Plan>()
  const minimums = new Map<string, number>()
  let minimum = Infinity
  function add(p?: Plan) {
    if (!p) return
    minimum = Math.min(minimum, p.minimum)
    if (p.cost > 0 && p.cost <= budget) trades.set(p.key, p)
    else minimums.set(p.key, p.minimum)
  }
  for (const buy of series) {
    if (!usable(buy, 'ask')) continue
    add(quotePlan(m, budget, buy))
    for (const sell of sells) add(quotePlan(m, budget, buy, sell))
  }
  return { trades, minimum, minimums }
}

// Lead with one spread and one single for each of the three nearest buy
// strikes, then include every remaining quote. Never move a row on selection.
export function orderTrades(
  priced: ReturnType<typeof priceTrades>,
  spot: number,
  target: number,
  side: Side,
) {
  const d = sign(side)
  const sellAt = spot + (target - spot) * 1.28
  const near = (a: Plan, b: Plan) => Math.abs(a.long.strike - spot) - Math.abs(b.long.strike - spot)
  const byBuy = (a: Plan, b: Plan) => d * (a.long.strike - b.long.strike)
  const sellRank = (p: Plan) =>
    p.short ? Math.abs(p.short.strike - sellAt) + ((p.short.strike - target) * d < 0 ? spot * 10 : 0) : 0
  const singles: Plan[] = [],
    spreads: Plan[] = []
  for (const p of priced.trades.values()) (p.short ? spreads : singles).push(p)
  singles.sort(near)
  spreads.sort((a, b) => near(a, b) || byBuy(a, b) || sellRank(a) - sellRank(b))
  const bestPerStrike = new Map<number, Plan>()
  for (const p of spreads) if (!bestPerStrike.has(p.long.strike)) bestPerStrike.set(p.long.strike, p)
  const nearby = [...bestPerStrike.values()]
  const focus =
    nearby.find((p) => payout(p, target) > p.cost) ??
    singles.find((p) => payout(p, target) > p.cost) ??
    nearby[0] ??
    singles[0]
  function first(rows: Plan[]) {
    const leading = rows.slice(0, 3)
    if (focus && rows.includes(focus) && !leading.includes(focus)) leading[2] = focus
    return leading.sort(byBuy)
  }
  const list = [...new Set([...first(nearby), ...first(singles), ...nearby, ...singles, ...spreads])]
  return { list, focus }
}
export function choices(
  m: Market,
  idea: Idea,
  priced = priceTrades(m, idea.side, idea.expiry, idea.budget),
  ordered = orderTrades(priced, m.spot, idea.target, idea.side),
) {
  const selected = idea.chosen ? priced.trades.get(idea.chosen) : ordered.focus
  return {
    list: ordered.list,
    plan: selected,
    minimum: idea.chosen ? (priced.minimums.get(idea.chosen) ?? Infinity) : priced.minimum,
  }
}
export function cash(positions: Position[]) {
  return round(
    positions.reduce((balance, t) => balance - t.plan.cost + (t.close?.amount || 0), STARTING_CASH),
  )
}
export function earlyExit(m: Market, p: Plan) {
  const sell = m.options.find((o) => o.id === p.long.id)
  const buy = m.options.find((o) => o.id === p.short?.id)
  if (!sell || !usable(sell, 'bid') || (p.short && (!buy || !usable(buy, 'ask')))) return
  const proceeds =
    sell.bid! - taker(sell, sell.bid!, m.spot) - (buy ? buy.ask! + taker(buy, buy.ask!, m.spot) : 0)
  if (proceeds < 0) return
  return round(proceeds * p.units)
}
export function aggregate(bars: Bar[], hours: number) {
  const grouped: Bar[] = []
  const interval = hours * 3600000
  for (const [time, o, h, l, c, v] of bars) {
    const bucket = Math.floor(time / interval) * interval
    const last = grouped.at(-1)
    if (!last || last[0] !== bucket) grouped.push([bucket, o, h, l, c, v])
    else {
      last[2] = Math.max(last[2], h)
      last[3] = Math.min(last[3], l)
      last[4] = c
      last[5] += v
    }
  }
  return grouped
}
