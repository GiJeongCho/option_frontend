import { useEffect, useRef } from 'react'
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  LineSeries,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { OptionBar } from '../types'
import { movingAverage } from '../optionIndicators'
import { attachCandleTooltip } from '../candleTooltip'

// 전 차트 공통 이동평균 색상 규칙:
// MA5 검정 · MA20 빨강 · MA60 초록 · MA120 주황 · MA240 연한보라 · MA480 파랑
export const MA_CONFIG = {
  5: { color: '#000000', title: 'MA 5' },
  20: { color: '#dc2626', title: 'MA 20' },
  60: { color: '#16a34a', title: 'MA 60' },
  120: { color: '#f97316', title: 'MA 120' },
  240: { color: '#c4b5fd', title: 'MA 240' },
  480: { color: '#2563eb', title: 'MA 480' },
} as const

export type MaPeriod = keyof typeof MA_CONFIG

export const MA_PERIODS: readonly MaPeriod[] = [5, 20, 60, 120, 240, 480]

const KST_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const KST_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function kstTimeLabel(time: Time) {
  if (typeof time === 'number') {
    return KST_TIME_FORMATTER.format(new Date(time * 1000))
  }
  if (typeof time === 'string') return time
  return `${String(time.month).padStart(2, '0')}-${String(time.day).padStart(
    2,
    '0',
  )}`
}

export interface OptionChartMarker {
  id: string
  time: number
  side: 'BUY' | 'SELL'
  text: string
  color?: string
  shape?: 'circle' | 'square' | 'arrowUp' | 'arrowDown'
}

export interface OptionChartPriceLine {
  price: number
  color: string
  title: string
  lineStyle?: LineStyle
}

export interface ChartTimeRange {
  from: Time
  to: Time
}

function numericTime(value: Time) {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? null : parsed / 1000
  }
  return Date.UTC(value.year, value.month - 1, value.day) / 1000
}

function sameTimeRange(
  left: ChartTimeRange | null,
  right: ChartTimeRange | null,
) {
  if (left === null || right === null) return left === right
  const leftFrom = numericTime(left.from)
  const leftTo = numericTime(left.to)
  const rightFrom = numericTime(right.from)
  const rightTo = numericTime(right.to)
  return (
    leftFrom !== null &&
    leftTo !== null &&
    rightFrom !== null &&
    rightTo !== null &&
    Math.abs(leftFrom - rightFrom) < 1 &&
    Math.abs(leftTo - rightTo) < 1
  )
}

interface OptionChartProps {
  bars: OptionBar[]
  maBars?: OptionBar[]
  enabledMas: Set<MaPeriod>
  markers?: OptionChartMarker[]
  priceLines?: OptionChartPriceLine[]
  onMarkerClick?: (markerId: string) => void
  syncRange?: ChartTimeRange | null
  onSyncRangeChange?: (range: ChartTimeRange | null) => void
  syncCrosshairTime?: number | null
  onSyncCrosshairTimeChange?: (time: number | null) => void
  showViewportControls?: boolean
  initialRange?: ChartTimeRange | null
  maLabelsPosition?: 'price-scale' | 'top'
}

const EMPTY_MARKERS: OptionChartMarker[] = []
const EMPTY_PRICE_LINES: OptionChartPriceLine[] = []

interface OptionChartState {
  chart: IChartApi
  candles: ISeriesApi<'Candlestick'>
  volume: ISeriesApi<'Histogram'>
  mas: Map<MaPeriod, ISeriesApi<'Line'>>
  markers: ISeriesMarkersPluginApi<Time>
  priceLines: IPriceLine[]
  barsByTime: Map<number, OptionBar>
  maValuesByTime: Map<MaPeriod, Map<number, number>>
}

