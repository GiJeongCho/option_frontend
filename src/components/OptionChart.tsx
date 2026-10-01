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

const MA_CONFIG = {
  5: { color: '#f3c969', title: 'MA 5' },
  20: { color: '#56b4e9', title: 'MA 20' },
  60: { color: '#c084fc', title: 'MA 60' },
} as const

export type MaPeriod = keyof typeof MA_CONFIG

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

interface OptionChartProps {
  bars: OptionBar[]
  enabledMas: Set<MaPeriod>
  markers?: OptionChartMarker[]
  priceLines?: OptionChartPriceLine[]
  onMarkerClick?: (markerId: string) => void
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
}: OptionChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || bars.length === 0) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 540,
      layout: {
        background: { type: ColorType.Solid, color: '#0c1424' },
        textColor: '#8795ad',
        fontFamily: '"Pretendard Variable", "Segoe UI", sans-serif',
      },
      grid: {
        vertLines: { color: 'rgba(117, 139, 177, 0.08)' },
        horzLines: { color: 'rgba(117, 139, 177, 0.08)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(117, 139, 177, 0.18)',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: 'rgba(117, 139, 177, 0.18)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 5,
        barSpacing: 7,
        tickMarkFormatter: (time: Time) => kstTimeLabel(time),
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(148, 163, 184, 0.45)',
          labelBackgroundColor: '#263249',
        },
        horzLine: {
          color: 'rgba(148, 163, 184, 0.45)',
          labelBackgroundColor: '#263249',
        },
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: (price: number) => price.toFixed(2),
        timeFormatter: (time: Time) => kstTimeLabel(time),
      },
    })

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#ff667d',
      downColor: '#4f93ff',
      borderUpColor: '#ff667d',
      borderDownColor: '#4f93ff',
      wickUpColor: '#ff667d',
      wickDownColor: '#4f93ff',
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
            ? 'rgba(255, 102, 125, 0.35)'
            : 'rgba(79, 147, 255, 0.35)',
      })),
    )

    for (const period of [5, 20, 60] as MaPeriod[]) {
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
            color: marker.side === 'BUY' ? '#40dfc5' : '#ff8093',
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

    chart.timeScale().fitContent()
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [bars, enabledMas, markers, priceLines, onMarkerClick])

  return <div className="chart-host option-chart" ref={containerRef} />
}
