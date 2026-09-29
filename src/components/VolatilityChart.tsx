import { useEffect, useRef } from 'react'
import {
  AreaSeries,
  ColorType,
  createChart,
  LineSeries,
  type Time,
} from 'lightweight-charts'
import type { VolatilityBar } from '../types'

interface VolatilityChartProps {
  bars: VolatilityBar[]
}

function movingAverage20(bars: VolatilityBar[]) {
  let sum = 0
  return bars.flatMap((bar, index) => {
    sum += bar.close
    if (index >= 20) sum -= bars[index - 20].close
    if (index < 19) return []
    return [{ time: bar.date as Time, value: sum / 20 }]
  })
}

export function VolatilityChart({ bars }: VolatilityChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || bars.length === 0) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 250,
      layout: {
        background: { type: ColorType.Solid, color: '#101a2c' },
        textColor: '#7f8ca3',
        fontFamily: '"Pretendard Variable", "Segoe UI", sans-serif',
      },
      grid: {
        vertLines: { color: 'rgba(117, 139, 177, 0.06)' },
        horzLines: { color: 'rgba(117, 139, 177, 0.06)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(117, 139, 177, 0.16)',
      },
      timeScale: {
        borderColor: 'rgba(117, 139, 177, 0.16)',
        rightOffset: 3,
        barSpacing: 5,
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: (price: number) => price.toFixed(2),
      },
    })

    const closeSeries = chart.addSeries(AreaSeries, {
      lineColor: '#2dd4bf',
      topColor: 'rgba(45, 212, 191, 0.28)',
      bottomColor: 'rgba(45, 212, 191, 0.02)',
      lineWidth: 2,
      priceLineVisible: false,
    })
    closeSeries.setData(
      bars.map((bar) => ({ time: bar.date as Time, value: bar.close })),
    )

    const maSeries = chart.addSeries(LineSeries, {
      color: '#f3c969',
      lineWidth: 2,
      title: '20일 평균',
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    })
    maSeries.setData(movingAverage20(bars))
    chart.timeScale().fitContent()

    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [bars])

  return <div className="chart-host volatility-chart" ref={containerRef} />
}
