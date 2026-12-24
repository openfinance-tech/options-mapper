# Options Mapper

Drag a price target and see every option trade that fits your budget, with profit, loss and break-even drawn on the chart. BTC, ETH, SOL and HYPE with paper money, plus US stocks and ETFs to plan. You host it, and it works without a key.

<img width="100%" alt="Options Mapper: a BTC chart with a draggable price target, the list of trades that fit and the scenarios" src="docs/images/app.png" />

**[Run it](#run-it) · [Use cases](#use-cases) · [Costs](#what-it-costs) · [Safety](#your-key-and-safety)**

> [!IMPORTANT]
> This app never places a real order and has no route that could. Crypto trades are paper trades. For stocks, you confirm at your own broker.

[![Twitter Follow](https://img.shields.io/twitter/follow/rlclbu?style=social)](https://x.com/rlclbu)
[![Twitter Follow](https://img.shields.io/twitter/follow/openfinancelabs?style=social)](https://x.com/openfinancelabs)

**Guides:** [OpenFinance MCP](https://openfinance.tech/mcp-server) · [Mainframe templates](https://openfinance.tech/mainframe) · [Docs](https://docs.openfinance.tech)

---

## What you get

- **The map:** drag a dot to say "I think it goes to this price by this date". The trades, break-even and profit zones follow it.
- **Every trade that fits:** single options and spreads within your budget, sorted by profit, odds, reward to risk or lowest loss.
- **Scenarios:** what you make or lose if the price hits your target, moves halfway or stays flat, plus a payoff chart and a day-by-day view.
- **Paper account:** $10,000 to practise with on live crypto prices, saved in your browser.
- **OpenFi Agent:** explains the selected trade. Free built-in answers, or AI replies with your own OpenFinance key.

<table>
  <tr>
    <td width="68%"><img width="100%" alt="The stocks view with a SPY chart, price target and matching option trades" src="docs/images/stocks.png" /></td>
    <td width="32%"><img width="100%" alt="OpenFi Agent explaining the cost, break-even and maximum profit of a BTC call spread" src="docs/images/agent.png" /></td>
  </tr>
  <tr>
    <td>US stocks and ETFs, with delayed prices.</td>
    <td>OpenFi Agent explains the trade you picked.</td>
  </tr>
</table>

---

## Use cases

| You want to... | How it helps |
|---|---|
| Turn a price view into a trade | Set the target, date and budget, and compare what fits |
| Learn how options behave | Move the target and watch profit, loss and break-even change |
| Practise before using real money | Open and close paper trades on live crypto prices |
| Plan a stock option | Check the numbers here, then confirm at Coinbase or Robinhood |
| Build your own options tool | A working reference with tested pricing maths and no order route |

---

## Run it

| | Pick this if | Code | Cost |
|---|---|---|---|
| **[Deploy on OpenFinance](#deploy-on-openfinance)** | You want to change it by chatting | None | Build uses AI credits |
| **[Deploy with Vercel](#deploy-with-vercel)** | You want this exact code online | None | Free on Vercel's Hobby plan |
| **[Run on your computer](#run-on-your-computer)** | You want to try it or change the code | Node 20.9+ | Free |

### Deploy on OpenFinance

<a href="https://openfinance.tech/mainframe"><img src="docs/images/deploy-on-openfinance.png" alt="Deploy on OpenFinance" height="32" /></a>

1. Open [openfinance.tech/mainframe](https://openfinance.tech/mainframe) and connect **Vercel** and **GitHub** once.
2. Press **Deploy** on the **Options Mapper** card.
3. Press Enter, then watch it build in a live preview.

> [!TIP]
> Keep chatting to change it: *"Open on ETH instead of BTC"* or *"Start with a $500 budget"*.

### Deploy with Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fopenfinance-tech%2Foptions-mapper&project-name=options-mapper&repository-name=options-mapper)

There are no environment variables to set.

### Run on your computer

```bash
git clone https://github.com/openfinance-tech/options-mapper.git
cd options-mapper
npm install
npm run dev
```

Then open [http://localhost:3201](http://localhost:3201). You need [Node.js](https://nodejs.org) 20.9 or newer. For a production copy, run `npm run build` and then `npm start`.

---

## Your key and safety

The app works without a key. Adding your key from [openfinance.tech](https://openfinance.tech) turns on AI replies and the broker check.

- The key stays in your browser tab and passes through your copy's own server on each request. It is never stored or logged.
- The server forwards it to three OpenFinance routes only. None of them can trade or move money.
- Your key can authorize trades elsewhere, so only enter it in a copy you deployed yourself.
- Give the app its own web address. Don't put it on the same domain as another app that uses your key.

<details>
<summary>The routes the app is allowed to call</summary>

| Method | Route on OpenFinance | Used for |
|---|---|---|
| POST | `agent/v1/chat/completions` | AI replies |
| GET | `agent/chat/credits` | AI credit balance |
| GET | `agent/mcp-servers` | Whether Coinbase and Robinhood are connected |

Everything else gets a 404, and requests with a key from other websites are refused. See [`server/openfinance.mjs`](server/openfinance.mjs), [`server/brokers.mjs`](server/brokers.mjs) and [`server/guard.mjs`](server/guard.mjs).

</details>

---

## What it costs

| Item | Cost |
|---|---|
| Charts, prices, paper trading, built-in agent answers | Free |
| AI replies | Your OpenFinance AI credits ($1 = 10 credits) |
| Deploy on OpenFinance | The build uses AI credits |

---

## Under the hood

<details>
<summary>Prices and estimates</summary>

- **Crypto:** Deribit USDC options for BTC, ETH, SOL and HYPE.
- **Stocks and ETFs:** delayed Nasdaq chains. This feed is unofficial and may stop working or refuse some hosts. Crypto keeps working if it does.
- **Deribit positions (optional):** use a key with trade read access only. The secret is never saved or sent to this app's server.
- **Estimates:** values before expiry, volatility and odds come from a model. They are not forecasts.

</details>

<details>
<summary>How it works</summary>

```mermaid
flowchart LR
  B["Your browser<br/>map · trades · paper account"] --> S["Your copy's server<br/>/api"]
  S -- "no key" --> D["Deribit"]
  S -- "no key" --> N["Nasdaq"]
  S -- "your key, 3 routes" --> O["OpenFinance<br/>AI replies · broker check"]
```

</details>

<details>
<summary>Project structure</summary>

```
pages/              The page and the single /api entry point
server/             Prices, the OpenFinance pass-through, and the cross-site guard
src/                The screens, chart, pricing maths and paper account
tests/              Pricing and broker tests
scripts/build.mjs   Production build
```

</details>

---

## FAQ

**Can it place real trades?** No. Crypto uses paper money. For stocks it opens your broker's site, and you enter and confirm the order there.

**Do I need a key?** No. A key only adds AI replies and the broker check.

**Are the odds reliable?** They are model estimates from current option prices, not predictions.

**Want real trading?** See the [Self-Hosted Perp DEX](https://github.com/openfinance-tech/self-hosted-perp-dex), a separate terminal for Hyperliquid perpetuals.

---

## Disclaimer

- Options can expire worthless, and you can lose everything you pay for them.
- Nothing here is investment advice, and the AI can be wrong.
- Check that trading options is legal where you live.

---

## Contributing

Fork, branch, commit, and open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Charts by [TradingView Lightweight Charts](https://www.tradingview.com/).
