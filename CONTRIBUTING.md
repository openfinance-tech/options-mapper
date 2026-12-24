# Contributing

Bug reports, small fixes and clear feature ideas are all welcome.

## Run it locally

You need [Node.js](https://nodejs.org) 20.9 or newer.

```bash
git clone https://github.com/openfinance-tech/options-mapper.git
cd options-mapper
npm install
npm run dev
```

Before opening a pull request, check that these pass. The snapshot saves live prices for the tests to use.

```bash
npm run snapshot
npm test
npm run build
```

## Rules for changes

1. Never add a route that can place an order or move money.
2. Keep the key in the browser tab only. Never store, log or commit it.
3. Don't add routes to `server/openfinance.mjs` or `server/brokers.mjs` without explaining why in the pull request.
4. Keep pull requests small and focused.

## Security issues

Don't open a public issue for a security problem. Follow [SECURITY.md](SECURITY.md).
