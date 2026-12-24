import { sameOrigin } from './guard.mjs'

// Reports whether Coinbase and Robinhood are linked to the visitor's OpenFinance
// account. It reads nothing else. There is no trading, import or generic tool route.
const base = 'https://api.openfinance.tech/agent/'
const names = ['coinbase', 'robinhood']

export async function brokers(req, res, send = fetch) {
  const fail = (code) => res.writeHead(code).end('{}')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  if (req.url !== '/api/brokers' || req.method !== 'GET') return fail(404)
  if (!sameOrigin(req)) return fail(403)
  const key = req.headers['x-api-key']
  if (typeof key !== 'string' || !/^open_[a-zA-Z0-9_-]{8,500}$/.test(key)) return fail(401)
  try {
    const r = await send(base + 'mcp-servers', {
      headers: { 'x-api-key': key, accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    if (!r.ok) {
      await r.body?.cancel()
      return fail([401, 402, 403, 412, 429].includes(r.status) ? r.status : 502)
    }
    const body = await r.json()
    const list = body?.data?.servers ?? body?.servers
    if (!Array.isArray(list)) return fail(502)
    const result = names.map((name) => {
      const item = list.find((s) => s?.slug === name)
      return { name, connected: typeof item?.connected === 'boolean' ? item.connected : null }
    })
    res.end(JSON.stringify({ brokers: result }))
  } catch {
    if (!res.destroyed) fail(502)
  }
}
