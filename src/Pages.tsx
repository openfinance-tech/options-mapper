import { useState } from 'react'
import { ArrowRight, Copy } from 'lucide-react'
import {
  STARTING_CASH, cash, expiries, names, quotePlan, round,
  type Feed, type Idea, type Market, type Position, type Side,
} from './trading'
import { amount, number, price, signed, stamp, tone } from './format'
import { localLink } from './data'
import { Dates, Modal } from './ui'
import { Legs, Metrics, mascot } from './Builder'
import { PaperRow } from './Positions'
import { strikes } from './TradeOptions'

export function Guide({ close }: { close: () => void }) {
  const steps = [
    ['Pick a market', 'Choose a coin, or switch to Stocks & ETFs and enter a ticker.'],
    ['Set a price and date', 'Drag the dot to where you think the price goes, and by when.'],
    ['Read the map', 'Green is profit at expiry, red is loss, and the dashed line is break-even.'],
    ['Set a budget', 'Trades are sized so their cost fits inside it.'],
    ['Compare trades', 'Sort and filter the list. A starred profit is only an example at the price shown.'],
    ['Review', 'Place a paper trade for crypto, or confirm a stock option at your broker.'],
  ]
  return (
    <Modal title="How it works" close={close}>
      {steps.map(([title, text], i) => (
        <div key={title}>
          <h3>
            {i + 1}. {title}
          </h3>
          <p>{text}</p>
        </div>
      ))}
    </Modal>
  )
}

export function Share({ idea, contract, equity, close }: { idea: Idea; contract?: string; equity: boolean; close: () => void }) {
  const [copied, set] = useState('')
  const link = localLink(idea, contract, equity)
  return (
    <Modal title="Share this setup" close={close}>
      <div className="link-row row">
        <input readOnly aria-label="Shareable link" value={link} onFocus={(e) => e.currentTarget.select()} />
        <button
          className="outline"
          onClick={() =>
            navigator.clipboard.writeText(link).then(
              () => set('Link copied.'),
              () => set('Copy is blocked. Select the link and copy it.'),
            )
          }
        >
          <Copy size={14} />
          Copy
        </button>
      </div>
      <p className="fine" role="status">
        {copied} The link never contains your paper account or a key.
      </p>
    </Modal>
  )
}

export function Review({ position, error, place, refresh, close }: { position: Position; error: string; place: () => void; refresh: () => void; close: () => void }) {
  const { plan, idea } = position
  return (
    <Modal title="Review trade" close={close}>
      <h3>
        {idea.symbol} {plan.name} {strikes(plan)}
      </h3>
      <Legs plan={plan} />
      <dl className="metrics">
        <div>
          <dt>Net premium</dt>
          <dd>{amount(plan.premium)}</dd>
        </div>
        <div>
          <dt>Estimated opening fees</dt>
          <dd>{amount(plan.fees)}</dd>
        </div>
        <div>
          <dt>Total cost</dt>
          <dd>{amount(plan.cost)}</dd>
        </div>
      </dl>
      <div className="key-results">
        <Metrics plan={plan} idea={idea} />
      </div>
      <p className="fine">
        {position.snapshot ? 'Saved quotes' : 'Quotes'} from {stamp(position.asOf)}. Paper trade only; no order is sent.
      </p>
      {error && (
        <>
          <p className="warning" role="alert">{error}</p>
          <button className="outline" onClick={refresh}>Refresh prices</button>
        </>
      )}
      <button className="primary" onClick={place}>
        Place paper trade <ArrowRight size={16} />
      </button>
    </Modal>
  )
}

