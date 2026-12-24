import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
  type CSSProperties,
} from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChartCandlestick,
  ChartSpline,
  Maximize2,
  Minimize2,
  Target,
  Minus,
  Plus,
  RotateCcw,
  GripVertical,
  SlidersHorizontal,
  Move,
  Search,
} from 'lucide-react'
import {
  aggregate,
  clamp,
  expiries,
  increment,
  pnl,
  round,
  type Market,
  type Idea,
  type Plan,
  type Bar,
} from './trading'
import { amount, date, price, time, tone, signed, number } from './format'
import { Asset, useSize } from './ui'
import { tickers } from './stocks'
const HistoryChart = lazy(() => import('./HistoryChart').then((m) => ({ default: m.HistoryChart })))
import { Lines, loadLines, Projection, Stats, type StatsProps } from './Layers'
import { band, dailyBars, deviation, projected } from './pricing'

type MapProps = StatsProps & {
  list: Plan[]
  choose: (plan?: Plan) => void
  m: Market
  markets: Market[]
  idea: Idea
  plan?: Plan
  tradeCount: number
  asOf: number
  setAsset: (m: Market) => void
  setTarget: (n: number, expiry?: number, region?: [number, number]) => void
}

export function PriceHeader({ m, markets, setAsset }: Pick<MapProps, 'm' | 'markets' | 'setAsset'>) {
  const change =
    m.change ?? (m.bars?.length && m.bars.length > 24 ? (m.spot / m.bars.at(-25)![4] - 1) * 100 : null)
  return (
    <div className="price-header row">
      {m.equity ? (
        <button
          className="stock-asset"
          onClick={() => setAsset(m)}
          aria-label={'Search US stocks and ETFs, ' + m.symbol}
        >
          <Search size={16} />
          {m.symbol}
          {tickers[m.symbol] && <small>{tickers[m.symbol]}</small>}
          <ChevronDown size={14} />
        </button>
      ) : (
        <Asset m={m} markets={markets} change={setAsset} />
      )}
      <div className="quote row">
        <strong>{amount(m.spot)}</strong>

        {change != null && (
          <>
            <span className={'market-change ' + tone(change)}>
              {change >= 0 ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
              <span className="change-sign">{change >= 0 ? '+' : '−'}</span>
              {Math.abs(change).toFixed(2)}%
            </span>
            <span className="period">24h</span>
          </>
        )}
      </div>
    </div>
  )
}

export function MapChart(props: MapProps) {
  const [interval, changeInterval] = useState(props.m.equity ? 24 : 4)
  const [zoom, scale] = useState(1)
  const [advanced, toggle] = useState(false)
  const [offset, pan] = useState(0)
  useEffect(() => {
    pan(0)
    scale(1)
  }, [props.m.symbol])
  const [lines, setLines] = useState(loadLines)
  const [line, setLine] = useState(false)
  const [full, setFull] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const expand = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!full) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false)
      if (e.key === 'Tab') {
        const targets = ref.current!.querySelectorAll<HTMLElement>('button:not([disabled]),[tabindex="0"]')
        const first = targets[0],
          last = targets[targets.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('keydown', escape)
      expand.current?.focus()
    }
  }, [full])
  const history = useMemo(() => {
    const all = interval >= 24 ? dailyBars(props.m) : (props.m.bars ?? [])
    return aggregate(all, interval)
  }, [props.m.bars, props.m.daily, interval])
  const count = Math.max(5, Math.round((interval === 168 ? 22 : interval === 24 ? 45 : 69) / zoom))
  const maxOffset = Math.max(0, history.length - count)
  const position = Math.min(maxOffset, offset)
  const bars = useMemo(
    () => history.slice(Math.max(0, history.length - position - count), history.length - position),
    [history, position, count],
  )
  const dates = useMemo(() => expiries(props.m), [props.m.options])
  return (
    <section
      ref={ref}
      className={'panel market-map' + (full ? ' expanded' : '') + (advanced ? ' advanced' : ' simple')}
      aria-label="Price map"
      role={full ? 'dialog' : undefined}
      aria-modal={full || undefined}
    >
      <div className="map-head row between">
        <PriceHeader {...props} />
        <div className="chart-actions row">
          <div className="intervals row" aria-label="Candle interval">
            {(props.m.equity ? [24, 168] : [1, 4, 24, 168]).map((n) => (
              <button
                key={n}
                aria-pressed={interval === n}
                onClick={() => {
                  changeInterval(n)
                  pan(0)
                  scale(1)
                }}
              >
                {n === 168 ? '1W' : n === 24 ? '1D' : n + 'H'}
              </button>
            ))}
          </div>
          <span className="rule" />
          <button
            className="advanced-switch"
            aria-label="Advanced chart"
            title={advanced ? 'Show simple chart' : 'Show volatility, expiries and chart lines'}
            aria-pressed={advanced}
            onClick={() => {
              if (advanced) props.setIV()
              toggle(!advanced)
            }}
          >
            <SlidersHorizontal size={15} />
            <span>Advanced</span>
          </button>
          <button
            className="icon-btn"
            aria-label={line ? 'Show candlesticks' : 'Show line chart'}
            title={line ? 'Show candlesticks' : 'Show line chart'}
            onClick={() => setLine(!line)}
          >
            {line ? <ChartSpline size={18} /> : <ChartCandlestick size={18} />}
          </button>
          <button
            className="icon-btn"
            aria-label={full ? 'Exit full screen' : 'Expand chart'}
            ref={expand}
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>
      </div>
      {advanced && <Stats {...props} />}
      <PriceMap
        {...props}
        bars={bars}
        line={line}
        interval={interval}
        lines={advanced ? lines : [true]}
        advanced={advanced}
        offset={position}
        maxOffset={maxOffset}
        pan={pan}
        zoom={zoom}
        scale={scale}
      />
      {advanced && (
        <div className="expiry-rail">
          <span>Expiries</span>
          {dates.map((t) => (
            <button
              key={t}
              aria-pressed={t === props.idea.expiry}
              onClick={() => props.setTarget(props.idea.target, t, props.idea.region)}
              title={date(t)}
            >
              {date(t, false)}
            </button>
          ))}
        </div>
      )}
      <div className="legend row between">
        {props.plan ? (
          <div className="key row">
            <span>
              <i className="green-box" />
              Profit zone
            </span>
            <span>
              <i className="red-box" />
              Loss zone
            </span>
            <span>
              <i className="dashes" />
              Break-even
            </span>
          </div>
        ) : (
          <span>Choose a trade to see profit and loss zones</span>
        )}
        {!advanced && (
          <span className="drag-hint">
            <Move size={14} />
            <span>
              Drag the target<span className="long-hint"> to change price and date</span>
            </span>
          </span>
        )}
        <div className="map-tools row">
          <button aria-label="Zoom in" disabled={zoom >= 4} onClick={() => scale(Math.min(4, zoom * 1.4))}>
            <Plus size={14} />
          </button>
          <button
            aria-label="Zoom out"
            disabled={zoom <= 0.3}
            onClick={() => scale(Math.max(0.3, zoom / 1.4))}
          >
            <Minus size={14} />
          </button>
          <button
            aria-label="Reset chart"
            title="Reset zoom and volatility"
            onClick={() => {
              scale(1)
              pan(0)
              props.setIV()
            }}
          >
            <RotateCcw size={12} />
          </button>
          {(advanced || !props.plan) && (
            <button
              onClick={() => props.choose(props.plan ? undefined : props.list[0])}
              disabled={!props.list.length}
            >
              {props.plan ? 'Clear trade' : 'Map trade'}
            </button>
          )}
          {advanced && <Lines lines={lines} set={setLines} />}
        </div>
      </div>
      {props.plan && !full && (
        <div className="compact-result">
          <span>
            At target{' '}
            <b className={tone(pnl(props.plan, props.idea.target))}>
              {signed(pnl(props.plan, props.idea.target))}
            </b>
          </span>
          <span>
            Max loss <b className="loss">{signed(-props.plan.cost)}</b>
          </span>
          <button
            aria-label="See trade options"
            onClick={() => {
              const panel = document.getElementById('trade-builder')
              panel?.focus({ preventScroll: true })
              panel?.scrollIntoView({
                block: 'start',
                behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
              })
            }}
          >
            {number(props.tradeCount)} {props.tradeCount === 1 ? 'trade' : 'trades'} <ChevronDown size={14} />
          </button>
        </div>
      )}
    </section>
  )
}

