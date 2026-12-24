import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, RefreshCw, Share2 } from 'lucide-react'
import {
  STARTING_CASH, cash, choices, defaultTarget, earlyExit, expiries, initial, names, orderTrades, priceTrades,
  type Idea, type Market, type Plan, type Position, type Side,
} from './trading'
import { amount, price, signed, stamp, time, tone } from './format'
import { marketIV } from './pricing'
import { loadIdea, useHistory, useMarket, usePositions } from './data'
import { useStock } from './stocks'
import { useExchangePositions } from './deribitPositions'
import type { Explain } from './chat'
import { Modal, Picker } from './ui'
import { MapChart } from './MapChart'
import { Builder, mascot } from './Builder'
import { Chain, Guide, Portfolio, Review, Share } from './Pages'
import { strikes } from './TradeOptions'
import { BrokerIcons, Brokers, useBrokers } from './Brokers'
import { StockData, StockReview, StockSearch } from './StockUI'
import { Assistant, type Ask } from './Assistant'

const logo = 'https://openfinance.tech/home-v2/brand/vector/openfinance-mark-ink.svg'
type Page = 'map' | 'chain' | 'portfolio'
type Dialog = 'data' | 'guide' | 'share' | 'brokers' | 'search' | 'review' | 'close'

export default function App() {
  const { feed, loading, error, snapshot, refresh } = useMarket()
  const [idea, setIdea] = useState<Idea>()
  const [page, setPage] = useState<Page>('map')
  const [dialog, setDialog] = useState<Dialog>()
  const [draft, setDraft] = useState<Position>()
  const [reviewError, setReviewError] = useState('')
  const [closing, setClosing] = useState<{ trade: Position; value: number; asOf: number }>()
  const [toast, notify] = useState('')
  const [now, tick] = useState(Date.now())
  const [override, setOverride] = useState<{ key: string; iv: number }>()
  const [chat, setChat] = useState(false)
  const [used, setUsed] = useState(false)
  const [dock, setDock] = useState<'left' | 'right'>('right')
  const [ask, setAsk] = useState<Ask>()
  const touched = useRef(false)
  const fromSnapshot = useRef(false)
  const lastCrypto = useRef<Idea | undefined>(undefined)

  const update = useCallback((next: Idea) => {
    touched.current = true
    setIdea(next)
  }, [])
  const stock = useStock(update, notify)
  const positions = usePositions()
  const exchange = useExchangePositions()
  const brokers = useBrokers()

  const equity = !!stock.market
  const coin = feed?.markets.find((x) => x.symbol === idea?.symbol) ?? feed?.markets[0]
  const symbol = coin?.symbol ?? 'BTC'
  const bars = useHistory(symbol, snapshot || equity)
  const daily = useHistory(symbol, snapshot || equity, true)
  const m: Market | undefined = useMemo(
    () => stock.market ?? (coin && { ...coin, bars: bars ?? coin.bars, daily: daily ?? coin.daily }),
    [stock.market, coin, bars, daily],
  )
  const asOf = stock.market ? stock.market.fetched : (feed?.asOf ?? 0)
  const offline = stock.market
    ? stock.stale || now - stock.market.fetched > 300000
    : snapshot || error || now - (feed?.asOf ?? 0) > 90000

  // Read a shared link from the address: stock links load their chain first.
  const readLink = useCallback(() => {
    const params = new URLSearchParams(location.hash.slice(1))
    if (params.get('market') === 'stock') {
      void stock.load(params.get('asset') ?? '', { shared: true })
      return true
    }
    return false
  }, [])
  useEffect(() => {
    if (!feed) return
    if (!idea) {
      fromSnapshot.current = snapshot
      setIdea(loadIdea(feed))
      readLink()
      return
    }
    if (stock.market) {
      if (idea.symbol === stock.market.symbol && !expiries(stock.market).includes(idea.expiry)) {
        setIdea(initial(stock.market, stock.market.fetched, idea))
        notify('That expiry is no longer listed. Showing another one.')
      }
      return
    }
    if (fromSnapshot.current && !snapshot) {
      fromSnapshot.current = false
      if (!touched.current) {
        setIdea(loadIdea(feed))
        return
      }
    }
    const found = feed.markets.find((x) => x.symbol === idea.symbol)
    if (!found || !expiries(found).includes(idea.expiry)) {
      setIdea(initial(found ?? feed.markets[0], feed.asOf, idea))
      notify('That market or expiry is no longer listed. Showing another one.')
    }
  }, [feed, snapshot, stock.market, idea?.symbol, idea?.expiry])
  useEffect(() => {
    if (!feed) return
    const changed = () => {
      touched.current = true
      setPage('map')
      if (readLink()) return
      stock.clear()
      setIdea(loadIdea(feed))
    }
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [feed])
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 2000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => notify(''), 4800)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    document.title = idea ? idea.symbol + ' ' + price(idea.target) + ' · Options Mapper' : 'Options Mapper'
  }, [idea?.symbol, idea?.target])

  const ivKey = idea ? idea.symbol + idea.expiry : ''
  const baseIV = m && idea ? marketIV(m, idea.expiry) : null
  const iv = (override?.key === ivKey ? override.iv : undefined) ?? baseIV ?? 60
  useEffect(() => setOverride(undefined), [ivKey])
  const priced = useMemo(
    () => (m && idea ? priceTrades(m, idea.side, idea.expiry, idea.budget) : undefined),
    [m, idea?.side, idea?.expiry, idea?.budget],
  )
  const ordered = useMemo(
    () => (priced && m && idea ? orderTrades(priced, m.spot, idea.target, idea.side) : undefined),
    [priced, idea?.target],
  )

  if (!feed || !idea || !m || !priced || !ordered)
    return (
      <div className="load">
        <img src={logo} alt="" width={44} height={44} />
        {loading || !error ? (
          <p>Loading options…</p>
        ) : (
          <button className="outline" onClick={refresh}>Prices unavailable. Retry</button>
        )}
      </div>
    )

  const chosen = choices(m, idea, priced, ordered)
  const plan = idea.cleared ? undefined : chosen.plan
  const list = chosen.list
  const available = cash(positions.items)

  const choose = (p?: Plan) => update({ ...idea, chosen: p?.key, cleared: !p })
  const setTarget = (target: number, expiry = idea.expiry, region?: [number, number]) => {
    const side: Side = target >= m.spot ? 'call' : 'put'
    const changed = side !== idea.side || expiry !== idea.expiry
    update({ ...idea, target, expiry, region, side, chosen: changed ? undefined : idea.chosen, cleared: false })
  }
  const setIV = (value?: number) => setOverride(value == null ? undefined : { key: ivKey, iv: value })
  const openChat = () => {
    setUsed(true)
    setChat(true)
  }
  const explain: Explain = (topic, trade) => {
    openChat()
    setAsk((a) => ({ topic, trade, id: (a?.id ?? 0) + 1 }))
  }
  const toStocks = async () => {
    if (equity) return setDialog('search')
    lastCrypto.current = idea
    if (!(await stock.load(stock.last.current))) setDialog('search')
  }
  const toCrypto = () => {
    stock.clear()
    if (equity) update(lastCrypto.current ?? initial(feed.markets[0], feed.asOf, { budget: idea.budget }))
  }
  const setAsset = (next: Market) => {
    if (equity) return setDialog('search')
    update(initial(next, feed.asOf, { budget: idea.budget, side: idea.side }))
  }
  const freeze = (p: Plan): Position => ({
    id: crypto.randomUUID(),
    opened: Date.now(),
    asOf,
    snapshot: offline,
    idea: { ...idea },
    plan: p,
  })
  const review = () => {
    if (!plan) return
    setDraft(freeze(plan))
    setReviewError('')
    setDialog('review')
  }
  const stale = (quoted: number) => snapshot || Date.now() - quoted > 90000
  const place = () => {
    if (!draft) return
    const no = (text: string) => setReviewError(text)
    if (equity) return no('Stocks are confirmed at your broker.')
    if (draft.idea.expiry <= Date.now()) return no('This expiry has passed.')
    if (stale(draft.asOf)) return no('These quotes are over 90 seconds old. Refresh prices.')
    if (draft.plan.cost > cash(positions.items)) return no('Not enough paper cash.')
    if (!positions.update((all) => [...all, { ...draft, opened: Date.now() }]))
      return no('Could not save the trade. Check your cash and browser storage.')
    setDialog(undefined)
    notify('Paper trade placed.')
  }
  const reprice = async () => {
    await refresh()
    // The next render has the new quotes; reopening the review freezes them.
    setDialog(undefined)
    notify('Prices refreshed. Review the trade again.')
  }
  const closeTrade = (p: Position) => {
    const market = feed.markets.find((x) => x.symbol === p.idea.symbol)
    if (p.idea.expiry <= Date.now()) return notify('This trade is awaiting settlement.')
    if (!market || stale(feed.asOf)) {
      void refresh()
      return notify('Quotes are over 90 seconds old. Refreshing; try again.')
    }
    const value = earlyExit(market, p.plan)
    if (value == null) return notify('No exit quote is available right now.')
    setClosing({ trade: p, value, asOf: feed.asOf })
    setDialog('close')
  }
  const confirmClose = () => {
    if (!closing) return
    setDialog(undefined)
    if (closing.trade.idea.expiry <= Date.now()) return notify('This trade is awaiting settlement.')
    if (stale(closing.asOf)) {
      void refresh()
      return notify('Quotes are over 90 seconds old. Refreshing; close again at the new price.')
    }
    const { trade, value } = closing
    const saved = positions.update((all) =>
      all.map((x) => (x.id === trade.id && !x.close ? { ...x, close: { time: Date.now(), amount: value } } : x)),
    )
    notify(saved ? 'Trade closed for ' + amount(value) + ' (' + signed(value - trade.plan.cost) + ').' : 'Could not save.')
  }
  const fresh = !stale(feed.asOf)
  const paper = { items: positions.items, feed, fresh, closeTrade, exchange }
  const status = equity ? (offline ? 'Stale quotes' : 'Delayed') : snapshot ? 'Snapshot' : offline ? 'Stale quotes' : 'Live prices'
  const source = equity ? 'Nasdaq, delayed' : snapshot ? 'Deribit snapshot' : 'Deribit public quotes'
  const lastBar = m.bars?.at(-1) ?? m.daily?.at(-1)
  const connectBrokers = (cls: string) => (
    <button className={cls} onClick={() => setDialog('brokers')}>
      <BrokerIcons />
      <span>Connect brokers</span>
    </button>
  )
  return (
    <>
      <header className="site-head">
        <div className="shell nav-bar">
          <a className="brand" href="https://openfinance.tech/build" target="_blank" rel="noreferrer">
            <img src={logo} alt="" />
            <span>
              Build with <b>OpenFinance AI</b> ↗
            </span>
          </a>
          <nav aria-label="Pages">
            {(
              [
                ['map', 'Map'],
                ['chain', 'Options chain'],
                ['portfolio', 'Portfolio'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} aria-current={page === v ? 'page' : undefined} onClick={() => setPage(v)}>
                {l}
              </button>
            ))}
          </nav>
          <div className="head-right row">
            <button className={'status' + (status === 'Live prices' ? '' : ' saved')} aria-label={'Market data: ' + status} onClick={() => setDialog('data')}>
              <i />
              {status}
            </button>
            {equity ? (
              connectBrokers('broker-button broker-main')
            ) : (
              <Picker cls="wallet" label="Paper account" face={<span>Paper {amount(available, 0)}</span>}>
                <span>
                  Starting balance <b>{amount(STARTING_CASH)}</b>
                </span>
                <span>
                  Available cash <b>{amount(available)}</b>
                </span>
                <button className="outline" onClick={() => setPage('portfolio')}>View portfolio</button>
              </Picker>
            )}
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="headline row">
          <h1>Options Mapper</h1>
          <div className="market-switch">
            <button aria-pressed={!equity} onClick={toCrypto}>Crypto</button>
            <button aria-pressed={equity} onClick={toStocks}>
              {stock.pending && !equity ? 'Loading…' : 'Stocks & ETFs'}
            </button>
          </div>
          <div className="page-tools row">
            {!equity && connectBrokers('outline broker-button')}
            <button
              className="ai-launch"
              aria-label="OpenFi Agent"
              onClick={() => {
                setPage('map')
                openChat()
              }}
            >
              <img src={mascot} alt="" />
            </button>
            <button className="guide-btn" aria-label="How it works" onClick={() => setDialog('guide')}>
              <BookOpen size={16} />
              <span>How it works</span>
            </button>
            <button className="outline" aria-label="Share" onClick={() => setDialog('share')}>
              <Share2 size={15} />
              <span>Share</span>
            </button>
          </div>
        </div>
        {page === 'map' && (
          <div className="workspace" data-chat={chat ? dock : undefined}>
            <MapChart
              key={equity ? 'stock' : 'crypto'}
              m={m} markets={feed.markets} idea={idea} plan={plan} list={list} tradeCount={list.length} asOf={asOf}
              iv={iv} baseIV={baseIV} setIV={setIV} setAsset={setAsset} setTarget={setTarget} choose={choose}
            />
            {used && (
              <Assistant
                context={{ m, idea, plan, list, asOf, offline, iv }}
                open={chat} ask={ask} dock={dock} setDock={setDock} close={() => setChat(false)}
              />
            )}
            <Builder
              m={m} idea={idea} plan={plan} list={list} minimum={chosen.minimum} asOf={asOf} iv={iv}
              available={available} paper={paper} update={update} setTarget={setTarget} choose={choose}
              explain={explain} review={review}
            />
          </div>
        )}
        {page === 'chain' && (
          <Chain
            key={m.symbol}
            m={m} idea={idea} asOf={asOf}
            map={(side, expiry, id) => {
              const wrong = (idea.target >= m.spot ? 'call' : 'put') !== side
              const target = !wrong ? idea.target : equity ? initial(m, asOf, { side }).target : defaultTarget(m.spot, side)
              update({ ...idea, side, expiry, target, chosen: id, region: undefined, cleared: false })
              setPage('map')
            }}
          />
        )}
        {page === 'portfolio' && (
          <Portfolio items={positions.items} feed={feed} fresh={fresh} closeTrade={closeTrade} toMap={() => setPage('map')} />
        )}
        <footer className="row between">
          <span className="row" style={{ gap: 6 }}>
            <i className={offline ? 'offline' : ''} />
            {equity ? 'Nasdaq' : 'Deribit'} · {time(asOf)} UTC
            <button
              className="icon-btn"
              aria-label="Refresh prices"
              onClick={() => (equity ? stock.load(m.symbol, { refresh: true }) : refresh())}
            >
              <RefreshCw size={12} />
            </button>
          </span>
          {page === 'map' && (
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
              TradingView Lightweight Charts™ © 2025 TradingView, Inc.
            </a>
          )}
          <span>
            {equity ? 'US options · Confirm at your broker · Options can expire worthless.' : 'Simulated trades · Options can expire worthless.'}
          </span>
        </footer>
      </main>
      {dialog === 'data' && (
        <Modal title="Market data" close={() => setDialog(undefined)}>
          <dl className="metrics">
            <div><dt>Source</dt><dd>{source}</dd></div>
            <div><dt>{equity ? 'Retrieved' : 'Quote time'}</dt><dd>{stamp(asOf)}</dd></div>
            <div><dt>{names[m.symbol] ?? m.symbol} spot</dt><dd>{amount(m.spot)}</dd></div>
            <div><dt>Last bar</dt><dd>{lastBar ? stamp(lastBar[0]) : 'N/A'}</dd></div>
          </dl>
          {equity ? (
            <StockData m={m} stock={stock} />
          ) : (
            <button className="primary" disabled={loading} onClick={refresh}>
              {loading ? 'Refreshing…' : 'Refresh prices'}
            </button>
          )}
        </Modal>
      )}
      {dialog === 'guide' && <Guide close={() => setDialog(undefined)} />}
      {dialog === 'share' && <Share idea={idea} contract={plan?.key} equity={equity} close={() => setDialog(undefined)} />}
      {dialog === 'brokers' && <Brokers brokers={brokers} close={() => setDialog(undefined)} />}
      {dialog === 'search' && <StockSearch stock={stock} close={() => setDialog(undefined)} />}
      {dialog === 'review' && draft && equity && (
        <StockReview m={m} plan={draft.plan} idea={draft.idea} asOf={draft.asOf} close={() => setDialog(undefined)} />
      )}
      {dialog === 'review' && draft && !equity && (
        <Review position={draft} error={reviewError} place={place} refresh={reprice} close={() => setDialog(undefined)} />
      )}
      {dialog === 'close' && closing && (
        <Modal title="Close paper trade" close={() => setDialog(undefined)}>
          <h3>
            {closing.trade.idea.symbol} {closing.trade.plan.name} {strikes(closing.trade.plan)}
          </h3>
          <dl className="metrics">
            <div><dt>Entry cost</dt><dd>{amount(closing.trade.plan.cost)}</dd></div>
            <div><dt>Proceeds after fees</dt><dd>{amount(closing.value)}</dd></div>
            <div>
              <dt>Profit or loss</dt>
              <dd className={tone(closing.value - closing.trade.plan.cost)}>{signed(closing.value - closing.trade.plan.cost)}</dd>
            </div>
          </dl>
          <p className="fine">Quotes from {stamp(closing.asOf)}.</p>
          <button className="primary" onClick={confirmClose}>Confirm close</button>
        </Modal>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  )
}
