import { useEffect, useRef } from 'react'
import {
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  LineSeries,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { MarketContextResponse } from '../types'
import type { ChartTimeRange } from './OptionChart'

export interface MarketTradeMarker {
  id: string
  time: number
  side: 'BUY' | 'SELL'
  text: string
}

interface MarketContextChartProps {
  data: MarketContextResponse
  tradeMarkers?: MarketTradeMarker[]
  syncRange?: ChartTimeRange | null
  onSyncRangeChange?: (range: ChartTimeRange | null) => void
  syncCrosshairTime?: number | null
  onSyncCrosshairTimeChange?: (time: number | null) => void
}

const KST_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function timeLabel(time: Time) {
  if (typeof time === 'number') {
    return KST_TIME_FORMATTER.format(new Date(time * 1000))
  }
  return typeof time === 'string'
    ? time
    : `${String(time.month).padStart(2, '0')}-${String(time.day).padStart(
        2,
        '0',
      )}`
}

function regimeLabel(value: MarketContextResponse['regime']['key']) {
  if (value === 'EXPANDING') return '변동성 확대'
  if (value === 'HIGH_STABLE') return '고변동 유지'
  if (value === 'CONTRACTING') return '변동성 축소'
  return '중립'
}

function metric(value: number | null, digits = 4) {
  return value === null ? '-' : value.toFixed(digits)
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

export function MarketContextChart({
  data,
  tradeMarkers = [],
  syncRange,
  onSyncRangeChange,
  syncCrosshairTime,
  onSyncCrosshairTimeChange,
}: MarketContextChartProps) {
  const intradayRef = useRef<HTMLDivElement>(null)
  const vixRef = useRef<HTMLDivElement>(null)
  const applyRangeRef = useRef<(range: ChartTimeRange | null) => void>(
    () => undefined,
  )
  const applyCrosshairRef = useRef<(time: number | null) => void>(
    () => undefined,
  )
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
    const container = intradayRef.current
    if (!container || data.spot.length === 0 || data.futures.length === 0) {
      return
    }
    const chart = createChart(container, {
      width: container.clientWidth,
      height: 280,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#475569',
        fontFamily: '"Pretendard Variable", "Segoe UI", sans-serif',
        fontSize: 12,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.16)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.2)' },
      },
      rightPriceScale: {
        borderColor: '#cbd5e1',
        scaleMargins: { top: 0.08, bottom: 0.28 },
      },
      timeScale: {
        borderColor: '#cbd5e1',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 5,
        barSpacing: 7,
        tickMarkFormatter: (time: Time) => timeLabel(time),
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
        priceFormatter: (value: number) => `${(value - 100).toFixed(2)}%`,
        timeFormatter: (time: Time) => timeLabel(time),
      },
    })
    const spotSeries = chart.addSeries(LineSeries, {
      color: '#0f766e',
      lineWidth: 2,
      title: '현물(09:01=100)',
      priceLineVisible: false,
      lastValueVisible: true,
    })
    const futuresSeries = chart.addSeries(LineSeries, {
      color: '#7c3aed',
      lineWidth: 2,
      title: '선물(09:01=100)',
      priceLineVisible: false,
      lastValueVisible: true,
    })
    const basisSeries = chart.addSeries(LineSeries, {
      color: '#d97706',
      lineWidth: 1,
      title: '선물-현물 Basis',
      priceScaleId: 'basis',
      priceLineVisible: false,
      lastValueVisible: true,
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.01,
      },
    })
    basisSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.76, bottom: 0.04 },
    })
    spotSeries.setData(
      data.spot.map((bar) => ({
        time: bar.time as UTCTimestamp,
        value: bar.normalizedClose,
      })),
    )
    futuresSeries.setData(
      data.futures.map((bar) => ({
        time: bar.time as UTCTimestamp,
        value: bar.normalizedClose,
      })),
    )
    basisSeries.setData(
      data.basis.map((point) => ({
        time: point.time as UTCTimestamp,
        value: point.value,
      })),
    )
    if (tradeMarkers.length > 0) {
      createSeriesMarkers(
        spotSeries,
        tradeMarkers.map(
          (marker): SeriesMarker<UTCTimestamp> => ({
            id: marker.id,
            time: marker.time as UTCTimestamp,
            position: marker.side === 'BUY' ? 'belowBar' : 'aboveBar',
            color: marker.side === 'BUY' ? '#0f766e' : '#dc2626',
            shape: marker.side === 'BUY' ? 'arrowUp' : 'arrowDown',
            text: marker.text,
            size: 1,
          }),
        ),
        { zOrder: 'top' },
      )
    }

    const spotByTime = new Map(
      data.spot.map((bar) => [bar.time, bar] as const),
    )
    chart.timeScale().fitContent()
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
      const bar = time === null ? undefined : spotByTime.get(time)
      if (bar && time !== null) {
        chart.setCrosshairPosition(
          bar.normalizedClose,
          time as UTCTimestamp,
          spotSeries,
        )
      } else {
        chart.clearCrosshairPosition()
      }
    }
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)
    return () => {
      observer.disconnect()
      applyRangeRef.current = () => undefined
      applyCrosshairRef.current = () => undefined
      chart.remove()
    }
  }, [data, tradeMarkers])

  useEffect(() => {
    applyRangeRef.current(syncRange ?? null)
  }, [syncRange])

  useEffect(() => {
    applyCrosshairRef.current(syncCrosshairTime ?? null)
  }, [syncCrosshairTime])

  useEffect(() => {
    const container = vixRef.current
    if (!container || data.vix.bars.length === 0) return
    const chart = createChart(container, {
      width: container.clientWidth,
      height: 210,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#475569',
        fontFamily: '"Pretendard Variable", "Segoe UI", sans-serif',
        fontSize: 12,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.16)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.2)' },
      },
      rightPriceScale: { borderColor: '#cbd5e1' },
      timeScale: {
        borderColor: '#cbd5e1',
        rightOffset: 3,
        barSpacing: 6,
      },
      localization: {
        locale: 'ko-KR',
        priceFormatter: (value: number) => value.toFixed(2),
      },
    })
    const closeSeries = chart.addSeries(LineSeries, {
      color: '#dc2626',
      lineWidth: 2,
      title: '직전 확정 VIX',
      priceLineVisible: false,
    })
    const ma5Series = chart.addSeries(LineSeries, {
      color: '#ca8a04',
      lineWidth: 2,
      title: 'VIX MA5',
      priceLineVisible: false,
    })
    const ma20Series = chart.addSeries(LineSeries, {
      color: '#0284c7',
      lineWidth: 2,
      title: 'VIX MA20',
      priceLineVisible: false,
    })
    closeSeries.setData(
      data.vix.bars.map((bar) => ({
        time: bar.date as Time,
        value: bar.close,
      })),
    )
    ma5Series.setData(
      data.vix.bars.flatMap((bar) =>
        bar.ma5 === null
          ? []
          : [{ time: bar.date as Time, value: bar.ma5 }],
      ),
    )
    ma20Series.setData(
      data.vix.bars.flatMap((bar) =>
        bar.ma20 === null
          ? []
          : [{ time: bar.date as Time, value: bar.ma20 }],
      ),
    )
    const latest = data.vix.bars.at(-1)
    if (latest) {
      createSeriesMarkers(
        closeSeries,
        [
          {
            time: latest.date as Time,
            position: 'aboveBar',
            color: '#dc2626',
            shape: 'circle',
            text: '거래 전 확정값',
            size: 1,
          },
        ],
        { zOrder: 'top' },
      )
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
  }, [data])

  return (
    <div className="market-context-stack">
      <div className="market-context-summary">
        <div>
          <small>판정 레짐</small>
          <strong data-regime={data.regime.key}>
            {regimeLabel(data.regime.key)} · {data.regime.score}/7
          </strong>
        </div>
        <div>
          <small>직전 확정 VIX</small>
          <strong>
            {metric(data.vix.snapshot.close, 2)}
            {' · '}MA5 {metric(data.vix.snapshot.ma5, 2)}
          </strong>
        </div>
        <div>
          <small>VIX 기울기</small>
          <strong>
            5일 {metric(data.vix.snapshot.slope5)}
            {' · '}120일 {metric(data.vix.snapshot.slope120)}
          </strong>
        </div>
        <div>
          <small>장중 RV20</small>
          <strong>
            현물 {metric(data.regime.spotRv20)}
            {' · '}선물 {metric(data.regime.futuresRv20)}
          </strong>
        </div>
      </div>
      <div className="market-context-heading">
        <div>
          <strong>현물·선물·Basis</strong>
          <span>옵션 차트와 시간축·십자선 동기화</span>
        </div>
        <small>판단시각 {data.decisionMinute}</small>
      </div>
      <div className="chart-host market-index-chart" ref={intradayRef} />
      <div className="market-context-heading">
        <div>
          <strong>변동성지수 일봉</strong>
          <span>거래일 당일값을 제외한 확정 자료</span>
        </div>
        <small>{data.vix.knownThrough ?? '-'}</small>
      </div>
      <div className="chart-host market-vix-chart" ref={vixRef} />
      <p className="market-context-notice">{data.dataNotice}</p>
    </div>
  )
}
