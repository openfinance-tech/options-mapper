import { DAY } from './trading'
export const number = (v: number, min = 0, max = min) =>
  v.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })
export const amount = (v: number, dp = 2) =>
  Number.isFinite(v) ? (v < 0 ? '−' : '') + '$' + number(Math.abs(v), dp) : 'N/A'
export const price = (v: number) => '$' + number(v, 0, v < 1 ? 5 : 2)
export const signed = (v: number, dp = 2) => (v > 0 ? '+' : '') + amount(v, dp)
export const pct = (v: number, dp = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + number(Math.abs(v), dp) + '%'
export const tone = (v: number) => (v > 0 ? 'gain' : v < 0 ? 'loss' : '')
export const date = (v: number, full = true) =>
  new Date(v).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: full ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
export const time = (v: number) => new Date(v).toISOString().slice(11, 16)
export const stamp = (v: number) => date(v) + ' · ' + time(v) + ' UTC'
export function timeLeft(exp: number, asOf: number) {
  const diff = exp - asOf
  if (diff <= 0) return 'Expired'
  if (diff < 3600000) return Math.ceil(diff / 60000) + ' min'
  if (diff < DAY) return Math.floor(diff / 3600000) + ' hours'
  const days = Math.floor(diff / DAY)
  return days + (days === 1 ? ' day' : ' days')
}