function priceRange(bars: Bar[], spot: number, target: number, even: number, height: number) {
  const lo = Math.min(...bars.map((c) => c[3]), spot, target, even)
  const hi = Math.max(...bars.map((c) => c[2]), spot, target, even)
  const spread = Math.max(hi - lo, spot * 0.09)
  // Leave enough room beyond the target for its tag, on either side of spot.
  let floor = Math.max(0, lo - spread * 0.219),
    ceiling = hi + spread * 0.179
  if (height > 120) {
    const fraction = (height < 225 ? 46 : 56) / height
    if (target < spot)
      floor = Math.max(0, Math.min(floor, target - ((ceiling - target) * fraction) / (1 - fraction)))
    else ceiling = Math.max(ceiling, target + ((target - floor) * fraction) / (1 - fraction))
  }
  return [floor, ceiling]
}
function gridPrices(lo: number, hi: number, h: number) {
  const ideal = (hi - lo) / clamp(h / 52, 4, 8)
  const multiple = 10 ** Math.floor(Math.log10(ideal))
  const jump =
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].reduce((prev, v) =>
      Math.abs(v * multiple - ideal) < Math.abs(prev * multiple - ideal) ? v : prev,
    ) * multiple
  const ticks: number[] = []
  for (let n = Math.ceil(lo / jump); n * jump <= hi; n++) ticks.push(round(n * jump, 5))
  return ticks
}
function PriceMap({
  bars,
  line,
  interval,
  m,
  idea,
  plan,
  setTarget,
  asOf,
  iv,
  lines,
  advanced,
  offset,
  maxOffset,
  pan,
  list,
  choose,
  zoom,
  scale,
}: MapProps & {
  bars: Bar[]
  line: boolean
  interval: number
  lines: boolean[]
  advanced: boolean
  offset: number
  maxOffset: number
  pan: React.Dispatch<React.SetStateAction<number>>
  zoom: number
  scale: React.Dispatch<React.SetStateAction<number>>
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const id = useId()
  const { w, h } = useSize(wrap)
  const [hover, setHover] = useState<{ x: number; y: number }>()
  useEffect(() => setHover(undefined), [m.symbol, interval, advanced, w, h, zoom, offset])
  useEffect(() => {
    if (!hover || !window.matchMedia('(pointer:coarse)').matches) return
    const timeout = window.setTimeout(() => setHover(undefined), 3000)
    return () => window.clearTimeout(timeout)
  }, [hover])
  const [drag, setDrag] = useState<number[]>()
  const historyDrag = useRef<{ x: number; offset: number } | null>(null)
  const [box, setBox] = useState<number[]>()
  const anchor = useRef<number[] | null>(null)
  const [strike, setStrike] = useState<{ isBuy: boolean; candidate: Plan }>()
  const isSmall = w < 610
  const tiny = w < 410
  const pad = isSmall ? 4 : 8
  const end = w - (tiny ? 54 : isSmall ? 63 : 78)
  const top = 9,
    bottom = h - 30
  const height = bottom - top
  const dates = useMemo(() => expiries(m), [m.options])
  const today = Math.round(end * (tiny ? 0.465 : advanced ? 0.445 : 0.525))
  const stop = end - (isSmall ? 8 : 14)
  const timeSpan = Math.max(1, idea.expiry - asOf)
  const scaleTime = drag?.[3] ?? timeSpan
  const s = deviation(iv, timeSpan)
  const extent = drag?.[2] ?? stop - (!isSmall && lines[2] && plan ? 90 : tiny ? 14 : 26)
  const slot = (stop - today) / Math.max(1, dates.length)
  const indexAt = (x: number) => {
    if (!advanced) return clamp(Math.round((x - today) / slot) - 1, 0, dates.length - 1)
    const when = asOf + Math.pow(Math.max(0, (x - today) / (extent - today)), 2) * scaleTime
    return dates.reduce((best, t, i) => (Math.abs(when - t) < Math.abs(when - dates[best]) ? i : best), 0)
  }
  const targetX = advanced
    ? clamp(today + (extent - today) * Math.sqrt(timeSpan / scaleTime), today + 15, stop)
    : today + Math.max(1, dates.indexOf(idea.expiry) + 1) * slot
  const timeAt = (x: number) =>
    advanced
      ? Math.min(idea.expiry, asOf + Math.pow(clamp((x - today) / (targetX - today), 0, 1), 2) * timeSpan)
      : dates[indexAt(x)]
  const dateX = (i: number) =>
    advanced
      ? today + (targetX - today) * Math.sqrt(clamp((dates[i] - asOf) / timeSpan, 0, 1))
      : today + (i + 1) * slot
  const dx = (today - pad) / Math.max(1, bars.length)
  const xBar = (i: number) => pad + (i + 0.5) * dx
  // Let the page scroll on phones and short windows. On desktop, the cursor
  // must be over price history for wheel zoom or trackpad panning.
  useEffect(() => {
    const node = wrap.current!
    let remainder = 0
    function wheel(event: WheelEvent) {
      const pinch = event.ctrlKey || event.metaKey
      if (!(event.target instanceof Element) || !event.target.closest('.past-hit')) return
      if (!pinch && Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        if (!maxOffset) return
        event.preventDefault()
        remainder -= event.deltaX / dx
        const bars = Math.trunc(remainder)
        remainder -= bars
        if (bars) pan((n) => clamp(n + bars, 0, maxOffset))
        return
      }
      if (!pinch && !node.closest('.expanded') && document.documentElement.scrollHeight > innerHeight + 1)
        return
      event.preventDefault()
      const step = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      scale((z) => clamp(z * Math.exp(-clamp(step * (pinch ? 0.012 : 0.0025), -0.35, 0.35)), 0.3, 4))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [scale, pan, maxOffset, dx])
  const [lower, upper] = band(m.spot, Math.min(s, 0.8))
  const ext = [
    m.spot,
    ...(idea.region ?? []),
    ...(lines[1] ? [lower, upper] : []),
    ...(plan && lines[2] ? [plan.long.strike, plan.short?.strike ?? plan.long.strike] : []),
  ]
  const bounds = priceRange(bars, m.spot, idea.target, plan?.even ?? m.spot, height)
  const margin = m.spot * 0.025
  const lo = drag?.[0] ?? Math.max(0, Math.min(bounds[0], Math.min(...ext) - margin))
  const hi = drag?.[1] ?? Math.max(bounds[1], Math.max(...ext) + margin)
  const y = (price: number) => top + (height * (hi - price)) / (hi - lo)
  const yNow = y(m.spot),
    yTarget = y(idea.target)
  const yEven = clamp(y(plan?.even ?? m.spot), top, bottom)
  const ticks = gridPrices(lo, hi, height)
  const grad = (key: string) => 'url(#' + id + key + ')'
  const mapStep = increment(m.spot) / 2
  const toPrice = (p: number) =>
    round(clamp(Math.round((hi - ((p - top) * (hi - lo)) / height) / mapStep) * mapStep, 0.01, m.spot * 4))
  const local = (e: ReactPointer) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  function adjust(p: { x: number; y: number }) {
    setTarget(toPrice(clamp(p.y, top, bottom)), dates[indexAt(p.x)])
  }
  const overHistory = hover && hover.x < today
  const nearestBar =
    hover && overHistory && bars.length ? clamp(Math.floor((hover.x - pad) / dx), 0, bars.length - 1) : null
  const current = nearestBar != null ? bars[nearestBar] : undefined
  const candleInfo = hover && current && !line && !tiny && height > 178
  const hoverPrice = hover ? clamp(hi - ((hover.y - top) / height) * (hi - lo), 0, 4 * m.spot) : m.spot
  const dateIndices: number[] = []
  for (let i = 0; i < dates.length; i++) {
    const x = dateX(i)
    if (advanced && dates[i] > idea.expiry) continue
    if (
      x - today < (tiny ? 45 : 60) ||
      Math.abs(x - targetX) < (isSmall ? 61 : 76) ||
      x - (dateIndices.length ? dateX(dateIndices.at(-1)!) : today) < (isSmall ? 58 : 80)
    )
      continue
    dateIndices.push(i)
  }
  const historyLabels: number[] = []
  const labelCount = clamp(Math.floor((today - 22) / (isSmall ? 64 : 80)), 1, 6)
  for (let i = 0; i < labelCount && bars.length; i++) {
    const idx = Math.round(((0.36 + i) * bars.length) / labelCount)
    if (today - xBar(idx) > 50) historyLabels.push(idx)
  }
  const moveByKey = (e: React.KeyboardEvent) => {
    const index = dates.indexOf(idea.expiry)
    const by = mapStep * (e.shiftKey ? 10 : 1)
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        setTarget(idea.target, dates[clamp(index + (e.key === 'ArrowRight' ? 1 : -1), 0, dates.length - 1)])
      else setTarget(round(clamp(idea.target + (e.key === 'ArrowUp' ? by : -by), 0.01, m.spot * 4)))
    }
  }
  const evenText = plan ? amount(plan.even, m.spot >= 1000 ? 0 : 2) : ''
  const hit = hover && !drag && !overHistory && Math.hypot(hover.x - targetX, hover.y - yTarget) > 22
  const atExpiry = plan && hit ? pnl(plan, round(hoverPrice)) : 0
  const atHover =
    plan && hit && advanced ? projected(plan, round(hoverPrice), idea.expiry - timeAt(hover.x), iv) : 0
  const labelRoom = 40
  const labelAbove = yTarget >= top + labelRoom - 6 && (yTarget <= yEven || bottom - yTarget < labelRoom - 2)
  const halfTag = (tiny ? 18 : isSmall ? 22 : 44) + price(idea.target).length * (tiny ? 3.25 : 3.65)
  const tagCenter = plan && lines[2] && !isSmall ? targetX - 58 : Math.min(targetX, end - halfTag)
  const labelY = yTarget + (labelAbove ? -35 : 35)
  const tagNearBreakEven = Math.abs(yEven - labelY) < 35 || Math.abs(yEven - yTarget) < 28
  const evenWidth = tiny ? 82 : 146
  const evenOnLeft = tagNearBreakEven && targetX - today > evenWidth + 26
  const showEven =
    lines[0] &&
    (!tagNearBreakEven ||
      (evenOnLeft && targetX - today > evenWidth + halfTag + 65) ||
      (!advanced && end - targetX > evenWidth + halfTag + 15))
  const sameDay = new Date(asOf).toDateString() === new Date().toDateString()
  return (
    <div className="plot" ref={wrap}>
      {w > 100 && h > 90 && (
        <>
          {bars.length > 0 && (
            <Suspense fallback={null}>
              <HistoryChart
                bars={bars}
                left={pad}
                top={top}
                width={today - pad}
                height={height}
                low={lo}
                high={hi}
                line={line}
              />
            </Suspense>
          )}
          <svg
            width={w}
            height={h}
            role="img"
            aria-label={
              m.symbol + ' price history and target of ' + price(idea.target) + ' on ' + date(idea.expiry)
            }
          >
            <defs>
              <linearGradient
                id={id + 'green'}
                x1="0"
                x2="0"
                y1={idea.side === 'call' ? 0 : 1}
                y2={idea.side === 'call' ? 1 : 0}
              >
                <stop stopColor="#50d7a3" stopOpacity=".265" />
                <stop offset="1" stopColor="#72dbb1" stopOpacity=".06" />
              </linearGradient>
              <linearGradient
                id={id + 'red'}
                x1="0"
                x2="0"
                y1={idea.side === 'call' ? 1 : 0}
                y2={idea.side === 'call' ? 0 : 1}
              >
                <stop stopColor="#fb938a" stopOpacity=".245" />
                <stop offset="1" stopColor="#ffb5a4" stopOpacity=".06" />
              </linearGradient>
            </defs>
            {advanced ? (
              <Projection
                p={plan}
                id={id}
                lines={lines}
                spot={m.spot}
                s={s}
                x0={today}
                x1={targetX}
                top={top}
                bottom={bottom}
                y={y}
              />
            ) : (
              plan && (
                <g>
                  <rect
                    x={today}
                    width={end - today}
                    y={idea.side === 'call' ? top : yEven}
                    height={idea.side === 'call' ? yEven - top : bottom - yEven}
                    fill={grad('green')}
                  />
                  <rect
                    x={today}
                    width={end - today}
                    y={idea.side === 'call' ? yEven : top}
                    height={idea.side === 'call' ? bottom - yEven : yEven - top}
                    fill={grad('red')}
                  />
                  <path
                    d={'M' + today + ' ' + yEven + 'H' + end}
                    stroke="#65767e"
                    strokeWidth="1.2"
                    strokeDasharray="5 4"
                  />
                </g>
              )
            )}
            {idea.region && (
              <rect
                x={today}
                width={targetX - today}
                y={y(idea.region[1])}
                height={y(idea.region[0]) - y(idea.region[1])}
                fill="#447cc3"
                opacity=".12"
              />
            )}
            {box && (
              <rect
                x={Math.min(box[0], box[2])}
                y={Math.min(box[1], box[3])}
                width={Math.abs(box[0] - box[2])}
                height={Math.abs(box[1] - box[3])}
                stroke="#4a75a9"
                fill="#719cdd30"
              />
            )}
            <g stroke="#84919d" strokeOpacity=".17" strokeWidth=".9">
              {ticks.map((p) => (
                <path d={'M' + pad + ' ' + y(p) + 'H' + end} key={p} />
              ))}
              {[...historyLabels.map(xBar), ...dateIndices.map(dateX)].map((x) => (
                <path d={'M' + x + ' ' + top + 'V' + bottom} key={x} />
              ))}
              <path d={'M' + pad + ' ' + bottom + 'H' + end} />
            </g>
            <g className="axis-labels">
              {ticks
                .filter((p) => Math.abs(y(p) - yNow) > 17)
                .map((p) => (
                  <text key={p} x={end + (isSmall ? 8 : 13)} y={y(p)} dy=".35em">
                    {price(p)}
                  </text>
                ))}
              {historyLabels.map((i) => (
                <text key={i} x={Math.max(21, xBar(i))} y={bottom + 23} textAnchor="middle">
                  {interval === 1 ? time(bars[i][0]) : date(bars[i][0], false)}
                </text>
              ))}
              {dateIndices.map((i) => (
                <text key={i} x={dateX(i)} y={bottom + 23} textAnchor="middle">
                  {date(dates[i], false)}
                </text>
              ))}
              {dates
                .filter((t) => !advanced || t <= idea.expiry)
                .map((t, i) => (
                  <path key={t} d={'M' + dateX(i) + ' ' + bottom + 'v4'} stroke="#b8c3c6" />
                ))}
            </g>
            <path d={'M' + today + ' ' + top + 'V' + bottom} stroke="#919b9f" strokeDasharray="4 4" />
            <path
              d={'M' + pad + ' ' + yNow + 'H' + (end + 6)}
              stroke="#545d63"
              strokeWidth="1"
              strokeDasharray="2 4"
              opacity=".72"
            />
            {lines[2] &&
              plan &&
              [plan.long, plan.short].map(
                (q, i) =>
                  q && (
                    <path
                      key={q.id}
                      d={'M' + today + ' ' + y(q.strike) + 'H' + (targetX + 8)}
                      stroke={i ? '#db645e' : '#279779'}
                      strokeWidth="1"
                      opacity=".65"
                      strokeDasharray="3 4"
                    />
                  ),
              )}
            <path
              d={'M' + targetX + ' ' + yTarget + 'V' + bottom}
              stroke="#545d63"
              opacity=".62"
              strokeDasharray="4 4"
            />
            <path
              d={'M' + today + ' ' + yNow + 'L' + targetX + ' ' + yTarget}
              stroke="#27313a"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeDasharray="5.5 6"
            />
            <circle cx={today} cy={yNow} r="5" stroke="#fff" strokeWidth="2" fill="#252b31" />
            {current && nearestBar != null && (
              <g>
                <path
                  d={
                    'M' +
                    xBar(nearestBar) +
                    ' ' +
                    top +
                    'V' +
                    bottom +
                    ' M' +
                    pad +
                    ' ' +
                    y(current[4]) +
                    'H' +
                    today
                  }
                  stroke="#68757f"
                  strokeDasharray="3 3"
                />
                <circle
                  r="4"
                  cx={xBar(nearestBar)}
                  cy={y(current[4])}
                  fill="#2b343a"
                  stroke="#fff"
                  strokeWidth="1.5"
                />
              </g>
            )}
            {hit && (
              <g stroke="#677580" strokeDasharray="3 4" opacity=".76">
                <path
                  d={'M' + today + ' ' + hover.y + 'H' + end + ' M' + hover.x + ' ' + top + 'V' + bottom}
                />
              </g>
            )}
          </svg>
          {!bars.length && <span className="history-status">History unavailable</span>}
          <span className="price-tag" style={{ left: end + 4, top: yNow }}>
            {amount(m.spot, m.spot > 1000 ? 0 : 2)}
          </span>
          {Math.abs(targetX - today) > (tiny ? 52 : 62) && (
            <span className="now-tag date-tag" style={{ left: today, top: bottom + 19 }}>
              {sameDay ? 'Today' : date(asOf, false)}
            </span>
          )}
          <span className="target-date date-tag" style={{ left: targetX, top: bottom + 19 }}>
            {date(idea.expiry, false)}
          </span>
          {plan && showEven && (
            <span
              className="even-tag"
              style={{
                left: evenOnLeft ? today + 6 : (advanced ? targetX : end) - (isSmall ? 5 : 12),
                top: clamp(yEven, top + 11, bottom - 11),
                transform: 'translate(' + (evenOnLeft ? '0' : '-100%') + ',-50%)',
              }}
            >
              {tiny ? 'BE' : advanced ? 'Expiry break-even' : 'Break-even'} <b>{evenText}</b>
            </span>
          )}
          <span
            className={'aim-tag' + (labelAbove ? ' above' : ' below')}
            style={
              {
                left: tagCenter,
                top: yTarget,
                '--arrow-x': Math.min(halfTag - 14, targetX - tagCenter) + 'px',
              } as CSSProperties
            }
          >
            <Target size={14} />
            {!isSmall && 'Target '}
            {price(idea.target)}
          </span>
          {hover &&
            current &&
            (candleInfo ? (
              <span
                className="chart-tooltip bar-card"
                style={{
                  left: hover.x > pad + 186 ? hover.x - 101 : hover.x + 101,
                  top: clamp(hover.y - 67, top + 4, bottom - 140),
                }}
              >
                <span>
                  {date(current[0], interval >= 24)}
                  {interval < 24 && <span>{time(current[0])} UTC</span>}
                </span>
                <span>
                  Open <b>{amount(current[1])}</b>
                </span>
                <span>
                  High <b>{amount(current[2])}</b>
                </span>
                <span>
                  Low <b>{amount(current[3])}</b>
                </span>
                <span>
                  Close <b className={tone(current[4] - current[1])}>{amount(current[4])}</b>
                </span>
                <span>
                  Volume <b>{number(current[5], 0, 2)}</b>
                </span>
              </span>
            ) : (
              <span
                className="chart-tooltip"
                style={{ left: clamp(hover.x, 76, w - 84), top: hover.y < top + 72 ? bottom - 58 : top + 6 }}
              >
                {date(current[0], interval >= 24)}
                {interval < 24 && ' · ' + time(current[0]) + ' UTC'}
                <b>{amount(current[4])}</b>
              </span>
            ))}
          {hit && (
            <span
              className="chart-tooltip"
              style={{
                left: clamp(hover.x - 90, 86, w - 94),
                top: hover.y < top + 72 ? bottom - 68 : top + 6,
              }}
            >
              {date(advanced ? timeAt(hover.x) : idea.expiry, false)} · {amount(hoverPrice)}
              {plan &&
                (!advanced ? (
                  <b className={tone(atExpiry)}>At expiry {signed(atExpiry)}</b>
                ) : (
                  <>
                    <b className={tone(atHover)}>Est. P&amp;L {signed(atHover)}</b>
                    <small className={tone(atExpiry)}>At expiry {signed(atExpiry)}</small>
                  </>
                ))}
            </span>
          )}
          <div
            className={'chart-hit' + (drag ? ' dragging' : '')}
            onPointerMove={(e) => {
              const p = local(e)
              if (historyDrag.current && e.currentTarget.hasPointerCapture(e.pointerId)) {
                if (Math.abs(p.x - historyDrag.current.x) < 3) return
                setHover(undefined)
                pan(
                  clamp(
                    historyDrag.current.offset + Math.round((p.x - historyDrag.current.x) / dx),
                    0,
                    maxOffset,
                  ),
                )
                return
              }
              if (e.currentTarget.hasPointerCapture(e.pointerId) && drag) {
                if (anchor.current) {
                  setBox([...anchor.current, clamp(p.x, today, end), clamp(p.y, top, bottom)])
                } else adjust(p)
              } else if (e.pointerType === 'mouse')
                setHover(p.x <= end && p.y <= bottom && p.y >= top ? p : undefined)
            }}
            onPointerLeave={(event) => {
              if (event.pointerType !== 'touch') setHover(undefined)
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              const p = local(e)
              if (
                p.x < today &&
                p.y >= top &&
                p.y <= bottom &&
                !(e.target as HTMLElement).closest('.aim-dot')
              ) {
                historyDrag.current = { x: p.x, offset }
                e.currentTarget.setPointerCapture(e.pointerId)
                setHover(p)
                return
              }
              setHover(undefined)
              if (p.x > end + 12 || p.y > bottom || p.y < top) return
              setDrag([lo, hi, targetX, timeSpan])
              e.currentTarget.setPointerCapture(e.pointerId)
              anchor.current = Math.hypot(p.x - targetX, p.y - yTarget) > 16 ? [p.x, p.y] : null
            }}
            onPointerUp={(e) => {
              if (!anchor.current) return
              const p = local(e)
              if (box && Math.abs(box[1] - box[3]) > 10) {
                const a = toPrice(Math.max(box[1], box[3])),
                  b = toPrice(Math.min(box[1], box[3]))
                setTarget(round((a + b) / 2), dates[indexAt(Math.max(box[0], box[2]))], [a, b])
              } else adjust(p)
              anchor.current = null
              setBox(undefined)
            }}
            onLostPointerCapture={() => {
              historyDrag.current = null
              setDrag(undefined)
              setBox(undefined)
              anchor.current = null
            }}
          >
            <div className="past-hit" style={{ left: pad, top, width: today - pad, height }} />
            <div className="forecast-hit" style={{ left: today, top, width: end - today, height }} />
            <div
              className="aim-dot"
              tabIndex={0}
              role="slider"
              title="Drag the dot for price and date. Drag a box elsewhere to test a range."
              aria-label="Target price and expiry"
              aria-orientation="vertical"
              aria-valuemin={0.01}
              aria-valuemax={m.spot * 4}
              aria-valuenow={idea.target}
              aria-valuetext={price(idea.target) + ' on ' + date(idea.expiry)}
              onKeyDown={moveByKey}
              style={{ left: targetX, top: yTarget }}
            />
          </div>
          {offset > 0 && (
            <button className="latest-price" style={{ left: pad + 5, top: top + 6 }} onClick={() => pan(0)}>
              Back to latest
            </button>
          )}
          {plan &&
            lines[2] &&
            !isSmall &&
            [plan.long, plan.short].map((q, i) => {
              if (!q) return null
              const options = list.filter((p) =>
                i ? p.short && p.long.id === plan.long.id : p.short?.id === plan.short?.id,
              )
              const value = (p: Plan) => (i ? p.short!.strike : p.long.strike)
              const active = strike && strike.isBuy === (i === 0) ? strike.candidate : plan
              const candidates = options.sort((a, b) => value(a) - value(b))
              const idx = candidates.findIndex((p) => p.key === plan.key)
              const other = i ? plan.long : plan.short
              const space =
                other && Math.abs(y(q.strike) - y(other.strike)) < 24
                  ? q.strike > other.strike
                    ? -13
                    : 13
                  : 0
              return (
                <button
                  key={i}
                  className={'strike-tag ' + (i ? 'sell' : 'buy')}
                  title="Drag or use arrow keys to change the strike"
                  aria-label={(i ? 'Sell' : 'Buy') + ' strike ' + price(q.strike)}
                  style={{ left: targetX + 10, top: clamp(y(value(active)) + space, top + 10, bottom - 10) }}
                  onKeyDown={(e) => {
                    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
                      e.preventDefault()
                      choose(
                        candidates[clamp(idx + (e.key === 'ArrowUp' ? 1 : -1), 0, candidates.length - 1)],
                      )
                    }
                  }}
                  onPointerDown={(e) => {
                    setHover(undefined)
                    e.currentTarget.setPointerCapture(e.pointerId)
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !options.length) return
                    const ay = e.clientY - wrap.current!.getBoundingClientRect().top
                    const candidate = options.reduce((a, b) =>
                      Math.abs(y(value(a)) - ay) < Math.abs(y(value(b)) - ay) ? a : b,
                    )
                    setStrike({ isBuy: i === 0, candidate })
                  }}
                  onPointerUp={() => {
                    if (strike) choose(strike.candidate)
                    setStrike(undefined)
                  }}
                  onPointerCancel={() => setStrike(undefined)}
                >
                  <GripVertical size={11} />
                  {i ? 'Sell' : 'Buy'} {price(value(active))}
                </button>
              )
            })}
        </>
      )}
    </div>
  )
}
