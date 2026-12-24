import { useState, type FormEvent } from 'react'
import { RefreshCw } from 'lucide-react'
import { earlyExit, round, type Feed, type Position } from './trading'
import { amount, date, number, price, signed, stamp, tone } from './format'
import type { useExchangePositions } from './deribitPositions'
import { Modal } from './ui'
import { strikes } from './TradeOptions'

export type PositionsProps = {
  items: Position[]
  feed: Feed
  fresh: boolean
  closeTrade: (p: Position) => void
  exchange: ReturnType<typeof useExchangePositions>
}

export function PaperRow({ p, feed, fresh, closeTrade }: { p: Position; feed: Feed; fresh: boolean; closeTrade: (p: Position) => void }) {
  const m = feed.markets.find((x) => x.symbol === p.idea.symbol)
  const expired = p.idea.expiry <= Date.now()
  const exit = m && !expired && !p.close ? earlyExit(m, p.plan) : undefined
  const result = p.close ? round(p.close.amount - p.plan.cost) : exit == null ? undefined : round(exit - p.plan.cost)
  return (
    <div className="position">
      <span>
        <b>
          {p.idea.symbol} {p.plan.name}
        </b>
        {strikes(p.plan)} · {date(p.idea.expiry)}
      </span>
      <span>
        <b>{amount(p.plan.cost)}</b>Cost
      </span>
      <span>
        <b>{p.plan.quantity}</b>Contracts
      </span>
      <span>
        <b className={result == null ? '' : tone(result)}>{result == null ? 'N/A' : signed(result)}</b>
        {p.close ? (p.close.final ? 'Settled at ' + price(p.close.final) : 'Closed') : fresh ? 'Est. exit P&L' : 'Est. exit, stale quotes'}
      </span>
      {p.close ? (
        <span className="fine">{date(p.close.time)}</span>
      ) : expired ? (
        <span className="fine">Awaiting settlement</span>
      ) : (
        <button className="outline" onClick={() => closeTrade(p)}>
          Close trade
        </button>
      )}
    </div>
  )
}

export function Positions({ items, feed, fresh, closeTrade, exchange }: PositionsProps) {
  const [view, setView] = useState<'paper' | 'deribit'>('paper')
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState('')
  const open = items.filter((p) => !p.close)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const id = String(data.get('id')).trim(),
      secret = String(data.get('secret')).trim()
    form.reset()
    if (id.startsWith('open_') || secret.startsWith('open_'))
      return setError('That is an OpenFinance key. Enter a Deribit client ID and secret.')
    if (!id || !secret) return setError('Enter both the client ID and the secret.')
    setError('')
    setConnecting(false)
    exchange.connect(id, secret)
  }
  return (
    <div className="chain">
      <div className="market-switch" style={{ width: 'fit-content' }}>
        <button aria-pressed={view === 'paper'} onClick={() => setView('paper')}>Paper</button>
        <button aria-pressed={view === 'deribit'} onClick={() => setView('deribit')}>Deribit</button>
      </div>
      {view === 'paper' ? (
        open.length ? (
          open.map((p) => <PaperRow key={p.id} p={p} feed={feed} fresh={fresh} closeTrade={closeTrade} />)
        ) : (
          <p className="no-trades">No open paper trades.</p>
        )
      ) : exchange.state === 'connected' ? (
        <>
          <div className="row between">
            <span className="fine">Read only · {exchange.asOf && stamp(exchange.asOf)}</span>
            <span className="row">
              <button className="icon-btn" aria-label="Refresh positions" disabled={exchange.refreshing} onClick={exchange.refresh}>
                <RefreshCw size={15} />
              </button>
              <button className="outline" onClick={exchange.disconnect}>Disconnect</button>
            </span>
          </div>
          {exchange.rows.length ? (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    {['Instrument', 'Side', 'Size', 'Entry', 'Mark', 'Unrealized P&L'].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {exchange.rows.map((r) => (
                    <tr key={r.instrument}>
                      <td>{r.instrument}</td>
                      <td>{r.side}</td>
                      <td>{number(r.size, 0, 4)}</td>
                      <td>{amount(r.entry)}</td>
                      <td>{amount(r.mark)}</td>
                      <td className={tone(r.pnl)}>{signed(r.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="no-trades">No open USDC option positions.</p>
          )}
        </>
      ) : (
        <div className="no-trades">
          {exchange.error && <p className="warning" role="alert">{exchange.error}</p>}
          <button className="outline" disabled={exchange.state === 'connecting'} onClick={() => setConnecting(true)}>
            {exchange.state === 'connecting' ? 'Connecting…' : 'Connect Deribit'}
          </button>
        </div>
      )}
      {connecting && (
        <Modal title="Connect Deribit" close={() => setConnecting(false)}>
          <p>
            Use a key with <b>trade read</b> access only. The secret is never saved. Closing the tab ends the connection.
          </p>
          <form className="key-entry" onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
            <input name="id" aria-label="Client ID" placeholder="Client ID" autoComplete="off" />
            <input name="secret" type="password" aria-label="Shared secret" placeholder="Shared secret" autoComplete="off" />
            {error && <p className="warning" role="alert">{error}</p>}
            <button className="primary">Connect</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
