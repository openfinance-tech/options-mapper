// The page and its API share one origin, on localhost or on the owner's own deployment.
// Other sites cannot call the key routes from a visitor's browser.
export function sameOrigin(req) {
  const { host, origin } = req.headers
  if (!host || req.headers['sec-fetch-site'] === 'cross-site') return false
  return !origin || origin === 'https://' + host || origin === 'http://' + host
}
