const dev = process.env.NODE_ENV !== 'production'
const csp = [
  "default-src 'self'",
  "script-src 'self'" + (dev ? " 'unsafe-eval' 'unsafe-inline'" : ''),
  "connect-src 'self' wss://www.deribit.com/ws/api/v2" + (dev ? ' ws: wss:' : ''),
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: https://openfinance.tech",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  ...(dev ? [] : ["frame-ancestors 'self' https://openfinance.tech https://*.openfinance.tech"]),
].join('; ')

export default {
  reactStrictMode: false,
  poweredByHeader: false,
  // Lets the OpenFinance Build preview reload itself. Only used by `next dev`.
  allowedDevOrigins: ['*.vercel.run', '*.e2b.app'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ]
  },
}
