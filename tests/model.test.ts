import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  aggregate,
  bestAtTarget,
  callExample,
  upside,
  cash,
  choices,
  earlyExit,
  expiries,
  initial,
  payout,
  pnl,
  quotePlan,
  round,
  STARTING_CASH,
  type Market,
  type Quote,
  type Feed,
  type Position,
} from '../src/trading'

const feed: Feed = JSON.parse(readFileSync(new URL('../public/snapshot.json', import.meta.url), 'utf8'))
const market: Market = { spot: 100, symbol: 'EX', estimated: false, change: 1, options: [] }
const long: Quote = {
  id: 'long',
  expiry: 12345,
  side: 'call',
  strike: 100,
  bid: 4,
  ask: 5,
  fee: 0.0003,
  step: 1,
  mult: 1,
  iv: 40,
}
const short: Quote = { ...long, id: 'short', strike: 110, bid: 1, ask: 2 }

test('spread pays the difference in intrinsic values, limited to the width', () => {
  for (const side of ['call', 'put'] as const) {
    const d = side === 'call' ? 1 : -1
    const p = quotePlan(market, 10, { ...long, side }, { ...short, side, strike: 100 + 10 * d })!
    assert.equal(p.quantity, 2)
    assert.equal(p.premium, 8)
    assert.equal(p.fees, 0.12)
    assert.equal(p.cost, 8.12)
    assert.equal(p.even, 100 + 4.06 * d)
    assert.equal(pnl(p, p.even), 0)
    assert.equal(pnl(p, 100 - d * 20), -8.12)
    assert.equal(pnl(p, 100 + d * 6), 3.88)
    assert.equal(pnl(p, 100 + d * 20), p.max)
    assert.equal(payout(p, 100 + d * 20), 20)
  }
})
test('single calls have uncapped upside, single puts stop at zero', () => {
  for (const side of ['call', 'put'] as const) {
    const p = quotePlan(market, 6, { ...long, side })!
    assert.equal(p.quantity, 1)
    assert.equal(p.cost, 5.03)
    assert.equal(p.max, side === 'call' ? Infinity : 94.97)
    assert.equal(pnl(p, p.even), 0)
    assert.equal(pnl(p, 0), side === 'call' ? -5.03 : 94.97)
  }
})
test('fee cap, multipliers and minimum steps affect budget', () => {
  const q = { ...long, fee: 0.2, mult: 10, step: 0.1 }
  const small = quotePlan(market, 5.62, q)!
  assert.equal(small.quantity, 0)
  assert.equal(small.minimum, 5.63)
  const p = quotePlan(market, 11.25, q)!
  assert.equal(p.quantity, 0.2)
  assert.equal(p.units, 2)
  assert.equal(p.cost, 11.25)
})
test('reject crossed or missing quotes, invalid spreads and bad budgets', () => {
  for (const q of [
    { ...long, ask: null },
    { ...long, bid: 8 },
  ])
    assert.equal(quotePlan(market, 5, q), undefined)
  for (const leg of [
    { ...short, bid: null },
    { ...short, expiry: 0 },
    { ...short, mult: 2 },
    { ...short, strike: 92 },
    { ...short, bid: 5, ask: 6 },
    { ...short, strike: 101 },
  ])
    assert.equal(quotePlan(market, 10, long, leg), undefined)
  assert.equal(quotePlan(market, NaN, long), undefined)
})
test('early exit sells at bid and buys back at ask, with both fees', () => {
  const p = quotePlan(market, 10, long, short)!
  assert.equal(earlyExit(market, p), undefined)
  assert.equal(earlyExit({ ...market, options: [long, short] }, p), 3.88)
  assert.equal(earlyExit({ ...market, options: [long, { ...short, ask: 10 }] }, p), undefined)
})
test('saved quotes cover all four markets, expiry dates and both directions', () => {
  assert.equal(feed.markets.length, 4)
  let valid = 0
  for (const m of feed.markets) {
    assert.ok(m.bars!.length > 260)
    for (const side of ['call', 'put'] as const)
      for (const expiry of expiries(m))
        for (const budget of [1, 50, 100, 250, 500]) {
          const idea = initial(m, feed.asOf, { side, expiry, budget })
          const o = choices(m, idea)
          if (budget === 250) assert.ok(o.plan)
          assert.equal(o.list.length, new Set(o.list.map((p) => p.key)).size)
          for (const p of o.list) {
            assert.ok(p.cost > 0 && p.cost <= budget)
            assert.equal(pnl(p, p.even), 0)
            assert.equal(p.long.side, side)
            assert.equal(p.long.expiry, expiry)
            const ratio = p.quantity / p.long.step
            assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-6)
            assert.equal(round(p.premium + p.fees), p.cost)
            if (p.short) assert.equal(pnl(p, p.short.strike), p.max)
            valid++
          }
        }
  }
  assert.ok(valid > 150)
})
test('trade list covers every affordable single and debit spread and stays ordered on selection', () => {
  const m = feed.markets.find((m) => m.symbol === 'BTC')!
  for (const side of ['call', 'put'] as const) {
    const idea = initial(m, feed.asOf, { side, budget: 250 })
    const { list, plan } = choices(m, idea)
    const quotes = m.options.filter((q) => q.side === side && q.expiry === idea.expiry)
    const expected = new Set<string>()
    for (const buy of quotes)
      for (const sell of [undefined, ...quotes]) {
        const p = quotePlan(m, idea.budget, buy, sell)
        if (p && p.quantity > 0 && p.cost > 0 && p.cost <= idea.budget) expected.add(p.key)
      }
    const keys = list.map((p) => p.key)
    assert.equal(keys.length, expected.size)
    assert.deepEqual(new Set(keys), expected)
    assert.ok(list.slice(0, 3).every((p) => p.short))
    assert.ok(list.slice(3, 6).every((p) => !p.short))
    assert.ok(plan && keys.slice(0, 6).includes(plan.key))
    const picked = choices(m, { ...idea, chosen: keys[5] })
    assert.equal(picked.plan?.key, keys[5])
    assert.deepEqual(
      picked.list.map((p) => p.key),
      keys,
    )
  }
})
test('a spread can fit even when the single buy costs too much', () => {
  const m = { ...market, options: [long, short] }
  const idea = initial(m, 0, { budget: 4.5 })
  const { list } = choices(m, idea)
  assert.deepEqual(
    list.map((p) => p.key),
    ['long~short', 'short'],
  )
  const blocked = choices(m, { ...idea, chosen: 'long' })
  assert.equal(blocked.plan, undefined)
  assert.equal(blocked.minimum, 5.03)
  assert.equal(choices(m, { ...idea, budget: 1 }).list.length, 0)
})
test('an explicit contract stays selected and never silently changes when unavailable', () => {
  const m = feed.markets[0],
    idea = initial(m, feed.asOf)
  const p = choices(m, idea).list.at(-1)!
  assert.equal(choices(m, { ...idea, chosen: p.key }).plan?.key, p.key)
  assert.equal(choices(m, { ...idea, chosen: 'missing' }).plan, undefined)
})
test('paper cash reserves premium once and credits exit proceeds once', () => {
  const m = feed.markets[0],
    idea = initial(m, feed.asOf)
  const plan = choices(m, idea).plan!
  const p: Position = { id: 'x', asOf: feed.asOf, snapshot: true, opened: feed.asOf, plan, idea }
  assert.equal(cash([p]), round(STARTING_CASH - plan.cost))
  assert.equal(cash([{ ...p, close: { time: 0, amount: 25 } }]), round(STARTING_CASH - plan.cost + 25))
})
test('candle aggregation preserves opens, closes, extremes, and volume', () => {
  assert.deepEqual(
    aggregate(
      [
        [0, 5, 7, 3, 6, 8],
        [3600000, 6, 9, 4, 8, 5],
        [14400000, 8, 8, 7, 7, 3],
      ],
      4,
    ),
    [
      [0, 5, 9, 3, 8, 13],
      [14400000, 8, 8, 7, 7, 3],
    ],
  )
})

