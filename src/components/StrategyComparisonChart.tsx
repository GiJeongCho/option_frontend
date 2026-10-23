import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ColorType,
  createChart,
  CrosshairMode,
  LineSeries,
  LineStyle,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts'
import type {
  StrategyComparisonResponse,
  StrategyComparisonSeries,
} from '../types'
import { strategyComparisonColor } from './strategyComparisonColors'

function isoDate(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function dateLabel(value: string) {
  return `${value.slice(0, 4)}.${value.slice(4, 6)}.${value.slice(6, 8)}`
}

function timeKey(value: Time) {
  if (typeof value === 'string') return value.replaceAll('-', '')
  if (typeof value === 'number') return String(value)
  return `${value.year}${String(value.month).padStart(2, '0')}${String(
    value.day,
  ).padStart(2, '0')}`
}

function percent(value: number) {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('ko-KR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`
}

interface HoverValue {
  version: string
  value: number
  color: string
}

interface HoverState {
  date: string
  values: HoverValue[]
}

interface StrategyComparisonChartProps {
  comparison: StrategyComparisonResponse
}

export function StrategyComparisonChart({
  comparison,
}: StrategyComparisonChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<HoverState | null>(null)
  const orderedSeries = useMemo(
    () =>
      [...comparison.series].sort(
        (left, right) => right.totalReturnPct - left.totalReturnPct,
      ),
    [comparison],
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container || orderedSeries.length === 0) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 430,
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
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(71, 85, 105, 0.38)',
          labelBackgroundColor: '#334155',
        },
        horzLine: {
          color: 'rgba(71, 85, 105, 0.28)',
          labelBackgroundColor: '#334155',
        },
      },
      rightPriceScale: {
        borderColor: '#cbd5e1',
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderColor: '#cbd5e1',
        rightOffset: 2,
        barSpacing: 5,
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: (value: number) => percent(value),
      },
    })

    const chartSeries: {
      source: StrategyComparisonSeries
      chart: ISeriesApi<'Line'>
      color: string
    }[] = []
    for (const source of orderedSeries) {
      const color = strategyComparisonColor(source.version)
      const line = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        title: source.version,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
      })
      line.setData(
        source.points.map((point) => ({
          time: isoDate(point.date) as Time,
          value: point.returnPct,
        })),
      )
      chartSeries.push({ source, chart: line, color })
    }
    chartSeries[0]?.chart.createPriceLine({
      price: 0,
      color: '#94a3b8',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '0%',
    })

    const handleCrosshairMove: Parameters<
      typeof chart.subscribeCrosshairMove
    >[0] = (parameter) => {
      if (!parameter.time) {
        setHover(null)
        return
      }
      const values = chartSeries.flatMap(({ source, chart: line, color }) => {
        const item = parameter.seriesData.get(line)
        if (
          item === null ||
          typeof item !== 'object' ||
          !('value' in item) ||
          typeof item.value !== 'number'
        ) {
          return []
        }
        return [{ version: source.version, value: item.value, color }]
      })
      setHover({
        date: timeKey(parameter.time),
        values: values.sort((left, right) => right.value - left.value),
      })
    }
    chart.subscribeCrosshairMove(handleCrosshairMove)
    chart.timeScale().fitContent()

    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshairMove)
      observer.disconnect()
      chart.remove()
    }
  }, [orderedSeries])

  return (
    <div className="strategy-comparison-visual">
      <div
        className="chart-host strategy-comparison-chart"
        ref={containerRef}
      />
      {hover && (
        <div className="strategy-comparison-tooltip" aria-live="polite">
          <strong>{dateLabel(hover.date)}</strong>
          <div>
            {hover.values.map((item) => (
              <span key={item.version}>
                <i style={{ backgroundColor: item.color }} />
                {item.version}
                <b className={item.value >= 0 ? 'positive' : 'negative'}>
                  {percent(item.value)}
                </b>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
