import { sameOrigin } from './guard.mjs'

// This proxy has no stored key, trading methods or caller-supplied destinations.
const chat = 'agent/v1/chat/completions'
const balance = 'agent/chat/credits'
const endpoint = 'https://api.openfinance.tech/'
const limit = 128 * 1024

export async function openFinance(req, res, send = fetch) {
  const fail = (status) => res.writeHead(status).end('{}')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  const path = new URL(req.url, 'http://localhost').searchParams.get('path')
  if (!((req.method === 'POST' && path === chat) || (req.method === 'GET' && path === balance)))
    return fail(404)
  if (!sameOrigin(req)) return fail(403)
  const key = req.headers['x-api-key']
  if (typeof key !== 'string' || !/^open_[A-Za-z0-9_-]{8,500}$/.test(key)) return fail(401)
  const abort = new AbortController()
  res.once('close', () => abort.abort())
  try {
    let body
    if (path === chat) {
      if (!req.headers['content-type']?.startsWith('application/json')) return fail(415)
      let size = 0
      const chunks = []
      for await (const part of req) {
        size += part.length
        if (size > limit) return fail(413)
        chunks.push(part)
      }
      let data
      try {
        data = JSON.parse(Buffer.concat(chunks).toString())
      } catch {
        return fail(400)
      }
      if (
        !Array.isArray(data?.messages) ||
        !data.messages.length ||
        typeof data.model !== 'string' ||
        data.messages.length > 18 ||
        !data.messages.every(
          (m) =>
            m &&
            ['user', 'assistant', 'system'].includes(m.role) &&
            typeof m.content === 'string' &&
            !m.content.includes(key),
        )
      )
        return fail(400)
      body = JSON.stringify({
        model: data.model,
        stream: true,
        temperature: 0.3,
        max_tokens: 4000,
        reasoning: data.reasoning?.effort === 'low' ? { effort: 'low' } : { enabled: false },
        messages: data.messages.map(({ role, content }) => ({ role, content })),
      })
    }
    const upstream = await send(endpoint + path, {
      method: req.method,
      headers: { 'x-api-key': key, 'content-type': 'application/json' },
      body,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(path === chat ? 150000 : 12000)]),
    })
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel()
      return fail(upstream.status >= 400 ? upstream.status : 502)
    }
    if (path === balance) {
      const payload = await upstream.json()
      const availableCredits = payload?.data?.availableCredits ?? payload?.availableCredits
      if (availableCredits == null || !Number.isFinite(Number(availableCredits))) return fail(502)
      res.end(JSON.stringify({ data: { availableCredits: Number(availableCredits) } }))
      return
    }
    res.setHeader(
      'Content-Type',
      upstream.headers.get('content-type')?.includes('application/json')
        ? 'application/json'
        : 'text/event-stream',
    )
    res.flushHeaders()
    for await (const chunk of upstream.body) {
      if (res.destroyed) break
      res.write(chunk)
    }
    res.end()
  } catch {
    if (res.headersSent) res.destroy()
    else if (!res.destroyed) fail(502)
  }
}
