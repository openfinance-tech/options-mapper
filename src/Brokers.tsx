import { useEffect, useRef, useState, type FormEvent } from 'react'
import { brokerRequest, hasKey } from './chat'
import { Modal } from './ui'

export const logos = {
  coinbase: 'https://openfinance.tech/blueprints/assets/coinbase-mark.png',
  robinhood: 'https://openfinance.tech/assets/robinhood.png',
}
export function BrokerIcons() {
  return (
    <span className="exchange-pair">
      <img className="exchange-icon" src={logos.coinbase} alt="" />
      <img className="exchange-icon" src={logos.robinhood} alt="" />
    </span>
  )
}
type Result = Awaited<ReturnType<typeof brokerRequest>>['brokers']

export function useBrokers() {
  const [result, set] = useState<Result>()
  const [busy, wait] = useState(false)
  const [error, flag] = useState('')
  const manual = useRef<string | undefined>(undefined)
  const active = useRef<AbortController | undefined>(undefined)
  function forget() {
    active.current?.abort()
    manual.current = undefined
    set(undefined)
    flag('')
    wait(false)
  }
  async function check(key?: string) {
    active.current?.abort()
    const request = new AbortController()
    active.current = request
    if (key) manual.current = key
    wait(true)
    flag('')
    try {
      const data = await brokerRequest(request.signal, hasKey() ? undefined : manual.current)
      if (!request.signal.aborted) set(data.brokers)
    } catch (e) {
      if (!request.signal.aborted) {
        set(undefined)
        flag(e instanceof Error ? e.message : 'Unable to check connections. Try again.')
      }
    } finally {
      if (active.current === request) wait(false)
    }
  }
  useEffect(() => {
    window.addEventListener('mapper-key-changed', forget)
    return () => {
      window.removeEventListener('mapper-key-changed', forget)
      active.current?.abort()
    }
  }, [])
  return { result, busy, error, check, forget, remembered: () => !!manual.current }
}

export function Brokers({ brokers, close }: { brokers: ReturnType<typeof useBrokers>; close: () => void }) {
  const { result, busy, error, check, forget } = brokers
  const tabKey = hasKey()
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const value = String(new FormData(form).get('key') ?? '').trim()
    form.reset()
    void check(value || undefined)
  }
  return (
    <Modal title="Broker connections" close={close}>
      <div className="broker-list">
        {(['coinbase', 'robinhood'] as const).map((name) => {
          const connected = result?.find((b) => b.name === name)?.connected
          return (
            <div className="broker-row" key={name}>
              <img className="exchange-icon" src={logos[name]} alt="" />
              <div>
                <b>{name === 'coinbase' ? 'Coinbase' : 'Robinhood'}</b>
                <p className="fine">
                  {connected === true ? 'Connected' : connected === false ? 'Not connected' : result ? 'Status unavailable' : 'Not checked'}
                </p>
              </div>
              <a className="outline" href="https://openfinance.tech/connectors" target="_blank" rel="noreferrer">
                Manage ↗
              </a>
            </div>
          )
        })}
      </div>
      <div className="broker-check">
        <b>Check connection status</b>
        <form onSubmit={submit}>
          <div className="broker-key">
            {!tabKey && <input name="key" type="password" aria-label="OpenFinance key" placeholder="open_…" autoComplete="off" />}
            <button className="primary" disabled={busy}>
              {busy ? 'Checking…' : 'Check'}
            </button>
          </div>
        </form>
        {error && <p className="broker-error" role="alert">{error}</p>}
        <p className="fine">
          {tabKey ? 'Uses the key connected in this tab.' : 'The key is kept in memory only.'} This app does not read holdings from either broker.
        </p>
        {(result || brokers.remembered()) && (
          <button className="outline" onClick={forget}>Forget</button>
        )}
      </div>
    </Modal>
  )
}