export function Chain({ m, idea, asOf, map }: { m: Market; idea: Idea; asOf: number; map: (side: Side, expiry: number, id: string) => void }) {
  const [side, setSide] = useState(idea.side)
  const [picked, setExpiry] = useState(idea.expiry)
  const [all, setAll] = useState(false)
  const expiry = expiries(m).includes(picked) ? picked : idea.expiry
  const rows = m.options
    .filter((q) => q.side === side && q.expiry === expiry && (all || Math.abs(q.strike / m.spot - 1) <= 0.22))
    .sort((a, b) => a.strike - b.strike)
  const nearest = rows.reduce<number | undefined>(
    (best, q) => (best == null || Math.abs(q.strike - m.spot) < Math.abs(best - m.spot) ? q.strike : best),
    undefined,
  )
  return (
    <section className="panel chain" aria-label="Options chain">
      <div className="row between" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <h2>
          {names[m.symbol] ?? m.symbol} options · {amount(m.spot)}
        </h2>
        <div className="row" style={{ gap: 12 }}>
          <div className="market-switch">
            <button aria-pressed={side === 'call'} onClick={() => setSide('call')}>Calls</button>
            <button aria-pressed={side === 'put'} onClick={() => setSide('put')}>Puts</button>
          </div>
          <Dates m={m} expiry={expiry} asOf={asOf} onPick={setExpiry} />
          <label className="row" style={{ gap: 5 }}>
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            All strikes
          </label>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              {['Strike', 'Bid', 'Ask', 'Implied vol.', 'Minimum cost', 'Map'].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((q) => {
              const lot = quotePlan(m, idea.budget, q)
              return (
                <tr key={q.id} className={q.strike === nearest ? 'nearest' : ''}>
                  <td>{price(q.strike)}</td>
                  <td>{q.bid ? amount(q.bid) : 'N/A'}</td>
                  <td>{q.ask ? amount(q.ask) : 'N/A'}</td>
                  <td>{q.iv ? number(q.iv, 0, 1) + '%' : 'N/A'}</td>
                  <td>{lot ? amount(lot.minimum) : 'N/A'}</td>
                  <td>
                    <button className="icon-btn" aria-label={'Map the ' + price(q.strike) + ' ' + side} disabled={!lot} onClick={() => map(side, expiry, q.id)}>
                      <ArrowRight size={15} />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function Portfolio({ items, feed, fresh, closeTrade, toMap }: { items: Position[]; feed: Feed; fresh: boolean; closeTrade: (p: Position) => void; toMap: () => void }) {
  const [view, setView] = useState<'open' | 'history'>('open')
  const open = items.filter((p) => !p.close)
  const done = items.filter((p) => p.close)
  const atCost = round(open.reduce((sum, p) => sum + p.plan.cost, 0))
  const realized = round(done.reduce((sum, p) => sum + p.close!.amount - p.plan.cost, 0))
  const rows = view === 'open' ? open : done
  return (
    <section className="panel portfolio" aria-label="Portfolio">
      <h2>Paper portfolio</h2>
      <p className="fine" style={{ marginBottom: 14 }}>Starting balance {amount(STARTING_CASH)}</p>
      <div className="balances">
        <span>
          Paper cash<b>{amount(cash(items))}</b>
        </span>
        <span>
          Open trades at cost<b>{amount(atCost)}</b>
        </span>
        <span>
          Realized P&amp;L<b className={tone(realized)}>{signed(realized)}</b>
        </span>
      </div>
      <div className="market-switch" style={{ width: 'fit-content' }}>
        <button aria-pressed={view === 'open'} onClick={() => setView('open')}>Open positions</button>
        <button aria-pressed={view === 'history'} onClick={() => setView('history')}>History</button>
      </div>
      {rows.length ? (
        rows.map((p) => <PaperRow key={p.id} p={p} feed={feed} fresh={fresh} closeTrade={closeTrade} />)
      ) : (
        <div className="empty">
          <img src={mascot} alt="" />
          <p>{view === 'open' ? 'No open paper trades yet.' : 'No closed trades yet.'}</p>
          <button className="primary" onClick={toMap}>Go to the map</button>
        </div>
      )}
    </section>
  )
}
