import { useEffect, useRef, useState } from 'react'

export type Holding = {
  instrument: string
  side: 'Long' | 'Short'
  size: number
  entry: number
  mark: number
  pnl: number
}

export function parseHoldings(data: unknown): Holding[] {
  if (!Array.isArray(data)) throw Error('Invalid result')
  const holdings: Holding[] = []
  for (const row of data) {
    if (row?.size === 0 || row?.direction === 'zero') continue
    const pnl = row.floating_profit_loss_usd ?? row.floating_profit_loss
    if (
      typeof row.instrument_name !== 'string' ||
      !['sell', 'buy'].includes(row.direction) ||
      ![row.size, row.average_price, row.mark_price, pnl].every(Number.isFinite)
    )
      throw Error('Invalid position')
    holdings.push({
      instrument: row.instrument_name,
      side: row.direction === 'sell' ? 'Short' : 'Long',
      size: Math.abs(row.size),
      entry: row.average_price,
      mark: row.mark_price,
      pnl,
    })
  }
  return holdings
}

const url = 'wss://www.deribit.com/ws/api/v2'
const scope = 'connection trade:read account:none wallet:none block_trade:none block_rfq:none'
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('')

// Sign in this tab. No shared secret, bearer token or private position is written
// to storage, the local server, or the OpenFi Agent context.
async function signedRequest(id: string, secret: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const nonce = crypto.randomUUID()
  const timestamp = Date.now()
  const data = 'options-mapper'
  const signature = hex(
    await crypto.subtle.sign('HMAC', key, enc.encode([timestamp, nonce, data].join('\n'))),
  )
  return { grant_type: 'client_signature', client_id: id, timestamp, nonce, signature, data, scope }
}
type Snapshot = {
  state: 'off' | 'connecting' | 'connected'
  rows: Holding[]
  error?: string
  asOf?: number
  refreshing?: boolean
}
const empty: Snapshot = { state: 'off', rows: [] }
export function useExchangePositions() {
  const [snapshot, update] = useState<Snapshot>(empty)
  const session = useRef<{ close: () => void; read: () => void } | undefined>(undefined)
  useEffect(() => {
    const stop = () => {
      session.current?.close()
      session.current = undefined
    }
    const hide = () => {
      stop()
      update(empty)
    }
    const wake = () => {
      if (!document.hidden) session.current?.read()
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('pagehide', hide)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('pagehide', hide)
    }
  }, [])
  function disconnect() {
    session.current?.close()
    session.current = undefined
    update(empty)
  }
  function connect(client: string, secret: string) {
    disconnect()
    update({ state: 'connecting', rows: [] })
    let socket: WebSocket
    let closed = false,
      authenticated = false,
      pending = 0,
      id = 0
    let poll: number | undefined, timeout: number | undefined
    const close = () => {
      closed = true
      window.clearTimeout(timeout)
      window.clearInterval(poll)
      if (socket && socket.readyState < 2) socket.close()
    }
    function fail(error: string) {
      if (closed) return
      close()
      session.current = undefined
      update({ ...empty, error })
    }
    function deadline() {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(
        () => fail('Deribit did not respond. Reconnect to refresh positions.'),
        15000,
      )
    }
    function read() {
      if (closed || !authenticated || pending || socket.readyState !== 1) return
      update((old) => ({ ...old, refreshing: true }))
      deadline()
      pending = ++id
      socket.send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: pending,
          method: 'private/get_positions',
          params: { currency: 'USDC', kind: 'option' },
        }),
      )
    }
    session.current = { close, read }
    try {
      socket = new WebSocket(url)
    } catch {
      fail('Cannot open the Deribit connection.')
      return
    }
    deadline()
    socket.onopen = async () => {
      try {
        const params = await signedRequest(client, secret)
        if (closed) return
        pending = ++id
        socket.send(JSON.stringify({ jsonrpc: '2.0', id: pending, method: 'public/auth', params }))
      } catch {
        fail('Unable to sign in. Check the key type and this browser’s secure connection.')
      } finally {
        secret = ''
      }
    }
    socket.onmessage = (event) => {
      if (closed || !pending) return
      try {
        const response = JSON.parse(event.data)
        if (response.id !== pending) return
        pending = 0
        window.clearTimeout(timeout)
        if (response.error) {
          fail(
            authenticated
              ? 'Deribit could not read these positions. Check trade read access.'
              : 'Deribit did not accept this key. Check the client ID, secret and read access.',
          )
          return
        }
        if (!authenticated) {
          const granted = String(response.result?.scope).split(/\s+/)
          if (
            !granted.includes('trade:read') ||
            !granted.includes('connection') ||
            granted.some((item) => item.includes('write') || item.startsWith('session:'))
          ) {
            fail('A connection with trade read access is required.')
            return
          }
          authenticated = true
          read()
          poll = window.setInterval(() => {
            if (!document.hidden) read()
          }, 30000)
        } else {
          const rows = parseHoldings(response.result)
          update({ state: 'connected', rows, asOf: Date.now() })
        }
      } catch {
        fail('The position response was incomplete. Reconnect to try again.')
      }
    }
    socket.onclose = () => fail('Deribit disconnected. Reconnect to refresh positions.')
    socket.onerror = () => fail('Unable to reach Deribit. Check your connection and try again.')
  }
  return { ...snapshot, connect, disconnect, refresh: () => session.current?.read() }
}
