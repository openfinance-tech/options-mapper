import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Minus, Target, TrendingUp } from 'lucide-react'
import { callExample, clamp, increment, pnl, roi, round, upside, type Idea, type Market, type Plan } from './trading'
import { amount, date, pct, price, signed, tone } from './format'
import { daySteps, projected } from './pricing'
import { Modal, MoneyField, useSize } from './ui'
import { Positions, type PositionsProps } from './Positions'

export type OutcomeTab = 'scenarios' | 'payoff' | 'positions'
export type OutcomesProps = {
  m: Market
  idea: Idea
  plan?: Plan
  asOf: number
  iv: number
  paper: PositionsProps
  tab: OutcomeTab
  setTab: (t: OutcomeTab) => void
  open: boolean
  setOpen: (v: boolean) => void
}

export function Outcomes({ m, idea, plan, asOf, iv, paper, tab, setTab, open, setOpen }: OutcomesProps) {
  const [days, setDays] = useState(false)
  return (
    <section className="panel outcomes" aria-label="Outcomes">
      <div className="outcome-head row between">
        <div className="row">
          {(
            [
              ['scenarios', 'Scenarios'],
              ['payoff', 'Payoff chart'],
              ['positions', 'Positions'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              aria-pressed={tab === v}
              onClick={() => {
                setTab(v)
                setOpen(true)
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="outcome-tools row">
          {tab === 'scenarios' && <span className="scenario-date">At expiry · {date(idea.expiry)}</span>}
          <button className="day-trigger" disabled={!plan} onClick={() => setDays(true)}>
            <span>Day by day</span>
            <ChevronRight />
          </button>
          <button className="icon-btn" aria-label={open ? 'Collapse outcomes' : 'Show outcomes'} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        </div>
      </div>
      {open &&
        (tab === 'positions' ? (
          <Positions {...paper} />
        ) : !plan ? (
          <p className="no-trades">Choose a trade to see its outcomes.</p>
        ) : tab === 'scenarios' ? (
          <Scenarios m={m} idea={idea} plan={plan} />
        ) : (
          <Payoff m={m} idea={idea} plan={plan} />
        ))}
      {days && plan && <DayByDay m={m} idea={idea} plan={plan} asOf={asOf} iv={iv} close={() => setDays(false)} />}
    </section>
  )
}
function ChevronRight() {
  return <ChevronDown size={14} style={{ transform: 'rotate(-90deg)' }} />
}

function scenarios(m: Market, idea: Idea): [string, number, typeof Target][] {
  return idea.region
    ? [
        ['Midpoint', idea.target, Target],
        ['Range high', idea.region[1], TrendingUp],
        ['Range low', idea.region[0], Minus],
      ]
    : [
        ['Hits your target', idea.target, Target],
        ['Moves halfway', round((m.spot + idea.target) / 2), TrendingUp],
        ['Stays flat', m.spot, Minus],
      ]
}
function Scenarios({ m, idea, plan }: { m: Market; idea: Idea; plan: Plan }) {
  const rows = scenarios(m, idea)
  const scale = Math.max(1, ...rows.map(([, v]) => Math.abs(pnl(plan, v))))
  return (
    <>
      <table className="scenario-table">
        <thead>
          <tr>
            <th>If {m.symbol}…</th>
            <th>{m.symbol} price</th>
            <th className="spark-col" />
            <th>Profit / loss</th>
            <th>Return</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, v, Icon]) => {
            const result = pnl(plan, v)
            return (
              <tr key={label}>
                <td>
                  <span>
                    <Icon size={14} />
                    {label}
                  </span>
                </td>
                <td>{price(v)}</td>
                <td className="spark-col" style={{ width: '28%' }}>
                  <div className="spark">
                    <div className={result < 0 ? 'loss' : ''} style={{ width: (Math.abs(result) / scale) * 50 + '%' }} />
                  </div>
                </td>
                <td className={tone(result)}>{signed(result)}</td>
                <td className={tone(result)}>{pct(roi(plan, v))}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!plan.short && plan.long.side === 'call' && <Probe key={plan.key + idea.callMultiple} m={m} idea={idea} plan={plan} />}
    </>
  )
}
function Probe({ m, idea, plan }: { m: Market; idea: Idea; plan: Plan }) {
  const [test, set] = useState<number>()
  const value = test ?? callExample(plan, idea.callMultiple)?.at ?? idea.target
  const { step, extra } = upside(plan, m.spot)
  return (
    <div className="price-probe">
      <div className="try-price row">
        <span>Test price</span>
        <MoneyField label="Test price" value={value} onChange={set} min={0.01} max={1e8} step={increment(m.spot)} onInvalid={() => {}} />
      </div>
      <span className="probe-result">
        <b className={tone(pnl(plan, value))}>{signed(pnl(plan, value))}</b>
        {pct(roi(plan, value))}
      </span>
      <span className="probe-rule">
        Above {price(plan.long.strike)}, each {price(step)} rise adds <b>{amount(extra, 0)}</b> at expiry.
      </span>
    </div>
  )
}

function Payoff({ m, idea, plan }: { m: Market; idea: Idea; plan: Plan }) {
  const box = useRef<HTMLDivElement>(null)
  const { w, h } = useSize(box)
  const [hover, setHover] = useState<number>()
  const marks = [plan.long.strike, plan.short?.strike ?? plan.long.strike, plan.even, m.spot, idea.target]
  const spread = Math.max(Math.max(...marks) - Math.min(...marks), m.spot * 0.1)
  const lo = Math.max(0, Math.min(...marks) - spread * 0.3)
  const hi = Math.max(...marks) + spread * 0.3
  const corners = [lo, plan.long.strike, plan.short?.strike, plan.even, hi]
    .filter((v): v is number => v != null && v >= lo && v <= hi)
    .sort((a, b) => a - b)
  const values = corners.map((v) => pnl(plan, v))
  const min = Math.min(...values, 0),
    max = Math.max(...values, 0)
  const width = Math.max(0, w - 36)
  const x = (v: number) => ((v - lo) / (hi - lo)) * width
  const y = (v: number) => 30 + ((max - v) / (max - min || 1)) * Math.max(0, h - 58)
  const path = 'M' + corners.map((v, i) => x(v) + ' ' + y(values[i])).join('L')
  const zero = y(0)
  const at = hover ?? idea.target
  return (
    <div className="payoff" ref={box}>
      <div className="row">
        <span>At {price(at)}</span>
        <b className={tone(pnl(plan, at))}>{signed(pnl(plan, at))}</b>
      </div>
      {width > 0 && h > 60 && (
        <svg
          width={width}
          height={h}
          role="img"
          aria-label="Profit and loss at expiry by price"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setHover(round(clamp(lo + ((e.clientX - r.left) / width) * (hi - lo), lo, hi)))
          }}
          onPointerLeave={() => setHover(undefined)}
        >
          <defs>
            <clipPath id="payoff-up">
              <rect width={width} height={zero} />
            </clipPath>
            <clipPath id="payoff-down">
              <rect y={zero} width={width} height={Math.max(0, h - zero)} />
            </clipPath>
          </defs>
          {(['up', 'down'] as const).map((k) => (
            <g key={k} clipPath={'url(#payoff-' + k + ')'}>
              <path d={path + 'L' + x(hi) + ' ' + zero + 'H' + x(lo) + 'Z'} fill={k === 'up' ? '#0fb58a26' : '#ed5d6726'} />
              <path d={path} fill="none" stroke={k === 'up' ? '#008761' : '#da4b55'} strokeWidth="2" />
            </g>
          ))}
          <path d={'M0 ' + zero + 'H' + width} stroke="#a9b3b8" strokeDasharray="4 4" />
          <path d={'M' + x(at) + ' 24V' + (h - 24)} stroke="#677580" strokeDasharray="3 4" />
          <circle cx={x(at)} cy={y(pnl(plan, at))} r="4" fill="#252b31" />
          <text x="0" y={h - 7}>{price(round(lo))}</text>
          <text x={x(plan.even)} y={h - 7} textAnchor="middle">Break-even {price(round(plan.even))}</text>
          <text x={width} y={h - 7} textAnchor="end">{price(round(hi))}</text>
        </svg>
      )}
    </div>
  )
}

function DayByDay({ m, idea, plan, asOf, iv, close }: { m: Market; idea: Idea; plan: Plan; asOf: number; iv: number; close: () => void }) {
  const steps = daySteps(asOf, idea.expiry)
  const prices = scenarios(m, idea).map(([, v]) => v)
  const cells = prices.map((v) => steps.map(([, t]) => projected(plan, v, idea.expiry - t, iv)))
  const largest = Math.max(1, ...cells.flat().map(Math.abs))
  return (
    <Modal title="Day by day" close={close} wide>
      <table>
        <thead>
          <tr>
            <th>Price</th>
            {steps.map(([label, t]) => (
              <th key={label}>
                {label}
                <br />
                {date(t, false)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {prices.map((v, i) => (
            <tr key={i}>
              <td>{price(v)}</td>
              {cells[i].map((c, j) => (
                <td key={j} style={{ background: (c < 0 ? 'rgba(218,75,85,' : 'rgba(0,135,97,') + (Math.abs(c) / largest) * 0.28 + ')' }}>
                  {signed(c, 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine">These are estimates at {iv}% volatility. Nothing before expiry includes closing costs.</p>
    </Modal>
  )
}

