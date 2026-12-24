import { useEffect, useState } from 'react'
import { ArrowRight, RotateCcw, TrendingDown, TrendingUp } from 'lucide-react'
import {
  callExample, change, defaultTarget, increment, initial, pnl, roi,
  type CallMultiple, type Idea, type Market, type Plan,
} from './trading'
import { amount, pct, price, signed, stamp, tone } from './format'
import { Dates, Info, MoneyField } from './ui'
import type { Explain } from './chat'
import { TradeOptions, strikes } from './TradeOptions'
import { Outcomes, type OutcomeTab } from './Outcomes'
import type { PositionsProps } from './Positions'

export const mascot = 'https://openfinance.tech/assets/studio/mascot.webp'
export function description(p: Plan) {
  const { side } = p.long
  return (
    'Buy a ' + price(p.long.strike) + ' ' + side +
    (p.short ? ' and sell a ' + price(p.short.strike) + ' ' + side : '') +
    '. You profit ' + (side === 'call' ? 'above ' : 'below ') + price(p.even) + ' at expiry.' +
    (Number.isFinite(p.max) ? ' Profit is capped at ' + amount(p.max) + '.' : ' Profit keeps rising above that price.')
  )
}

export function Metrics({ plan, idea }: { plan: Plan; idea: Idea }) {
  const result = pnl(plan, idea.target)
  const example = callExample(plan, idea.callMultiple)
  return (
    <dl className="metrics">
      <div>
        <dt>Profit at {price(idea.target)}</dt>
        <dd className={tone(result)}>
          <span className="return-pill">{pct(roi(plan, idea.target))}</span>
          {signed(result)}
        </dd>
      </div>
      <div>
        <dt>Max loss</dt>
        <dd className="loss">{amount(-plan.cost)}</dd>
      </div>
      <div>
        <dt>Break-even</dt>
        <dd>{price(plan.even)}</dd>
      </div>
      <div>
        <dt>{example ? 'Example at ' + price(example.at) : 'Max profit'}</dt>
        <dd className="gain">{example ? signed(example.profit) + '*' : signed(plan.max)}</dd>
      </div>
    </dl>
  )
}
export function Legs({ plan }: { plan: Plan }) {
  return (
    <div className="legs">
      {[plan.long, plan.short].map(
        (q, i) =>
          q && (
            <div className="row" key={q.id}>
              <b className={i ? 'loss' : ''}>{i ? 'Sell' : 'Buy'}</b>
              <span>
                {plan.quantity} × {price(q.strike)} {q.side}
              </span>
              <small>
                {i ? 'Bid ' : 'Ask '}
                {amount((i ? q.bid : q.ask)!)}
              </small>
            </div>
          ),
      )}
    </div>
  )
}