import { band, cdf, deviation, level, odds, projected, realized, vanilla } from '../src/pricing'
test('scenario pricing, odds, mapped lines and expiry amounts agree for calls and puts', () => {
  assert.ok(Math.abs(cdf(0) - 0.5) < 1e-6)
  assert.ok(Math.abs(vanilla(100, 100, 'call', 0.2) - 7.96557) < 0.00001)
  const s = deviation(70, 30 * 86400000)
  assert.ok(Math.abs(odds(94, 100, 'call', s) + odds(94, 100, 'put', s) - 1) < 1e-7)
  assert.ok(Math.abs(band(100, s)[0] * band(100, s)[1] - 10000) < 0.0001)
  assert.equal(realized([], 30), null)
  for (const side of ['call', 'put'] as const) {
    const d = side === 'call' ? 1 : -1
    const p = quotePlan(market, 10, { ...long, side }, { ...short, side, strike: 100 + 10 * d })!
    for (const gain of [-p.cost * 0.9, -p.cost * 0.5, 0, p.max * 0.9]) {
      const strike = level(p, gain, s)
      assert.equal(projected(p, strike, 30 * 86400000, 70), round(gain))
    }
    for (const price of [0, 85, 100, 108, 130]) {
      assert.equal(projected(p, price, 0, 25), pnl(p, price))
      assert.equal(projected(p, price, 0, 90), pnl(p, price))
    }
  }
})
import { openFinance } from '../server/openfinance.mjs'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
test('OpenFinance relay forwards only credit checks and chat requests with a fixed destination', async () => {
  const fake = 'open_' + 'local_fixture_only'
  async function relay(method: string, path: string, origin = 'http://127.0.0.1:5188') {
    const body = JSON.stringify({
      model: 'test',
      messages: [{ role: 'user', content: 'Hello' }],
      tools: ['other'],
    })
    const req = Object.assign(Readable.from([Buffer.from(body)]), {
      method,
      url: '/api/of?path=' + encodeURIComponent(path),
      headers: {
        origin,
        host: '127.0.0.1:5188',
        'x-api-key': fake,
        'content-type': 'application/json',
        cookie: 'ignore',
      },
    })
    let status = 200,
      output = '',
      reached = false
    const res = Object.assign(new EventEmitter(), {
      setHeader() {},
      flushHeaders() {},
      writeHead(code: number) {
        status = code
        return this
      },
      write(part: Uint8Array) {
        output += new TextDecoder().decode(part)
      },
      end(str = '') {
        output += str
      },
    })
    await openFinance(req, res, async (url: RequestInfo | URL, init?: RequestInit) => {
      reached = true
      assert.equal(url, 'https://api.openfinance.tech/' + path)
      assert.deepEqual(init?.headers, { 'x-api-key': fake, 'content-type': 'application/json' })
      assert.equal(init?.redirect, 'error')
      if (method === 'POST') {
        const payload = JSON.parse(String(init?.body))
        assert.equal(payload.stream, true)
        assert.equal(payload.tools, undefined)
        return new Response('data: [DONE]', { headers: { 'content-type': 'text/event-stream' } })
      }
      return Response.json({ data: { availableCredits: 9, privateInfo: 'redacted' } })
    })
    return { status, output, reached }
  }
  assert.deepEqual(await relay('GET', 'agent/chat/credits'), {
    status: 200,
    output: '{"data":{"availableCredits":9}}',
    reached: true,
  })
  assert.deepEqual(await relay('POST', 'agent/v1/chat/completions'), {
    status: 200,
    output: 'data: [DONE]',
    reached: true,
  })
  assert.equal((await relay('GET', 'agent/chat/credits', 'https://example.com')).reached, false)
  for (const path of ['agent/trading/orders', 'agent/chat/credits/../orders', 'https://example.com'])
    assert.equal((await relay('POST', path)).reached, false)
})

