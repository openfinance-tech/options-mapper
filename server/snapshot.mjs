import { writeFile } from 'node:fs/promises'
import { market, candles, assets } from './market.mjs'
const results = await Promise.all(assets.map(async (symbol) => [symbol, await candles(symbol)]))
const feed = await market()
const data = Object.fromEntries(results)
for (const m of feed.markets) {
  m.bars = data[m.symbol]
  m.daily = await candles(m.symbol, true).catch(() => undefined)
  console.log(m.symbol, m.spot, m.change, m.options.length, m.bars.length)
}
if (feed.markets.length !== assets.length) throw new Error('Partial feed, keeping the previous snapshot')
await writeFile(new URL('../public/snapshot.json', import.meta.url), JSON.stringify(feed))
console.log(new Date(feed.asOf))
