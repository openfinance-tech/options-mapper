import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUp, KeyRound, Maximize2, Minimize2, PanelLeft, PanelRight, Square, X } from 'lucide-react'
import {
  ChatError, answer, credits, guide, hasKey, keyPattern, models, questions, sensitive, setKey,
  type Context, type Pair, type Topic,
} from './chat'
import type { Plan } from './trading'
import { Modal } from './ui'
import { mascot } from './Builder'
import { strikes } from './TradeOptions'

export type Ask = { topic: Topic; trade?: Plan; id: number }

function bold(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))
}
function Reply({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = []
  let gap = true
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      gap = true
      continue
    }
    const item = line.match(/^\s*(?:[•*-]|\d+\.)\s+(.*)/)
    const last = blocks.at(-1)
    if (!gap && last && last.list === !!item) last.lines.push(item ? item[1] : line)
    else blocks.push({ list: !!item, lines: [item ? item[1] : line] })
    gap = false
  }
  return (
    <div className="answer-body">
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i}>
            {b.lines.map((l, j) => (
              <li key={j}>{bold(l)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{bold(b.lines.join(' '))}</p>
        ),
      )}
    </div>
  )
}

export function Assistant({
  context, open, ask, dock, setDock, close,
}: {
  context: Context
  open: boolean
  ask?: Ask
  dock: 'left' | 'right'
  setDock: (d: 'left' | 'right') => void
  close: () => void
}) {
  const [pairs, setPairs] = useState<Pair[]>([])
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const [connected, setConnected] = useState(false)
  const [balance, setBalance] = useState<number>()
  const [model, setModel] = useState(0)
  const [keyOpen, setKeyOpen] = useState(false)
  const [keyError, setKeyError] = useState('')
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [large, setLarge] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const history = useRef<HTMLDivElement>(null)
  const handled = useRef(0)
  const label = context.m.symbol + (context.plan ? ' · ' + context.plan.name + ' ' + strikes(context.plan) : ' · No trade selected')

  function fail(e: unknown) {
    const status = e instanceof ChatError ? e.status : 502
    if (status === 401 || status === 403) {
      setKey()
      setConnected(false)
      setBalance(undefined)
    }
    if (status === 402) setBalance(0)
    return e instanceof ChatError ? e.message : 'Couldn’t reach OpenFinance. Try again in a moment.'
  }
  async function verify() {
    setChecking(true)
    setKeyError('')
    try {
      setBalance(await credits())
      setConnected(true)
      setKeyOpen(false)
    } catch (e) {
      const message = fail(e)
      setKeyError(message)
      setNotice(message)
      setKey()
      setConnected(false)
    } finally {
      setChecking(false)
    }
  }
  useEffect(() => {
    if (hasKey()) void verify()
    const changed = () => {
      if (!hasKey()) {
        setConnected(false)
        setBalance(undefined)
      }
    }
    window.addEventListener('mapper-key-changed', changed)
    return () => {
      window.removeEventListener('mapper-key-changed', changed)
      controller.current?.abort()
    }
  }, [])
  const local = (q: string, c: Context) =>
    setPairs((p) => [...p, { id: crypto.randomUUID(), q, text: guide(c, q), context: label }])
  useEffect(() => {
    if (!ask || ask.id === handled.current) return
    handled.current = ask.id
    local(questions[ask.topic], ask.trade ? { ...context, plan: ask.trade } : context)
  }, [ask])
  useEffect(() => {
    const el = history.current
    if (el) el.scrollTop = el.scrollHeight
  }, [pairs, open])

  async function send(question: string) {
    const q = question.trim()
    if (!q || busy) return
    if (sensitive(q)) {
      setText('')
      setNotice('Paste your key only in Connect key. It was not sent.')
      return
    }
    setNotice('')
    setText('')
    if (!connected) return local(q, context)
    const id = crypto.randomUUID()
    const past = pairs
    setPairs((p) => [...p, { id, q, text: '', model: models[model][1], context: label }])
    const patch = (next: Partial<Pair>) => setPairs((p) => p.map((x) => (x.id === id ? { ...x, ...next } : x)))
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    try {
      await answer(context, q, past, model, request, (t) => patch({ text: t }))
    } catch (e) {
      patch({ issue: fail(e) })
    } finally {
      setBusy(false)
      credits().then(setBalance, () => {})
    }
  }
  function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const value = String(new FormData(form).get('key')).trim()
    form.reset()
    if (!keyPattern.test(value)) return setKeyError('An OpenFinance key starts with open_.')
    setKey(value)
    void verify()
  }
  if (!open) return null
  const longCall = context.plan && !context.plan.short && context.plan.long.side === 'call'
  return (
    <>
      {large && <div className="assistant-shade" onClick={() => setLarge(false)} />}
      <section id="openfinance-ai" className={'panel assistant' + (large ? ' chat-large' : '')} aria-label="OpenFi Agent">
        <div className="assistant-top row between">
          <div className="assistant-title row">
            <img src={mascot} alt="" />
            <span>
              <h3>OpenFi Agent</h3>
              <small>{connected ? (balance == null ? 'Connected' : balance.toLocaleString('en-US') + ' credits') : 'Local guide'}</small>
            </span>
          </div>
          <div className="row" style={{ gap: 2 }}>
            <button
              className="connect"
              onClick={() => {
                if (connected) {
                  controller.current?.abort()
                  setKey()
                } else setKeyOpen(true)
              }}
            >
              <KeyRound size={13} />
              {connected ? 'Forget key' : 'Connect key'}
            </button>
            <button className="icon-btn move-chat" aria-label={dock === 'right' ? 'Dock chat left' : 'Dock chat right'} onClick={() => setDock(dock === 'right' ? 'left' : 'right')}>
              {dock === 'right' ? <PanelLeft size={16} /> : <PanelRight size={16} />}
            </button>
            <button className="icon-btn ai-enlarge" aria-label={large ? 'Shrink chat' : 'Enlarge chat'} onClick={() => setLarge(!large)}>
              {large ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button className="icon-btn" aria-label="Close chat" onClick={close}>
              <X size={17} />
            </button>
          </div>
        </div>
        <div className="chat-content">
          <div className="chat-context">{label}</div>
          <div className="chat-history" ref={history} aria-live="polite">
            {!pairs.length && (
              <div className="welcome">
                <h2>Ask about this trade</h2>
                <p>The local guide is free. Connect your OpenFinance key for AI replies.</p>
              </div>
            )}
            {pairs.map((p) => (
              <div key={p.id}>
                <div className="chat-question">{p.q}</div>
                <div className="chat-reply">
                  <small>{p.model ?? 'Local guide'}</small>
                  <Reply text={p.text || (p.issue ? '' : 'Thinking…')} />
                  {p.issue && <p className="ai-error" role="alert">{p.issue}</p>}
                </div>
              </div>
            ))}
          </div>
          <div className="ask-box">
            {notice && <p className="ai-error" role="alert">{notice}</p>}
            {connected && (
              <select aria-label="Model" className="fine" value={model} onChange={(e) => setModel(Number(e.target.value))} style={{ marginBottom: 8 }}>
                {models.map(([id, name], i) => (
                  <option key={id} value={i}>{name}</option>
                ))}
              </select>
            )}
            <div className="quick-questions">
              {['Explain this trade', 'Max loss?', longCall ? 'More upside?' : 'Compare trades'].map((q) => (
                <button key={q} disabled={busy} onClick={() => send(q === 'More upside?' ? questions.upside : q)}>
                  {q}
                </button>
              ))}
            </div>
            <div className="composer">
              <textarea
                aria-label="Ask OpenFi Agent"
                placeholder="Ask about strikes, risk or timing"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    void send(text)
                  }
                }}
              />
              {busy ? (
                <button aria-label="Stop" onClick={() => controller.current?.abort()}>
                  <Square size={12} />
                </button>
              ) : (
                <button aria-label="Send" disabled={!text.trim()} onClick={() => send(text)}>
                  <ArrowUp size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
      {keyOpen && (
        <Modal title="Connect key" close={() => setKeyOpen(false)}>
          <p>
            This tab keeps the key in session storage. Requests pass through this site's server, which does not store the key.
            The key can authorize trades, so only enter it in a copy you trust and keep it private.
          </p>
          <form className="key-entry" onSubmit={connect} style={{ display: 'grid', gap: 10 }}>
            <input name="key" type="password" aria-label="OpenFinance key" placeholder="open_…" autoComplete="off" />
            {keyError && <p className="ai-error" role="alert">{keyError}</p>}
            <button className="primary" disabled={checking}>{checking ? 'Checking…' : 'Connect'}</button>
          </form>
        </Modal>
      )}
    </>
  )
}
