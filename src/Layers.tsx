import { useState } from 'react'
import { Layers, RotateCcw } from 'lucide-react'
import { DAY, change, clamp, round, type Plan, type Idea, type Market } from './trading'
import { amount, date, pct, price, signed, timeLeft } from './format'
import { band, dailyBars, deviation, level, odds, realized } from './pricing'
import { Modal, Picker } from './ui'
export const lineNames = [
  'Break-even',
  '68% range',
  'Buy and sell',
  '−90%',
  '−50%',
  '+50%',
  '+100%',
  '+250%',
  '+500%',
  '90% of max',
]
export const defaultLines = [true, true, true, true, true, false, true, false, false, true]
export function loadLines() {
  try {
    const saved = JSON.parse(localStorage.getItem('mapper.lines') || 'null')
    if (
      Array.isArray(saved) &&
      saved.length === lineNames.length &&
      saved.every((v) => typeof v === 'boolean')
    )
      return saved as boolean[]
  } catch {}
  return defaultLines
}
export function Lines({ lines, set }: { lines: boolean[]; set: (v: boolean[]) => void }) {
  const save = (values: boolean[]) => {
    set(values)
    try {
      localStorage.setItem('mapper.lines', JSON.stringify(values))
    } catch {}
  }
  return (
    <Picker
      cls="layer-menu"
      label="Chart lines"
      face={
        <>
          <Layers size={13} />
          Lines
        </>
      }
    >
      <strong>Show on chart</strong>
      {lineNames.map((l, i) => (
        <label key={l}>
          <input
            type="checkbox"
            checked={lines[i]}
            onChange={() => save(lines.map((v, j) => (i === j ? !v : v)))}
          />
          {l}
        </label>
      ))}
      <div className="row between">
        <button onClick={() => save(lines.map(() => true))}>Show all</button>
        <button onClick={() => save(defaultLines)}>Defaults</button>
      </div>
    </Picker>
  )
}
export type StatsProps = {
  iv: number
  baseIV: number | null
  setIV: (iv?: number) => void
  idea: Idea
  m: Market
  asOf: number
}
export function Stats({ iv, baseIV, setIV, idea, m, asOf }: StatsProps) {
  const [compare, show] = useState(false)
  const s = deviation(iv, idea.expiry - asOf)
  const [low, high] = band(m.spot, s)
  const prob = idea.region
    ? odds(m.spot, idea.region[0], 'call', s) - odds(m.spot, idea.region[1], 'call', s)
    : odds(m.spot, idea.target, idea.side, s)
  const bars = compare ? dailyBars(m).filter((b) => b[0] + DAY <= asOf) : []
  const history = bars
    .slice(-365)
    .map((_, i, a) => realized(bars, 30, bars.length - a.length + i, m.equity ? 252 : 365))
    .filter((v): v is number => v != null)
  return (
    <div className="map-stats">
      <span>
        Time left<b>{timeLeft(idea.expiry, asOf)}</b>
      </span>
      <span>
        {idea.region ? 'Target range' : 'To target'}
        <b>
          {idea.region ? idea.region.map((x) => price(x)).join(' – ') : pct(change(idea.target, m.spot), 2)}
        </b>
      </span>
      <span title="Risk-neutral model estimate at expiry, not a forecast">
        Odds {idea.region ? 'inside' : idea.side === 'call' ? 'above' : 'below'}
        <b>{round(prob * 100, 1)}%</b>
      </span>
      <span>
        ±1σ by {date(idea.expiry, false)}
        <b>
          {amount(low, low > 1000 ? 0 : 2)} – {amount(high, high > 1000 ? 0 : 2)}
        </b>
      </span>
      <div className="iv-field">
        <label>
          {iv === baseIV ? (m.equity ? 'Est. volatility' : 'Implied volatility') : 'What-if volatility'}{' '}
          <b>{iv}%</b>
          {iv !== baseIV && (
            <button aria-label="Restore implied volatility" title="Restore market IV" onClick={() => setIV()}>
              <RotateCcw size={12} />
            </button>
          )}
        </label>
        <input
          type="range"
          aria-label="Volatility"
          min="1"
          max={Math.max(185, (baseIV ?? 60) * 1.6)}
          value={iv}
          onChange={(e) => setIV(Number(e.target.value))}
        />
      </div>
      <button onClick={() => show(true)} aria-label="Compare volatility">
        Compare
      </button>
      {compare && (
        <Modal title="Volatility comparison" close={() => show(false)}>
          <p>
            {m.symbol} · {date(idea.expiry)} · {iv}% on the chart
          </p>
          <div className="vol-bars">
            {[baseIV, ...[7, 30, 90].map((d) => realized(bars, d, undefined, m.equity ? 252 : 365))].map(
              (v, i) => (
                <div key={i}>
                  <span>{['Market implied', 'Last 7 days', 'Last 30 days', 'Last 90 days'][i]}</span>
                  <i>
                    <b style={{ width: clamp((v ?? 0) / 2, 0, 100) + '%' }} />
                  </i>
                  <strong>{v === null ? 'N/A' : v + '%'}</strong>
                </div>
              ),
            )}
          </div>
          {history.length > 0 && (
            <p>
              Over {history.length} days, 30-day realized volatility ranged from {Math.min(...history)}% to{' '}
              {Math.max(...history)}%.
            </p>
          )}
          <p className="fine">
            Market IV uses the nearest strike to spot. Realized volatility uses annualized daily log returns.
            Model odds use zero carry and constant volatility. They are estimates, not forecasts. Changing
            this slider leaves quotes and expiry payouts unchanged.
          </p>
          <button
            className="primary"
            onClick={() => {
              setIV()
              show(false)
            }}
          >
            Restore market volatility
          </button>
        </Modal>
      )}
    </div>
  )
}

