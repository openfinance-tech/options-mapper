import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { EventEmitter } from 'node:events'
import { brokers } from '../server/brokers.mjs'
import { brokerDraft, coinbaseLink, stockInput } from '../src/stocks'
import { initial, choices, pnl, type Market } from '../src/trading'
import { parseEquity } from '../server/stocks.mjs'
import { cached } from '../server/market.mjs'
import { guide } from '../src/chat'

test('Stock mapping uses only whole standard long contracts and keeps the exact expiry', () => {
  const today = Date.parse('2026-12-24T10:00Z')
  const data = {
    lastTrade: 'LAST TRADE: $100 (AS OF DEC 24, 2026)',
    table: {
      rows: [
        { expirygroup: 'January 15, 2027' },
        ...[99, 100, 101, 102].map((strike, i) => ({
          strike,
          drillDownURL:
            '/chain/spy' + (i === 3 ? '1' : '---') + '270115c' + String(strike * 1000).padStart(8, '0'),
          c_Ask: 3.5 - i,
          c_Bid: 3.4 - i,
          p_Ask: 1.5 + i,
          p_Bid: 1.4 + i,
        })),
      ],
    },
  }
  const m = parseEquity('SPY', data, today) as Market
  assert.equal(m.options.length, 6)
  assert.equal(m.dateOnly, true)
  assert.equal(m.asOf, today)
  const idea = initial(m, today)
  const { list, plan: p } = choices(m, idea)
  assert.ok(p)
  assert.equal(list.length, 3)
  assert.ok(list.every((x) => !x.short && x.units === x.quantity * 100 && Number.isInteger(x.quantity)))
  assert.equal(idea.budget, 5000)
  assert.equal(p.cost, 5000)
  assert.equal(pnl(p, 105), 5000)
  const link = coinbaseLink('SPY', p.long.expiry)
  assert.equal(link, 'https://www.coinbase.com/advanced-trade/equity-options/SPY?expiry=2027-01-15')
  assert.deepEqual(stockInput(link!), { symbol: 'SPY', date: '2027-01-15' })
  assert.equal(stockInput('https://www.coinbase.com.bad.org/advanced-trade/equity-options/SPY'), undefined)
  assert.match(brokerDraft('SPY', p, 2.5, 1), /maximum premium \$250\.00/)
  const exp = guide({ m, plan: p, list, idea, asOf: today, offline: false, iv: 30 }, 'expiry')
  assert.doesNotMatch(exp, /08:00|Deribit/)
})

async function run(method: string, url: string, extra: Record<string, string>) {
  const headers = { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-api-key': 'open_' + 'testkeyhere', ...extra }
  let code = 200,
    body = '',
    calls = 0
  const res = Object.assign(new EventEmitter(), {
    setHeader() {},
    writeHead(n: number) {
      code = n
      return res
    },
    end(v: string) {
      body = v
    },
  })
  await brokers({ method, url, headers } as any, res as any, (async (input: any, init?: RequestInit) => {
    calls++
    assert.equal(String(input), 'https://api.openfinance.tech/agent/mcp-servers')
    assert.equal(init?.redirect, 'error')
    return Response.json({ data: { servers: [{ slug: 'robinhood', connected: true, token: 'private' }] } })
  }) as any)
  return { code, body, calls }
}
test('Broker status answers this page only, returns no private fields, and has no other action', async () => {
  const ok = await run('GET', '/api/brokers', {})
  assert.deepEqual(JSON.parse(ok.body).brokers, [
    { name: 'coinbase', connected: null },
    { name: 'robinhood', connected: true },
  ])
  assert.doesNotMatch(ok.body, /private|open_/)
  const live = { host: 'my-mapper.vercel.app', origin: 'https://my-mapper.vercel.app' }
  assert.equal((await run('GET', '/api/brokers', live)).calls, 1)
  assert.equal((await run('GET', '/api/brokers', { origin: 'https://evil.test' })).code, 403)
  assert.equal((await run('GET', '/api/brokers', { 'sec-fetch-site': 'cross-site' })).code, 403)
  assert.equal((await run('GET', '/api/brokers', { 'x-api-key': 'nope' })).code, 401)
  assert.equal((await run('POST', '/api/brokers', {})).code, 404)
  assert.equal((await run('POST', '/api/brokers/robinhood', {})).code, 404)
})

test('A failing ticker is remembered, and only four tickers load at once', async () => {
  let reads = 0
  const fail = () => cached('stock:ZZZZZ', 1000, async () => (reads++, Promise.reject(new Error('none'))))
  await assert.rejects(fail())
  await assert.rejects(fail())
  assert.equal(reads, 1)
  let release = () => {}
  const wait = new Promise<void>((r) => (release = r))
  const four = ['A', 'B', 'C', 'D'].map((k) => cached('stock:' + k, 1000, () => wait))
  await assert.rejects(cached('stock:E', 1000, async () => 1), /Busy/)
  release()
  await Promise.all(four)
  assert.equal(await cached('stock:E', 1000, async () => 1), 1)
})
