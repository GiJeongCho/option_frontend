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
  daily: Pick<BacktestDailyResult, 'date' | 'endCash' | 'pnl'>[]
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
        background: { type: ColorType.Solid, color: '#0b1525' },
        textColor: '#7d8ba2',
        fontFamily: '"Pretendard Variable", "Segoe UI", sans-serif',
      },
      grid: {
        vertLines: { color: 'rgba(117, 139, 177, 0.07)' },
        horzLines: { color: 'rgba(117, 139, 177, 0.07)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(117, 139, 177, 0.16)',
        scaleMargins: { top: 0.08, bottom: 0.30 },
      },
      timeScale: {
        borderColor: 'rgba(117, 139, 177, 0.16)',
        rightOffset: 3,
        barSpacing: 7,
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: compactWon,
      },
    })

    const equity = chart.addSeries(AreaSeries, {
      lineColor: '#40dfc5',
      topColor: 'rgba(64, 223, 197, 0.25)',
      bottomColor: 'rgba(64, 223, 197, 0.01)',
      lineWidth: 2,
      title: '계좌 잔고',
      priceLineVisible: false,
    })
    equity.setData(
      daily.map((item) => ({
        time: isoDate(item.date) as Time,
        value: item.endCash,
      })),
    )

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
            ? 'rgba(255, 102, 125, 0.52)'
            : 'rgba(79, 147, 255, 0.48)',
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
