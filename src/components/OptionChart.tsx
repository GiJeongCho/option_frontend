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
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { OptionBar } from '../types'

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
  enabledMas: Set<MaPeriod>
  markers?: OptionChartMarker[]
  priceLines?: OptionChartPriceLine[]
  onMarkerClick?: (markerId: string) => void
  syncRange?: ChartTimeRange | null
  onSyncRangeChange?: (range: ChartTimeRange | null) => void
  syncCrosshairTime?: number | null
  onSyncCrosshairTimeChange?: (time: number | null) => void
  showViewportControls?: boolean
}

function movingAverage(bars: OptionBar[], period: number) {
  let sum = 0
  return bars.flatMap((bar, index) => {
    sum += bar.close
    if (index >= period) sum -= bars[index - period].close
    if (index < period - 1) return []
    return [{ time: bar.time as UTCTimestamp, value: sum / period }]
  })
}

export function OptionChart({
  bars,
  enabledMas,
  markers = [],
  priceLines = [],
  onMarkerClick,
  syncRange,
  onSyncRangeChange,
  syncCrosshairTime,
  onSyncCrosshairTimeChange,
  showViewportControls = false,
}: OptionChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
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
    rangeCallbackRef.current = onSyncRangeChange
  }, [onSyncRangeChange])

  useEffect(() => {
    crosshairCallbackRef.current = onSyncCrosshairTimeChange
  }, [onSyncCrosshairTimeChange])

  useEffect(() => {
    const container = containerRef.current
    if (!container || bars.length === 0) return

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
        timeFormatter: (time: Time) => kstTimeLabel(time),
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
    candleSeries.setData(
      bars.filter((bar) => !bar.synthetic).map((bar) => ({
        time: bar.time as UTCTimestamp,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })),
    )
    const barsByTime = new Map(
      bars
        .filter((bar) => !bar.synthetic)
        .map((bar) => [bar.time, bar] as const),
    )
    for (const line of priceLines) {
      candleSeries.createPriceLine({
        price: line.price,
        color: line.color,
        lineWidth: 1,
        lineStyle: line.lineStyle ?? LineStyle.Dashed,
        axisLabelVisible: true,
        title: line.title,
      })
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    })
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    })
    volumeSeries.setData(
      bars.filter((bar) => !bar.synthetic).map((bar) => ({
        time: bar.time as UTCTimestamp,
        value: bar.volume,
        color:
          bar.close >= bar.open
            ? 'rgba(220, 38, 38, 0.3)'
            : 'rgba(37, 99, 235, 0.3)',
      })),
    )

    for (const period of MA_PERIODS) {
      if (!enabledMas.has(period)) continue
      const config = MA_CONFIG[period]
      const series = chart.addSeries(LineSeries, {
        color: config.color,
        lineWidth: 2,
        title: config.title,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false,
      })
      series.setData(movingAverage(bars, period))
    }

    if (markers.length > 0) {
      createSeriesMarkers(
        candleSeries,
        markers.map(
          (marker): SeriesMarker<UTCTimestamp> => ({
            id: marker.id,
            time: marker.time as UTCTimestamp,
            position: marker.side === 'BUY' ? 'belowBar' : 'aboveBar',
            color: marker.side === 'BUY' ? '#0f766e' : '#dc2626',
            shape: marker.side === 'BUY' ? 'arrowUp' : 'arrowDown',
            text: marker.text,
            size: 1.25,
          }),
        ),
        { zOrder: 'top' },
      )
      chart.subscribeClick((parameter) => {
        if (
          parameter.hoveredInfo?.objectKind === 'series-marker' &&
          typeof parameter.hoveredInfo.objectId === 'string'
        ) {
          onMarkerClick?.(parameter.hoveredInfo.objectId)
        }
      })
    }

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
      const bar = time === null ? undefined : barsByTime.get(time)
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
    const fitEntireContent = (notifyParent: boolean) => {
      if (disposed || container.clientWidth <= 0) return false
      suppressedRangeRef.current = null
      suppressRangeUntilRef.current = performance.now() + 250
      chart.timeScale().fitContent()
      candleSeries.priceScale().applyOptions({ autoScale: true })
      if (notifyParent) {
        requestAnimationFrame(() => {
          if (disposed) return
          const range = chart.timeScale().getVisibleRange()
          rangeCallbackRef.current?.(
            range ? { from: range.from, to: range.to } : null,
          )
        })
      }
      return true
    }
    fitContentRef.current = () => {
      fitEntireContent(true)
    }
    let initiallyFitted = false
    const fitWhenVisible = () => {
      if (initiallyFitted) return
      initiallyFitted = fitEntireContent(false)
    }
    const initialFitFrame = requestAnimationFrame(fitWhenVisible)
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
      if (!initiallyFitted && entry.contentRect.width > 0) {
        requestAnimationFrame(fitWhenVisible)
      }
    })
    observer.observe(container)

    return () => {
      disposed = true
      cancelAnimationFrame(initialFitFrame)
      observer.disconnect()
      applyRangeRef.current = () => undefined
      applyCrosshairRef.current = () => undefined
      fitContentRef.current = () => undefined
      chart.remove()
    }
  }, [bars, enabledMas, markers, priceLines, onMarkerClick])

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
      {showViewportControls && (
        <div className="option-chart-viewport">
          <span>
            원자료 실제 분봉 {realBars.length.toLocaleString('ko-KR')}개
            {firstLabel && lastLabel
              ? ` · ${firstLabel.slice(-5)}~${lastLabel.slice(-5)}`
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
