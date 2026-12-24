import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Info as InfoIcon, Maximize2, Minimize2, SlidersHorizontal } from 'lucide-react'
import { bestAtTarget, callExample, clamp, pnl, roi, type CallMultiple, type Idea, type Market, type Plan } from './trading'
import { amount, number, pct, price, signed, tone } from './format'
import { deviation, odds } from './pricing'
import { Picker, useSize } from './ui'
import type { Explain } from './chat'

export function strikeLabel(v: number) {
  return v > 10000 && v % 1000 === 0 ? '$' + number(v / 1000) + 'k' : price(v)
}
export const strikes = (p: Plan) => strikeLabel(p.long.strike) + (p.short ? ' / ' + strikeLabel(p.short.strike) : '')

type Sort = 'near' | 'target' | 'odds' | 'ratio' | 'loss' | 'even' | 'profit' | 'return'
const sorts: [Sort, string][] = [
  ['near', 'Near price'],
  ['target', 'Best at target'],
  ['odds', 'Top profit odds'],
  ['ratio', 'Top reward/risk'],
  ['loss', 'Lowest loss'],
  ['even', 'Lowest break-even'],
  ['profit', 'Highest profit'],
  ['return', 'Top return'],
]

export function TradeOptions({
  m, idea, list, plan, asOf, iv, expanded, expand, choose, setMultiple, explain,
}: {
  m: Market
  idea: Idea
  list: Plan[]
  plan?: Plan
  asOf: number
  iv: number
  expanded: boolean
  expand: (v: boolean) => void
  choose: (p: Plan) => void
  setMultiple: (v: CallMultiple) => void
  explain: Explain
}) {
  const [sort, setSort] = useState<Sort>('near')
  const [type, setType] = useState('all')
  const [buy, setBuy] = useState('')
  const [sell, setSell] = useState('')
  const [winning, setWinning] = useState(false)
  useEffect(() => {
    setType('all')
    setBuy('')
    setSell('')
  }, [m.symbol, idea.side, idea.expiry])
  const multiple = idea.callMultiple ?? 3
  const s = deviation(iv, idea.expiry - asOf)
  const profit = (p: Plan) => (Number.isFinite(p.max) ? p.max : (callExample(p, multiple)?.profit ?? 0))
  const chance = (p: Plan) => odds(m.spot, p.even, idea.side, s)
  const filtered = useMemo(
    () =>
      list.filter(
        (p) =>
          (type === 'all' || (type === 'spread') === !!p.short) &&
          (!buy || p.long.strike === Number(buy)) &&
          (!sell || p.short?.strike === Number(sell)) &&
          (!winning || pnl(p, idea.target) > 0),
      ),
    [list, type, buy, sell, winning, idea.target],
  )
  const best = useMemo(() => bestAtTarget(filtered, idea.target), [filtered, idea.target])
  const rows = useMemo(() => {
    if (sort === 'near') {
      const at = best ? filtered.indexOf(best) : -1
      if (at < 6) return filtered
      const head = filtered.slice(0, 6)
      const alone = (p: Plan) => head.filter((x) => !!x.short === !!p.short).length === 1
      let drop = 5
      while (drop > 0 && alone(head[drop]) && !!head[drop].short !== !!best!.short) drop--
      const removed = head[drop]
      head[drop] = best!
      return [...head, removed, ...filtered.slice(6).filter((p) => p !== best)]
    }
    const key: Record<Exclude<Sort, 'near'>, (p: Plan) => number> = {
      target: (p) => -pnl(p, idea.target),
      odds: (p) => -chance(p),
      ratio: (p) => -profit(p) / p.cost,
      loss: (p) => p.cost,
      even: (p) => p.even,
      profit: (p) => -profit(p),
      return: (p) => -roi(p, idea.target),
    }
    return filtered
      .map((p) => [key[sort](p), p] as const)
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1])
  }, [filtered, best, sort, idea.target, s, multiple, m.spot])

  const longCalls = list.some((p) => !p.short && p.long.side === 'call')
  const scroller = useRef<HTMLDivElement>(null)
  const { h } = useSize(scroller)
  const visible = expanded ? Math.max(1, Math.floor(h / 40)) : 6
  const rowHeight = h ? h / visible : 40
  const [top, setTop] = useState(0)
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
    setTop(0)
  }, [sort, type, buy, sell, winning, m.symbol, idea.side, idea.expiry, idea.budget])
  const first = Math.min(Math.max(0, rows.length - visible), Math.round(top / rowHeight))
  const start = Math.max(0, Math.floor(top / rowHeight) - 2)
  const shown = rows.slice(start, start + visible + 5)
  const selected = plan ? rows.findIndex((p) => p.key === plan.key) : -1
  const offscreen = selected >= 0 && (selected < first || selected >= first + visible)
  const scrollTo = (i: number) => {
    const next = clamp(i, 0, Math.max(0, rows.length - visible)) * rowHeight
    scroller.current!.scrollTop = next
    setTop(next)
  }
  const focusRow = useRef<number | null>(null)
  useEffect(() => {
    if (focusRow.current == null) return
    const el = scroller.current?.querySelector<HTMLElement>('[data-row="' + focusRow.current + '"]')
    if (el) {
      el.focus({ preventScroll: true })
      focusRow.current = null
    }
  })
  function keys(e: KeyboardEvent) {
    const from = Number((e.target as HTMLElement).dataset.row ?? Math.max(0, selected))
    const moves: Record<string, number> = {
      ArrowDown: from + 1,
      ArrowUp: from - 1,
      PageDown: from + visible,
      PageUp: from - visible,
      Home: 0,
      End: rows.length - 1,
    }
    if (!(e.key in moves) || !rows.length) return
    e.preventDefault()
    const i = clamp(moves[e.key], 0, rows.length - 1)
    if (i < first) scrollTo(i)
    else if (i >= first + visible) scrollTo(i - visible + 1)
    focusRow.current = i
    choose(rows[i])
  }
  const unique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b)
  const head = (cls: string, label: string, by: Sort) => (
    <button className={cls} aria-pressed={sort === by} onClick={() => setSort(by)} style={cls === 'col-strategy' ? undefined : { textAlign: 'right' }}>
      {label}
    </button>
  )
  return (
    <div className="panel trade-options">
      <div className="options-heading row between">
        <h3>
          Trade options <span>{number(rows.length)}</span>
        </h3>
        <div className="option-tools row">
          <Picker
            cls="trade-filter"
            label="Filter trades"
            face={
              <>
                <SlidersHorizontal size={13} />
                Filter
              </>
            }
          >
            <label>
              Type{' '}
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="all">All</option>
                <option value="single">{idea.side === 'call' ? 'Long calls' : 'Long puts'}</option>
                {!m.equity && <option value="spread">Spreads</option>}
              </select>
            </label>
            <label>
              Buy strike{' '}
              <select value={buy} onChange={(e) => setBuy(e.target.value)}>
                <option value="">Any</option>
                {unique(list.map((p) => p.long.strike)).map((v) => (
                  <option key={v} value={v}>{price(v)}</option>
                ))}
              </select>
            </label>
            {!m.equity && (
              <label>
                Sell strike{' '}
                <select value={sell} onChange={(e) => setSell(e.target.value)}>
                  <option value="">Any</option>
                  {unique(list.flatMap((p) => (p.short ? [p.short.strike] : []))).map((v) => (
                    <option key={v} value={v}>{price(v)}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <input type="checkbox" checked={winning} onChange={(e) => setWinning(e.target.checked)} /> Profitable at
              target only
            </label>
          </Picker>
          <span className="sort-choice">
            <select aria-label="Sort trades" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              {sorts.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
            ▾
          </span>
          <button className="icon-btn" aria-label={expanded ? 'Collapse trade options' : 'Expand trade options'} onClick={() => expand(!expanded)}>
            {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>
      <div className="trade-grid trade-columns">
        {head('col-strategy', 'Strategy', 'near')}
        {head('col-max', 'Profit', 'profit')}
        {head('col-target', 'At target', 'target')}
        {head('col-loss', 'Max loss', 'loss')}
        {head('col-even', 'Break-even', 'even')}
        {head('col-return', 'Return', 'return')}
        {head('col-odds', 'Profit odds', 'odds')}
      </div>
      <div className="trade-scroll" ref={scroller} onScroll={(e) => setTop(e.currentTarget.scrollTop)} onKeyDown={keys}>
        {!rows.length && <p className="no-trades">No trades match these filters.</p>}
        <div className="trade-spacer" style={{ height: rowHeight * rows.length }}>
          {shown.map((p, n) => {
            const i = start + n
            const example = Number.isFinite(p.max) ? undefined : callExample(p, multiple)
            const result = pnl(p, idea.target)
            return (
              <div className="option-row" key={p.key} style={{ top: i * rowHeight, height: rowHeight }}>
                <button className="trade-grid trade-row" data-row={i} aria-pressed={plan?.key === p.key} onClick={() => choose(p)}>
                  <span className="trade-type">
                    <span>
                      <span className="trade-name">
                        {p.name}
                        {p === best && <span className="best-tag">Best</span>}
                      </span>
                      <span className="legs-inline">
                        <span className="buy">Buy {strikeLabel(p.long.strike)}</span>
                        {p.short && <span className="sell">Sell {strikeLabel(p.short.strike)}</span>}
                      </span>
                    </span>
                  </span>
                  <span className="col-max gain">
                    {example ? (
                      <>
                        {signed(example.profit, 0)}*<small>at {price(example.at)}</small>
                      </>
                    ) : (
                      <>
                        {signed(p.max, 0)}
                        {p.short && longCalls && <small>Max at {strikeLabel(p.short.strike)}</small>}
                      </>
                    )}
                  </span>
                  <span className={'col-target ' + tone(result)}>
                    {signed(result, 0)}
                    <small>{pct(roi(p, idea.target))}</small>
                  </span>
                  <span className="col-loss loss">{amount(-p.cost, 0)}</span>
                  <span className="col-even">{price(p.even)}</span>
                  <span className="col-return">{pct(roi(p, idea.target))}</span>
                  <span className="col-odds">{number(chance(p) * 100, 1)}%</span>
                </button>
                <button
                  className="trade-info"
                  aria-label={'Explain ' + p.name + ' ' + strikes(p)}
                  onClick={() => explain(p === best ? 'best' : 'trade', p)}
                >
                  <InfoIcon size={13} />
                </button>
              </div>
            )
          })}
        </div>
      </div>
      <div className="trade-pager row between">
        <span>
          {rows.length ? number(first + 1) : 0}–{number(Math.min(rows.length, first + visible))} of {number(rows.length)} trades
        </span>
        {idea.side === 'call' && (
          <span className="example-choice">
            * Profit example{' '}
            <select aria-label="Profit example" value={multiple} onChange={(e) => setMultiple(Number(e.target.value) as CallMultiple)}>
              <option value={3}>3× cost</option>
              <option value={5}>5× cost</option>
            </select>
          </span>
        )}
        <span className="option-controls row">
          {offscreen && <button onClick={() => scrollTo(selected)}>Show selected</button>}
          <button aria-label="Previous trades" disabled={first <= 0} onClick={() => scrollTo(first - visible)}>
            <ChevronLeft size={15} />
          </button>
          <button aria-label="Next trades" disabled={first + visible >= rows.length} onClick={() => scrollTo(first + visible)}>
            <ChevronRight size={15} />
          </button>
        </span>
      </div>
    </div>
  )
}