export function OptionChart({
  bars,
  maBars,
  enabledMas,
  markers = EMPTY_MARKERS,
  priceLines = EMPTY_PRICE_LINES,
  onMarkerClick,
  syncRange,
  onSyncRangeChange,
  syncCrosshairTime,
  onSyncCrosshairTimeChange,
  showViewportControls = true,
  initialRange,
  maLabelsPosition = 'price-scale',
}: OptionChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const maLegendRef = useRef<HTMLDivElement>(null)
  const maHoverTimeRef = useRef<number | null>(null)
  const updateMaLegendRef = useRef<() => void>(() => undefined)
  const chartRef = useRef<OptionChartState | null>(null)
  const markerCallbackRef = useRef(onMarkerClick)
  const applyRangeRef = useRef<(range: ChartTimeRange | null) => void>(
    () => undefined,
  )
  const applyCrosshairRef = useRef<(time: number | null) => void>(
    () => undefined,
  )
  const fitContentRef = useRef<() => void>(() => undefined)
  const rangeCallbackRef = useRef(onSyncRangeChange)
  const crosshairCallbackRef = useRef(onSyncCrosshairTimeChange)
  const suppressedRangeRef = useRef<ChartTimeRange | null>(null)
  const suppressRangeUntilRef = useRef(0)
  const suppressCrosshairUntilRef = useRef(0)

  useEffect(() => {
    markerCallbackRef.current = onMarkerClick
  }, [onMarkerClick])

  useEffect(() => {
    rangeCallbackRef.current = onSyncRangeChange
  }, [onSyncRangeChange])

  useEffect(() => {
    crosshairCallbackRef.current = onSyncCrosshairTimeChange
  }, [onSyncCrosshairTimeChange])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 540,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#475569',
        fontFamily: '"Pretendard Variable", "Segoe UI", sans-serif',
        fontSize: 13,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.16)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.2)' },
      },
      rightPriceScale: {
        borderColor: '#cbd5e1',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: '#cbd5e1',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 5,
        barSpacing: 7,
        lockVisibleTimeRangeOnResize: true,
        shiftVisibleRangeOnNewBar: false,
        tickMarkFormatter: (time: Time) => kstTimeLabel(time),
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(71, 85, 105, 0.38)',
          labelBackgroundColor: '#334155',
        },
        horzLine: {
          color: 'rgba(71, 85, 105, 0.38)',
          labelBackgroundColor: '#334155',
        },
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: (price: number) => price.toFixed(2),
        timeFormatter: (time: Time) => typeof time === 'number'
          ? KST_DATE_TIME_FORMATTER.format(new Date(time * 1000))
          : kstTimeLabel(time),
      },
    })

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#dc2626',
      downColor: '#2563eb',
      borderUpColor: '#dc2626',
      borderDownColor: '#2563eb',
      wickUpColor: '#dc2626',
      wickDownColor: '#2563eb',
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    })
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    })
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    })
    const maSeries = new Map<MaPeriod, ISeriesApi<'Line'>>()
    for (const period of MA_PERIODS) {
      const config = MA_CONFIG[period]
      const series = chart.addSeries(LineSeries, {
        color: config.color,
        lineWidth: 2,
        title: config.title,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      })
      maSeries.set(period, series)
    }

    const state: OptionChartState = {
      chart,
      candles: candleSeries,
      volume: volumeSeries,
      mas: maSeries,
      markers: createSeriesMarkers(candleSeries, [], { zOrder: 'top' }),
      priceLines: [],
      barsByTime: new Map(),
      maValuesByTime: new Map(),
    }
    chartRef.current = state
    updateMaLegendRef.current = () => {
      const legend = maLegendRef.current
      if (!legend) return
      const time = maHoverTimeRef.current ?? [...state.barsByTime.keys()].at(-1)
      const heading = legend.querySelector<HTMLElement>('[data-ma-time]')
      if (heading) heading.textContent = time == null ? '이동평균 값' : KST_DATE_TIME_FORMATTER.format(new Date(time * 1000))
      for (const period of MA_PERIODS) {
        const cell = legend.querySelector<HTMLElement>(`[data-ma-value="${period}"]`)
        const value = time == null ? undefined : state.maValuesByTime.get(period)?.get(time)
        if (cell) cell.textContent = value == null ? '—' : value.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
      }
    }
    const resetMaLegend = () => {
      maHoverTimeRef.current = null
      updateMaLegendRef.current()
    }
    container.addEventListener('mouseleave', resetMaLegend)
    const detachTooltip = attachCandleTooltip(chart, container, () => state.barsByTime)
    chart.subscribeClick((parameter) => {
      if (
        parameter.hoveredInfo?.objectKind === 'series-marker' &&
        typeof parameter.hoveredInfo.objectId === 'string'
      ) {
        markerCallbackRef.current?.(parameter.hoveredInfo.objectId)
      }
    })

    chart.timeScale().subscribeVisibleTimeRangeChange((range) => {
      const nextRange = range ? { from: range.from, to: range.to } : null
      if (
        performance.now() <= suppressRangeUntilRef.current ||
        sameTimeRange(nextRange, suppressedRangeRef.current)
      ) {
        suppressedRangeRef.current = null
        return
      }
      rangeCallbackRef.current?.(nextRange)
    })
    chart.subscribeCrosshairMove((parameter) => {
      maHoverTimeRef.current = typeof parameter.time === 'number' ? parameter.time : null
      updateMaLegendRef.current()
      if (performance.now() <= suppressCrosshairUntilRef.current) return
      crosshairCallbackRef.current?.(
        typeof parameter.time === 'number' ? parameter.time : null,
      )
    })
    applyRangeRef.current = (range) => {
      if (!range) return
      const current = chart.timeScale().getVisibleRange()
      const currentRange = current
        ? { from: current.from, to: current.to }
        : null
      if (sameTimeRange(currentRange, range)) return
      suppressedRangeRef.current = range
      suppressRangeUntilRef.current = performance.now() + 250
      chart.timeScale().setVisibleRange(range)
    }
    applyCrosshairRef.current = (time) => {
      suppressCrosshairUntilRef.current = performance.now() + 50
      maHoverTimeRef.current = time
      updateMaLegendRef.current()
      const bar = time === null ? undefined : state.barsByTime.get(time)
      if (bar && time !== null) {
        chart.setCrosshairPosition(
          bar.close,
          time as UTCTimestamp,
          candleSeries,
        )
      } else {
        chart.clearCrosshairPosition()
      }
    }
    let disposed = false
    fitContentRef.current = () => {
      if (disposed || container.clientWidth <= 0) return
      suppressedRangeRef.current = null
      suppressRangeUntilRef.current = performance.now() + 250
      chart.timeScale().fitContent()
      candleSeries.priceScale().applyOptions({ autoScale: true })
      requestAnimationFrame(() => {
        if (disposed) return
        const range = chart.timeScale().getVisibleRange()
        rangeCallbackRef.current?.(
          range ? { from: range.from, to: range.to } : null,
        )
      })
    }
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)

    return () => {
      disposed = true
      observer.disconnect()
      detachTooltip()
      container.removeEventListener('mouseleave', resetMaLegend)
      updateMaLegendRef.current = () => undefined
      applyRangeRef.current = () => undefined
      applyCrosshairRef.current = () => undefined
      fitContentRef.current = () => undefined
      chartRef.current = null
      chart.remove()
    }
  }, [])

  // Keep the chart instance and viewport while React updates labels, markers or MAs.
  // Only the explicit viewport button calls fitContent().
  useEffect(() => {
    const state = chartRef.current
    if (!state) return
    const timeScale = state.chart.timeScale()
    const logicalRange = timeScale.getVisibleLogicalRange()
    const timeRange = timeScale.getVisibleRange()
    const previousFirstTime = state.barsByTime.keys().next().value
    const realBars = bars.filter((bar) => !bar.synthetic)
    suppressRangeUntilRef.current = performance.now() + 250
    state.barsByTime = new Map(realBars.map((bar) => [bar.time, bar]))
    state.candles.setData(realBars.map((bar) => ({
      time: bar.time as UTCTimestamp,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    })))
    state.volume.setData(realBars.map((bar) => ({
      time: bar.time as UTCTimestamp,
      value: bar.volume,
      color: bar.close >= bar.open
        ? 'rgba(220, 38, 38, 0.3)'
        : 'rgba(37, 99, 235, 0.3)',
    })))
    for (const [period, series] of state.mas) {
      const values = movingAverage(maBars ?? bars, period)
        .filter((point) => bars.length > 0 && point.time >= bars[0].time && point.time <= bars[bars.length - 1].time)
      state.maValuesByTime.set(period, new Map(values.map((point) => [point.time, point.value])))
      series.setData(values.map((point) => ({ ...point, time: point.time as UTCTimestamp })))
    }
    updateMaLegendRef.current()
    if (realBars.length > 0) {
      // Set the trade window once on mount; never pull the user's viewport back.
      if (previousFirstTime == null && initialRange) applyRangeRef.current(initialRange)
      else if (timeRange) timeScale.setVisibleRange(timeRange)
      else if (logicalRange) timeScale.setVisibleLogicalRange(logicalRange)
    }
  }, [bars, maBars, initialRange])

  useEffect(() => {
    for (const [period, series] of chartRef.current?.mas ?? []) {
      series.applyOptions({
        visible: enabledMas.has(period),
        lastValueVisible: maLabelsPosition !== 'top',
        title: maLabelsPosition === 'top' ? '' : MA_CONFIG[period].title,
      })
    }
    updateMaLegendRef.current()
  }, [enabledMas, maLabelsPosition])

  useEffect(() => {
    const state = chartRef.current
    if (!state) return
    state.markers.setMarkers(markers.filter((marker) => state.barsByTime.has(marker.time)).map(
      (marker): SeriesMarker<UTCTimestamp> => ({
        id: marker.id,
        time: marker.time as UTCTimestamp,
        position: marker.side === 'BUY' ? 'belowBar' : 'aboveBar',
        color: marker.color ?? (marker.side === 'BUY' ? '#0f766e' : '#dc2626'),
        shape: marker.shape ?? (marker.side === 'BUY' ? 'arrowUp' : 'arrowDown'),
        text: marker.text,
        size: 1.25,
      }),
    ))
    // Other series can insert missing-minute time points without changing the
    // marker array. Re-index only after ALL candle/volume/MA setData calls above.
  }, [markers, bars, maBars])

  useEffect(() => {
    const state = chartRef.current
    if (!state) return
    state.priceLines.forEach((line) => state.candles.removePriceLine(line))
    state.priceLines = priceLines.map((line) => state.candles.createPriceLine({
      price: line.price,
      color: line.color,
      lineWidth: 1,
      lineStyle: line.lineStyle ?? LineStyle.Dashed,
      axisLabelVisible: true,
      title: line.title,
    }))
  }, [priceLines])

  useEffect(() => {
    applyRangeRef.current(syncRange ?? null)
  }, [syncRange])

  useEffect(() => {
    applyCrosshairRef.current(syncCrosshairTime ?? null)
  }, [syncCrosshairTime])

  const realBars = bars.filter((bar) => !bar.synthetic)
  const firstLabel = realBars[0]?.label
  const lastLabel = realBars.at(-1)?.label

  return (
    <>
      {maLabelsPosition === 'top' && enabledMas.size > 0 && (
        <div className="option-chart-ma-values" ref={maLegendRef} aria-label="이동평균 값">
          <span className="option-chart-ma-time" data-ma-time>이동평균 값</span>
          {MA_PERIODS.filter((period) => enabledMas.has(period)).map((period) => (
            <span className="option-chart-ma-value" key={period} style={{ color: MA_CONFIG[period].color }}>
              <i style={{ backgroundColor: MA_CONFIG[period].color }} />
              {MA_CONFIG[period].title} <strong data-ma-value={period}>—</strong>
            </span>
          ))}
        </div>
      )}
      {showViewportControls && (
        <div className="option-chart-viewport">
          <span>
            원자료 실제 분봉 {realBars.length.toLocaleString('ko-KR')}개
            {firstLabel && lastLabel
              ? ` · ${firstLabel}~${lastLabel}`
              : ''}
          </span>
          <button type="button" onClick={() => fitContentRef.current()}>
            전체 분봉 보기
          </button>
        </div>
      )}
      <div className="chart-host option-chart" ref={containerRef} />
    </>
  )
}