test('Best ranks positive dollar profit at expiry and favors the smaller debit on ties', () => {
  const base = quotePlan(market, 10, long)!
  const sameProfit = { ...base, key: 'lower-debit', units: 0.75, cost: 2.53 }
  const higherProfit = { ...base, key: 'highest-result', cost: 4.5 }
  assert.equal(bestAtTarget([], 110), undefined)
  assert.equal(bestAtTarget([base, sameProfit], 100), undefined)
  assert.equal(pnl(base, 110), pnl(sameProfit, 110))
  assert.equal(bestAtTarget([base, sameProfit], 110), sameProfit)
  assert.equal(bestAtTarget([sameProfit, base, higherProfit], 110), higherProfit)
  assert.equal(bestAtTarget([higherProfit, base], 104), undefined)
})

test('the $44k call gains $50 per $1k at the fixed size in the provided example', () => {
  const call = quotePlan({ ...market, spot: 44000 }, 250, { ...long, strike: 44000, ask: 4200, step: 0.01 })!
  assert.equal(call.units, 0.05)
  assert.equal(call.cost, 210.66)
  assert.deepEqual(upside(call, 44000), { step: 1000, extra: 50 })
  assert.deepEqual(
    [39000, 44000, 50000, 55000, 60000].map((v) => pnl(call, v)),
    [-210.66, -210.66, 89.34, 339.34, 589.34],
  )
  assert.equal(call.max, Infinity)
})

test('long-call examples use the net entry cost, preserve upside and leave other plans alone', () => {
  const call = quotePlan(market, 12, long)!
  const spread = quotePlan(market, 12, long, short)!
  const put = quotePlan(market, 12, { ...long, side: 'put' })!
  assert.deepEqual(callExample(call), { at: 120.12, profit: 30.18 })
  assert.deepEqual(callExample(call, 5), { at: 130.18, profit: 50.3 })
  assert.equal(pnl(call, 100), -10.06)
  assert.equal(call.max, Infinity)
  assert.equal(callExample(spread), undefined)
  assert.equal(callExample(put), undefined)
  assert.equal(callExample(quotePlan(market, 1, long)!), undefined)
  const stock = quotePlan({ ...market, equity: true }, 500, { ...long, fee: 0, mult: 100 })!
  assert.deepEqual(callExample(stock), { at: 120, profit: 1500 })
  const btc = quotePlan({ ...market, spot: 49000 }, 5000, { ...long, strike: 48000, ask: 6380, step: 0.01 })!
  const ex = callExample(btc)!
  assert.equal(ex.profit, pnl(btc, ex.at))
  assert.ok(ex.profit >= round(btc.cost * 3) && ex.profit < btc.cost * 3 + 0.02)
  assert.ok(pnl(btc, ex.at + 1000) > ex.profit)
})
