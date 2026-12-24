import { DAY, aggregate, pnl, round, sign, type Bar, type Market, type Plan, type Side } from './trading'
export const year = 365 * DAY
// Normal CDF, Abramowitz and Stegun 26.2.17
export function cdf(z: number) {
  const x = Math.abs(z)
  const t = 1 / (1 + 0.2316419 * x)
  const tail =
    0.3989422804014327 *
    Math.exp((-x * x) / 2) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z >= 0 ? 1 - tail : tail
}
export const deviation = (iv: number, ms: number) => (iv / 100) * Math.sqrt(Math.max(0, ms) / year)
export function odds(spot: number, strike: number, side: Side, s: number) {
  if (s <= 0) return Number(sign(side) * (spot - strike) > 0)
  return cdf(sign(side) * (Math.log(spot / strike) / s - s / 2))
}
export function band(spot: number, s: number) {
  return [spot * Math.exp(-s), spot * Math.exp(s)]
}
export function marketIV(m: Market, expiry: number) {
  const row = m.options
    .filter((o) => o.expiry === expiry && o.iv > 0 && o.iv <= 1000)
    .sort((a, b) => Math.abs(m.spot - a.strike) - Math.abs(m.spot - b.strike))
  const nearest = row.filter((o) => o.strike === row[0]?.strike)
  if (!nearest.length) return null
  return Math.max(1, Math.round(nearest.reduce((sum, o) => sum + o.iv, 0) / nearest.length))
}
export function dailyBars(m: Market) {
  const data = new Map((m.daily ?? []).map((b) => [b[0], b]))
  for (const b of aggregate(m.bars ?? [], 24))
    if (!data.has(b[0]) || b[0] === m.daily?.at(-1)?.[0]) data.set(b[0], b)
  return [...data.values()].sort((a, b) => a[0] - b[0])
}
export function realized(bars: Bar[], days: number, end = bars.length - 1, annual = 365) {
  if (end < days) return null
  const r = []
  for (let i = end - days + 1; i <= end; i++) r.push(Math.log(bars[i][4] / bars[i - 1][4]))
  const avg = r.reduce((sum, v) => sum + v, 0) / r.length
  return round(100 * Math.sqrt((annual * r.reduce((sum, v) => sum + (v - avg) ** 2, 0)) / (days - 1)), 1)
}
// European options with zero carry and a flat annual volatility scenario.
// The market entry debit stays fixed as the scenario changes.
export function vanilla(spot: number, k: number, side: Side, s: number) {
  const d = sign(side)
  if (s <= 1e-7 || spot <= 0) return Math.max(0, d * (spot - k))
  const d1 = Math.log(spot / k) / s + s / 2
  return d * (spot * cdf(d * d1) - k * cdf(d * (d1 - s)))
}
export function theoretical(p: Plan, spot: number, s: number) {
  const value =
    vanilla(spot, p.long.strike, p.long.side, s) -
    (p.short ? vanilla(spot, p.short.strike, p.short.side, s) : 0)
  return Math.max(0, value) * p.units
}
export function projected(p: Plan, spot: number, ms: number, iv: number) {
  if (ms <= 0) return pnl(p, spot)
  return round(theoretical(p, spot, deviation(iv, ms)) - p.cost) || 0
}
export function level(p: Plan, gain: number, s: number) {
  if (gain >= p.max || gain <= -p.cost) return NaN
  const d = sign(p.long.side)
  const target = p.cost + gain
  if (s === 0) return p.long.strike + (d * target) / p.units
  let lo = 0,
    hi = Math.max(p.long.strike, p.short?.strike ?? 0, target / p.units) * 8
  if (d * (theoretical(p, hi, s) - target) < 0) return NaN
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2
    if (d * (theoretical(p, mid, s) - target) > 0) hi = mid
    else lo = mid
  }
  return (lo + hi) * 0.5
}
export function daySteps(start: number, expiry: number) {
  const ms = expiry - start
  return [
    ['Now', start],
    ['Tomorrow', start + DAY],
    ['Halfway', start + ms / 2],
    ['Last day', expiry - DAY],
    ['Expiry', expiry],
  ].filter(([, t], i) => i === 0 || i === 4 || (ms > 2 * DAY && Number(t) > start && Number(t) < expiry)) as [
    string,
    number,
  ][]
}
