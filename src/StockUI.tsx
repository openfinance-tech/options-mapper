import { useState, type FormEvent } from 'react'
import { RefreshCw } from 'lucide-react'
import { pnl, quotePlan, round, type Idea, type Market, type Plan } from './trading'
import { amount, date, price, signed, stamp, tone } from './format'
import { brokerDraft, coinbaseLink, stockInput, tickers, type useStock } from './stocks'
import { Modal } from './ui'

type StockState = ReturnType<typeof useStock>

export function StockSearch({ stock, close }: { stock: StockState; close: () => void }) {
  const [text, set] = useState('')
  const [bad, setBad] = useState(false)
  async function go(symbol: string, date?: string) {
    if (await stock.load(symbol, { date })) close()
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    const input = stockInput(text)
    setBad(!input)
    if (input) void go(input.symbol, input.date)
  }
  const cancel = () => {
    stock.stop()
    close()
  }
  return (
    <Modal title="Search US stocks and ETFs" close={cancel}>
      <form className="ticker-input row" style={{ gap: 8 }} onSubmit={submit}>
        <input aria-label="Ticker or Coinbase options link" placeholder="Ticker or Coinbase options link" value={text} onChange={(e) => set(e.target.value)} />
        <button className="outline">Load</button>
      </form>
      {bad && <p className="warning" role="alert">Enter a ticker or a Coinbase options link.</p>}
      {stock.pending && <p className="fine" role="status">Loading {stock.pending}…</p>}
      {stock.error && <p className="warning" role="alert">{stock.error}</p>}
      <div className="ticker-results">
        {Object.entries(tickers).map(([symbol, name]) => (
          <button key={symbol} onClick={() => go(symbol)}>
            <b>{symbol}</b>
            <span className="fine">{name}</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

export function StockData({ m, stock }: { m: Market; stock: StockState }) {
  return (
    <>
      <p className="fine">Stock and option data is delayed and unofficial. Fees are excluded.</p>
      {stock.stale && <p className="warning" role="alert">The last refresh failed.</p>}
      <button className="outline" disabled={!!stock.pending} onClick={() => stock.load(m.symbol, { refresh: true })}>
        <RefreshCw size={14} />
        {stock.pending ? 'Refreshing…' : 'Refresh quotes'}
      </button>
    </>
  )
}

export function StockReview({ m, plan, idea, asOf, close }: { m: Market; plan: Plan; idea: Idea; asOf: number; close: () => void }) {
  const [broker, setBroker] = useState<'coinbase' | 'robinhood'>('coinbase')
  const [contracts, setContracts] = useState(String(plan.quantity || 1))
  const [limitText, setLimit] = useState(plan.long.ask!.toFixed(2))
  const [manual, setManual] = useState('')
  const [note, setNote] = useState('')
  const count = /^\d{1,5}$/.test(contracts) ? Number(contracts) : 0
  const limit = /^\d+(\.\d{0,2})?$/.test(limitText) ? Number(limitText) : 0
  // Size the edited ticket with the shared pricing function: a budget of exactly count contracts at the limit.
  const ticket =
    count > 0 && limit > 0
      ? quotePlan(m, round(count * 100 * limit) + 0.005, { ...plan.long, ask: limit, bid: null })
      : undefined
  const expired = idea.expiry <= Date.now()
  const over = !!ticket && ticket.cost > idea.budget
  const blocked = !ticket || over || expired
  async function open() {
    if (blocked) return
    setManual('')
    if (broker === 'coinbase') {
      const link = coinbaseLink(m.symbol, idea.expiry)
      if (link) window.open(link, '_blank', 'noopener,noreferrer')
      setNote('On Coinbase, pick the ' + price(plan.long.strike) + ' ' + plan.long.side + ' expiring ' + date(idea.expiry) + '.')
      return
    }
    const draft = brokerDraft(m.symbol, ticket!, limit, count)
    const copied = navigator.clipboard.writeText(draft)
    window.open('https://openfinance.tech/chat', '_blank', 'noopener,noreferrer')
    try {
      await copied
      setNote('Preview request copied. Paste it into the OpenFinance chat.')
    } catch {
      setManual(draft)
      setNote('The clipboard is blocked. Copy this text by hand.')
    }
  }
  return (
    <Modal title="Review trade" close={close}>
      <div className="stock-contract">
        <b>
          {m.symbol} {price(plan.long.strike)} {plan.long.side}
        </b>
        <p className="fine">
          Expires {date(idea.expiry)} · Ask {amount(plan.long.ask!)} · Retrieved {stamp(asOf)}
        </p>
      </div>
      <div className="choose-broker">
        {(['coinbase', 'robinhood'] as const).map((b) => (
          <button key={b} aria-pressed={broker === b} onClick={() => setBroker(b)}>
            {b === 'coinbase' ? 'Coinbase' : 'Robinhood'}
          </button>
        ))}
      </div>
      <div className="stock-limit">
        <label>
          Contracts
          <input inputMode="numeric" value={contracts} onChange={(e) => setContracts(e.target.value)} />
        </label>
        <label>
          Limit per share ($)
          <input inputMode="decimal" value={limitText} onChange={(e) => setLimit(e.target.value)} />
        </label>
      </div>
      <dl className="metrics">
        <div>
          <dt>Max premium</dt>
          <dd>{ticket ? amount(ticket.cost) : 'N/A'}</dd>
        </div>
        <div>
          <dt>Break-even</dt>
          <dd>{ticket ? price(ticket.even) : 'N/A'}</dd>
        </div>
        <div>
          <dt>Result at {price(idea.target)}</dt>
          <dd className={ticket ? tone(pnl(ticket, idea.target)) : ''}>{ticket ? signed(pnl(ticket, idea.target)) : 'N/A'}</dd>
        </div>
      </dl>
      {!ticket && <p className="warning">Enter whole contracts and a limit to the cent.</p>}
      {over && <p className="warning">The premium is over your {amount(idea.budget)} budget.</p>}
      {expired && <p className="warning">This expiry has passed.</p>}
      <button className="primary" disabled={blocked} onClick={open}>
        {broker === 'coinbase' ? 'Open Coinbase' : 'Copy preview request and open OpenFinance'}
      </button>
      {note && <p role="status">{note}</p>}
      {manual && (
        <div className="broker-finish">
          <textarea readOnly aria-label="Preview request" value={manual} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      <p className="fine">No order sent. Fees excluded. You can lose the full premium.</p>
    </Modal>
  )
}