export function Builder({
  m, idea, plan, list, minimum, asOf, iv, available, paper, update, setTarget, choose, explain, review,
}: {
  m: Market
  idea: Idea
  plan?: Plan
  list: Plan[]
  minimum: number
  asOf: number
  iv: number
  available: number
  paper: PositionsProps
  update: (i: Idea) => void
  setTarget: (n: number, expiry?: number, region?: [number, number]) => void
  choose: (p?: Plan) => void
  explain: Explain
  review: () => void
}) {
  const [expanded, expand] = useState(false)
  const [tab, setTab] = useState<OutcomeTab>('scenarios')
  const [open, setOpen] = useState(true)
  const [badTarget, setBadTarget] = useState(false)
  const [badBudget, setBadBudget] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [expanded])
  const ask: Explain = (topic, trade) => {
    expand(false)
    explain(topic, trade)
  }
  const side = (next: 'call' | 'put') => {
    if (next === idea.side) return
    const target = m.equity ? initial(m, asOf, { ...idea, side: next }).target : defaultTarget(m.spot, next)
    update({ ...idea, side: next, target, chosen: undefined, region: undefined, cleared: false })
  }
  const example = plan ? callExample(plan, idea.callMultiple) : undefined
  const short = !m.equity && plan && plan.cost > available
  const outcomes = (
    <Outcomes m={m} idea={idea} plan={plan} asOf={asOf} iv={iv} paper={paper} tab={tab} setTab={setTab} open={open} setOpen={setOpen} />
  )
  return (
    <>
      <aside id="trade-builder" tabIndex={-1} aria-label="Trade builder" className={expanded ? 'panel builder detail-open' : 'builder'}>
        <div className="trade-setup panel">
          <div className="builder-top row">
            <span className="field-title">Direction</span>
            <div className="direction">
              <button aria-pressed={idea.side === 'call'} onClick={() => side('call')}>
                <TrendingUp size={15} />
                Price up
              </button>
              <button aria-pressed={idea.side === 'put'} onClick={() => side('put')}>
                <TrendingDown size={15} />
                Price down
              </button>
            </div>
            <button className="reset" aria-label="Reset trade" title="Reset" onClick={() => update(initial(m, asOf))}>
              <RotateCcw size={14} />
            </button>
          </div>
          <div className="trade-inputs">
            <div>
              <div className="field-title row">
                Target price
                <Info label="About target price" explain={() => ask('target')}>
                  Where you think the price will be on the expiry date.
                </Info>
                <span className={'right ' + tone(change(idea.target, m.spot))}>{pct(change(idea.target, m.spot))}</span>
              </div>
              <MoneyField label="Target price" value={idea.target} onChange={(n) => setTarget(n)} min={0.01} max={m.spot * 4} step={increment(m.spot)} onInvalid={setBadTarget} />
            </div>
            <div>
              <div className="field-title row">
                Expiry date
                <Info label="About expiry date" explain={() => ask('expiry')}>
                  The day the options settle.
                </Info>
              </div>
              <Dates m={m} expiry={idea.expiry} asOf={asOf} onPick={(t) => setTarget(idea.target, t, idea.region)} />
            </div>
          </div>
          <div className="budget-row">
            <div className="field-title row">
              Budget
              <Info label="About budget" explain={() => ask('budget')}>
                The most this trade can cost.
              </Info>
            </div>
            <MoneyField label="Budget" value={idea.budget} onChange={(budget) => update({ ...idea, budget })} min={1} max={1000000} onInvalid={setBadBudget} />
            <div className="presets">
              {(m.equity ? [250, 500, 1000, 5000] : [100, 250, 500, 5000]).map((v) => (
                <button key={v} aria-pressed={idea.budget === v} onClick={() => update({ ...idea, budget: v })}>
                  ${v.toLocaleString('en-US')}
                </button>
              ))}
            </div>
          </div>
        </div>
        {list.length ? (
          <TradeOptions
            m={m} idea={idea} list={list} plan={plan} asOf={asOf} iv={iv} expanded={expanded} expand={expand}
            choose={choose} explain={ask}
            setMultiple={(callMultiple: CallMultiple) => update({ ...idea, callMultiple })}
          />
        ) : (
          <div className="panel trade-options">
            <p className="empty-options">
              {Number.isFinite(minimum)
                ? 'One lot costs at least ' + amount(minimum) + '. Choose another expiry or adjust the budget.'
                : 'No quotes for this side and expiry. Choose another expiry.'}
            </p>
          </div>
        )}
        <div className="bottom-action panel">
          <div className="strategy row between">
            {plan ? (
              <>
                <h3>
                  {plan.name} <span>{strikes(plan)}</span>
                  <Info label="About this trade" explain={() => ask('trade', plan)}>
                    {description(plan)}
                  </Info>
                </h3>
                <span>
                  {example ? (
                    <>
                      At {price(example.at)} <b className="gain">{signed(example.profit)}*</b>
                    </>
                  ) : (
                    <>
                      Max profit <b className="gain">{signed(plan.max)}</b>
                    </>
                  )}
                </span>
              </>
            ) : Number.isFinite(minimum) && list.length ? (
              'One lot costs at least ' + amount(minimum) + '. Choose another expiry or adjust the budget.'
            ) : (
              'No trade selected.'
            )}
          </div>
          {plan && pnl(plan, idea.target) < 0 && <p className="warning">This trade loses money even if the price hits your target.</p>}
          {short && <p className="warning">This costs more than your available paper cash.</p>}
          {expanded && plan && (
            <>
              <Legs plan={plan} />
              <p className="fine">
                Size {plan.quantity} contracts · {m.equity ? 'Fees excluded' : 'Fees ' + amount(plan.fees)} · Total cost {amount(plan.cost)} · {stamp(asOf)}
              </p>
            </>
          )}
          {expanded && outcomes}
          <div className="ticket-actions">
            <button className="agent-button" onClick={() => ask('trade')}>
              <img src={mascot} alt="" />
              OpenFi Agent
            </button>
            <button className="primary" disabled={!plan || badTarget || badBudget || short || idea.expiry <= Date.now()} onClick={review}>
              Review trade <ArrowRight size={16} />
            </button>
          </div>
          <div className="trade-note">{m.equity ? 'Confirm on Coinbase or Robinhood' : 'Paper trading only'}</div>
        </div>
      </aside>
      {!expanded && outcomes}
    </>
  )
}
