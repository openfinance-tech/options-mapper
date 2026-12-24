import { useLayoutEffect, useRef } from 'react'
import {
  createChart,
  CandlestickSeries,
  AreaSeries,
  HistogramSeries,
  ColorType,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { Bar } from './trading'

type View = {
  bars: Bar[]
  left: number
  top: number
  width: number
  height: number
  low: number
  high: number
  line: boolean
}

function mount(host: HTMLDivElement) {
  // The mapper owns both axes so that the forecast and history use one price scale.
  const chart = createChart(host, {
    width: host.clientWidth,
    height: host.clientHeight,
    layout: { background: { type: ColorType.Solid, color: 'transparent' }, attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { visible: false } },
    leftPriceScale: { visible: false },
    rightPriceScale: { visible: false, autoScale: false, scaleMargins: { top: 0, bottom: 0 } },
    timeScale: { visible: false, minBarSpacing: 0.1, lockVisibleTimeRangeOnResize: true },
    handleScroll: false,
    handleScale: false,
    crosshair: { vertLine: { visible: false }, horzLine: { visible: false } },
  })
  const basic = { lastValueVisible: false, priceLineVisible: false }
  const volume = chart.addSeries(HistogramSeries, {
    ...basic,
    priceScaleId: 'volume',
    priceFormat: { type: 'volume' },
  })
  volume.priceScale().applyOptions({ scaleMargins: { top: 0.865, bottom: 0 } })
  const candles = chart.addSeries(CandlestickSeries, {
    ...basic,
    borderVisible: false,
    upColor: '#0fb58a',
    downColor: '#ed5d67',
    wickUpColor: '#089e79',
    wickDownColor: '#e95862',
  })
  const area = chart.addSeries(AreaSeries, {
    ...basic,
    lineWidth: 2,
    lineColor: '#23866c',
    topColor: '#77d8b44a',
    bottomColor: '#77d8b405',
    crosshairMarkerVisible: false,
    visible: false,
  })
  return { chart, volume, candles, area }
}

export function HistoryChart({ bars, left, top, width, height, low, high, line }: View) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof mount> | null>(null)
  useLayoutEffect(() => {
    const api = mount(host.current!)
    view.current = api
    return () => {
      api.chart.remove()
      view.current = null
    }
  }, [])
  useLayoutEffect(() => {
    const { chart, volume, candles, area } = view.current!
    const data = bars.map(([ms, open, high, low, close]) => ({
      time: (ms / 1000) as UTCTimestamp,
      open,
      high,
      low,
      close,
    }))
    candles.setData(data)
    area.setData(data.map(({ time, close }) => ({ time, value: close })))
    volume.setData(
      data.map(({ time, open, close }, i) => ({
        time,
        value: bars[i][5],
        color: close >= open ? '#0fb58a38' : '#ed5d6738',
      })),
    )
    chart.timeScale().fitContent()
  }, [bars])
  useLayoutEffect(() => {
    const { chart, candles, area } = view.current!
    candles.applyOptions({ visible: !line })
    area.applyOptions({ visible: line })
    chart.resize(width, height, true)
    chart.timeScale().fitContent()
  }, [line, width, height])
  useLayoutEffect(() => {
    view.current!.candles.priceScale().setVisibleRange({ from: low, to: high })
  }, [low, high, bars, width, height, line])
  return <div className="tv-history" aria-hidden="true" ref={host} style={{ left, top, width, height }} />
}
