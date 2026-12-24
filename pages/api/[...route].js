import { api } from '../../server/market.mjs'

// One function serves every feed. It streams replies and reads its own request bodies.
export const config = { api: { bodyParser: false, externalResolver: true, responseLimit: false } }
export const maxDuration = 120

export default function handler(req, res) {
  return api(req, res, () => res.writeHead(404).end())
}
