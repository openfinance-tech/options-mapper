import { useEffect, useRef, useState, useLayoutEffect, type ReactNode, type RefObject } from 'react'
import { CalendarDays, Check, ChevronDown, CircleHelp, Info as InfoIcon, Minus, Plus, X } from 'lucide-react'
import { clamp, expiries, names, round, type Market } from './trading'
import { amount, date, number, pct, timeLeft, tone } from './format'

export function useSize(ref: RefObject<HTMLElement | null>, layout?: boolean) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    if (!ref.current) return
    setSize({ w: ref.current.clientWidth, h: ref.current.clientHeight })
    const observer = new ResizeObserver(([entry]) =>
      setSize({ w: Math.round(entry.contentRect.width), h: Math.round(entry.contentRect.height) }),
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref, layout])
  return size
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="modal-head row between">
          <h2>{title}</h2>
          <button aria-label="Close dialog" className="icon-btn" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Info({
  label,
  children,
  explain,
}: {
  label: string
  children: ReactNode
  explain?: () => void
}) {
  const [show, set] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const [x, shift] = useState(0)
  useLayoutEffect(() => {
    if (!show) return
    const r = ref.current!.getBoundingClientRect()
    shift(clamp(r.left + r.width / 2, 138, window.innerWidth - 138) - r.left - r.width / 2)
  }, [show])
  return (
    <span className="info" ref={ref} onMouseEnter={() => set(true)} onMouseLeave={() => set(false)}>
      <button
        type="button"
        className="info-btn"
        aria-label={label}
        aria-expanded={explain ? undefined : show}
        title={explain ? 'Explain in OpenFi Agent' : undefined}
        onFocus={() => set(true)}
        onBlur={() => set(false)}
        onClick={() => {
          if (explain) {
            set(false)
            explain()
          } else set(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') set(false)
        }}
      >
        {explain ? <InfoIcon size={15} /> : <CircleHelp size={14} />}
      </button>
      {show && (
        <span role="tooltip" style={{ marginLeft: x }}>
          {children}
        </span>
      )}
    </span>
  )
}
export function Picker({
  label,
  face,
  children,
  cls = '',
}: {
  label: string
  face: ReactNode
  children: ReactNode
  cls?: string
}) {
  const [open, set] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) set(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  return (
    <div
      className={'picker ' + cls}
      ref={wrap}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          set(false)
          btn.current?.focus()
          e.stopPropagation()
        }
      }}
    >
      <button
        className="picker-face"
        ref={btn}
        aria-expanded={open}
        aria-label={label}
        onClick={() => set(!open)}
      >
        {face}
        <ChevronDown size={16} />
      </button>
      {open && (
        <div
          className="popover"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) set(false)
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
export function Coin({ symbol }: { symbol: string }) {
  if (symbol === 'BTC') return <img className="coin" src="/bitcoin.svg" alt="" />
  return (
    <svg className="coin" viewBox="0 0 36 36" aria-hidden="true">
      <circle
        cx={18}
        cy={18}
        r={18}
        fill={symbol === 'ETH' ? '#667cde' : symbol === 'SOL' ? '#111215' : '#062c2d'}
      />
      {symbol === 'ETH' ? (
        <g fill="white">
          <path d="M18 4 10 18l8 4.5L26 18z" />
          <path d="M18 4v18.5l8-4.5z" fill="#c9d5ff" />
          <path d="m10 19.6 8 11.8 8-11.8-8 4.6z" />
        </g>
      ) : symbol === 'SOL' ? (
        <g>
          <path fill="#53edbd" d="M11 9h18l-4 4H7Z" />
          <path fill="#58b3fc" d="M7 16h18l4 4H11Z" />
          <path fill="#be5cfc" d="M11 23h18l-4 4H7Z" />
        </g>
      ) : (
        <path d="M5 19c0-9 6-12 9-4s5 1 7-3 9-5 9 4-6 12-9 5-5-2-7 3-9 5-9-5" fill="#9ff6dd" />
      )}
    </svg>
  )
}
export function Asset({ markets, m, change }: { markets: Market[]; m: Market; change: (m: Market) => void }) {
  return (
    <Picker
      cls="asset"
      label={'Select asset, ' + names[m.symbol]}
      face={
        <>
          <Coin symbol={m.symbol} />
          <span>{names[m.symbol]}</span>
          <small>{m.symbol}</small>
        </>
      }
    >
      {markets.map((x) => (
        <button key={x.symbol} aria-pressed={x === m} onClick={() => change(x)}>
          <Coin symbol={x.symbol} />
          <span>
            {names[x.symbol]}
            <small>{x.symbol}</small>
          </span>
          <span className="right">
            {amount(x.spot)}
            {x.change != null && <small className={tone(x.change)}>{pct(x.change, 2)}</small>}
          </span>
        </button>
      ))}
    </Picker>
  )
}
export function Dates({
  m,
  expiry,
  asOf,
  onPick,
}: {
  m: Market
  expiry: number
  asOf: number
  onPick: (n: number) => void
}) {
  return (
    <Picker
      cls="dates"
      label={'Select expiry, ' + date(expiry)}
      face={
        <>
          <CalendarDays size={17} />
          {date(expiry)}
          <span className="days">{timeLeft(expiry, asOf)}</span>
        </>
      }
    >
      {expiries(m).map((x) => (
        <button aria-pressed={x === expiry} key={x} onClick={() => onPick(x)}>
          {date(x)}
          <span className="right">{timeLeft(x, asOf)}</span>
          {expiry === x && <Check size={15} />}
        </button>
      ))}
    </Picker>
  )
}
export function MoneyField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  onInvalid,
}: {
  onInvalid: (invalid: boolean) => void
  label: string
  value: number
  onChange: (n: number) => void
  min: number
  max: number
  step?: number
}) {
  const [draft, set] = useState<string | null>(null)
  const valid = (text: string) => /^\d*(\.\d{0,2})?$/.test(text) && Number(text) >= min && Number(text) <= max
  const bad = draft != null && !valid(draft)
  const original = useRef(value)
  const finish = () => {
    set(null)
    onInvalid(false)
  }
  const adjust = (n: number) => {
    finish()
    onChange(round(clamp(value + n, min, max)))
  }
  useEffect(() => {
    if (bad && value !== original.current) finish()
    original.current = value
  }, [value])
  return (
    <div>
      <div className={'number-input' + (bad ? ' invalid' : '')}>
        <span>$</span>
        <input
          aria-label={label}
          aria-invalid={bad}
          autoComplete="off"
          inputMode="decimal"
          value={draft ?? number(value, 0, 2)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const text = e.target.value.replace(/[$,\s]/g, '')
            set(text)
            onInvalid(!valid(text))
            if (valid(text)) onChange(Number(text))
          }}
          onBlur={() => {
            if (!bad) finish()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') finish()
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
            if (step && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
              e.preventDefault()
              const delta = e.key === 'ArrowUp' ? step : -step
              adjust(delta)
              set(null)
            }
          }}
        />
        {step ? (
          <>
            <button
              type="button"
              aria-label={label === 'Target price' ? 'Decrease target' : 'Decrease ' + label.toLowerCase()}
              onClick={() => adjust(-step)}
              disabled={value <= min}
            >
              <Minus size={16} />
            </button>
            <button
              aria-label={label === 'Target price' ? 'Increase target' : 'Increase ' + label.toLowerCase()}
              type="button"
              onClick={() => adjust(step)}
              disabled={value >= max}
            >
              <Plus size={16} />
            </button>
          </>
        ) : (
          <span className="currency">USD</span>
        )}
      </div>
      {bad && (
        <div className="input-message" role="status">
          Enter {amount(min)} to {amount(max)} with up to two decimal places.
        </div>
      )}
    </div>
  )
}
