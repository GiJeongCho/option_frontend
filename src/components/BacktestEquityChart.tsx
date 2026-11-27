import { useEffect, useRef } from 'react'
import {
  AreaSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type Time,
} from 'lightweight-charts'
import type { BacktestDailyResult } from '../types'

interface BacktestEquityChartProps {
  daily: (Pick<BacktestDailyResult, 'date' | 'pnl'> & { cumulativePnl: number })[]
  onLossDayClick?: (date: string) => void
}

function compactWon(value: number) {
  const absolute = Math.abs(value)
  if (absolute >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}억`
  if (absolute >= 10_000) return `${Math.round(value / 10_000)}만`
  return value.toLocaleString('ko-KR')
}

function isoDate(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function timeKey(value: Time) {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  return `${value.year}-${String(value.month).padStart(2, '0')}-${String(
    value.day,
  ).padStart(2, '0')}`
}

export function BacktestEquityChart({
  daily,
  onLossDayClick,
}: BacktestEquityChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || daily.length === 0) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 330,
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
        scaleMargins: { top: 0.08, bottom: 0.30 },
      },
      timeScale: {
        borderColor: '#cbd5e1',
        rightOffset: 3,
        barSpacing: 7,
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: compactWon,
      },
    })

    const cumulative = chart.addSeries(AreaSeries, {
      lineColor: '#0f766e',
      topColor: 'rgba(15, 118, 110, 0.2)',
      bottomColor: 'rgba(15, 118, 110, 0.02)',
      lineWidth: 2,
      title: '누적 순손익',
      priceLineVisible: false,
    })
    const openingDate = new Date(isoDate(daily[0].date) + 'T00:00:00Z')
    openingDate.setUTCDate(openingDate.getUTCDate() - 1)
    cumulative.setData([
      { time: openingDate.toISOString().slice(0, 10) as Time, value: 0 },
      ...daily.map((item) => ({
        time: isoDate(item.date) as Time,
        value: item.cumulativePnl,
      })),
    ])

    const pnl = chart.addSeries(HistogramSeries, {
      priceScaleId: 'pnl',
      priceFormat: { type: 'custom', formatter: compactWon },
      lastValueVisible: false,
      priceLineVisible: false,
      title: '만기일 손익',
    })
    pnl.priceScale().applyOptions({
      scaleMargins: { top: 0.76, bottom: 0 },
    })
    pnl.setData(
      daily.map((item) => ({
        time: isoDate(item.date) as Time,
        value: item.pnl,
        color:
          item.pnl >= 0
            ? 'rgba(220, 38, 38, 0.55)'
            : 'rgba(37, 99, 235, 0.52)',
      })),
    )

    const dailyByTime = new Map(
      daily.map((item) => [isoDate(item.date), item]),
    )
    const handleClick = (parameter: { time?: Time }) => {
      if (!parameter.time || !onLossDayClick) return
      const selected = dailyByTime.get(timeKey(parameter.time))
      if (selected && selected.pnl < 0) onLossDayClick(selected.date)
    }
    if (onLossDayClick) chart.subscribeClick(handleClick)

    chart.timeScale().fitContent()
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)

    return () => {
      if (onLossDayClick) chart.unsubscribeClick(handleClick)
      observer.disconnect()
      chart.remove()
    }
  }, [daily, onLossDayClick])

  return (
    <div
      className={`chart-host backtest-equity-chart ${
        onLossDayClick ? 'loss-day-clickable' : ''
      }`}
      ref={containerRef}
      title={
        onLossDayClick
          ? '파란 손실 막대를 클릭하면 매수·매도 차트를 확인합니다.'
          : undefined
      }
    />
  )
}