export function Projection({
  p,
  spot,
  s,
  lines,
  x0,
  x1,
  y,
  top,
  bottom,
  id,
}: {
  p?: Plan
  spot: number
  s: number
  lines: boolean[]
  x0: number
  x1: number
  y: (v: number) => number
  top: number
  bottom: number
  id: string
}) {
  const samples = Array.from({ length: 35 }, (_, i) => i / 34)
  const points = (fn: (f: number) => number) => samples.map((f) => [x0 + (x1 - x0) * Math.sqrt(f), y(fn(f))])
  const line = (a: number[][]) => 'M' + a.map((x) => x.join(' ')).join('L')
  const limits = (a: number[][], edge: number) => line(a) + 'L' + x1 + ' ' + edge + 'H' + x0 + 'Z'
  const curve = (result: number) => points((f) => level(p!, result, s * Math.sqrt(1 - f)))
  const be = p ? curve(0) : []
  const risk = p ? curve(-0.9 * p.cost) : []
  const low = points((f) => band(spot, s * Math.sqrt(f))[0])
  const high = points((f) => band(spot, s * Math.sqrt(f))[1])
  const up = p?.long.side === 'call'
  const rows = p
    ? [-0.9, -0.5, 0.5, 1, 2.5, 5, (0.9 * p.max) / p.cost].flatMap((v, i) => {
        if (!lines[i + 3] || !Number.isFinite(v) || v * p.cost >= p.max) return []
        const a = i === 0 ? risk : curve(v * p.cost)
        if (a.some((row) => !Number.isFinite(row[1]))) return []
        return [{ a, i, v, color: v > 0 ? '#0b9066' : '#d0545b' }]
      })
    : []
  const used: number[] = []
  return (
    <>
      <defs>
        <clipPath id={id + 'clip'}>
          <rect x={x0} y={top} width={x1 - x0} height={bottom - top} />
        </clipPath>
        <pattern id={id + 'hatch'} width="7" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 7L7 0" stroke="#ea7d78" strokeWidth=".65" opacity=".47" />
        </pattern>
      </defs>
      <g clipPath={'url(#' + id + 'clip)'}>
        {p && (
          <>
            <path d={limits(be, up ? top : bottom)} fill={'url(#' + id + 'green)'} />
            <path d={limits(be, up ? bottom : top)} fill={'url(#' + id + 'red)'} />
            {lines[3] && <path d={limits(risk, up ? bottom : top)} fill={'url(#' + id + 'hatch)'} />}
            {lines[0] && (
              <path d={line(be)} stroke="#525f66" fill="none" strokeDasharray="5 4" strokeWidth="1.3" />
            )}
          </>
        )}
        {lines[1] && (
          <path
            d={line(low) + 'L' + line(high.slice().reverse()).slice(1) + 'Z'}
            fill="#5591d5"
            fillOpacity=".06"
            stroke="#6090c4"
            strokeWidth="1.1"
            strokeDasharray="4 4"
          />
        )}
        {rows.map(({ a, i, color }) => (
          <path
            key={i}
            d={line(a)}
            stroke={color}
            opacity=".8"
            fill="none"
            strokeWidth="1.2"
            strokeDasharray={i === 6 ? '5 4' : undefined}
          />
        ))}
      </g>
      {p &&
        x1 - x0 > 115 &&
        rows.map(({ a, i, v, color }) => {
          const y0 = a[0][1]
          if (y0 < top + 8 || y0 > bottom - 8 || used.some((n) => Math.abs(n - y0) < 19)) return null
          used.push(y0)
          return (
            <g key={i} className="gain-label">
              <title>
                {lineNames[i + 3]} · {signed(v * p.cost)}
              </title>
              <rect
                x={x0 - (i === 6 ? 76 : 47)}
                y={y0 - 8}
                width={i === 6 ? 72 : 43}
                height="16"
                rx="4"
                fill="white"
                stroke={color}
                strokeOpacity=".45"
              />
              <text x={x0 - (i === 6 ? 40 : 25)} y={y0 + 3.5} textAnchor="middle" fill={color}>
                {lineNames[i + 3]}
              </text>
            </g>
          )
        })}
    </>
  )
}
