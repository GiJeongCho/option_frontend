import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import {
  CandlestickSeries,
  ColorType,
  createSeriesMarkers,
  LineStyle,
  LineSeries,
  PriceLineSource,
  type CandlestickData,
  type IRange,
  type ISeriesPrimitiveAxisView,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import {
  fetchMultipleChartsContracts,
  fetchMultipleChartsSummary,
  fetchOptionSeriesBars,
  fetchStrategyTradeRecords,
  MULTIPLE_CHART_MAX,
} from '../api'
import {
  MA_CONFIG,
  MA_PERIODS,
  type MaPeriod,
} from './OptionChart'
import type {
  ExpiryPeriod,
  MultipleChartContract,
  MultipleChartsContractsResponse,
  MultipleChartsSummaryResponse,
  MultipleTradeDays,
  OptionBar,
  S1ChartPair,
  StrategyTradeRecord,
} from '../types'
import { attachCandleTooltip } from '../candleTooltip'
import { createExpiryChart, createSyncedExpiryViewport, type ExpiryChartPanel } from '../expiryTimeScale'
import { daySessionGrid, findP0Observation, gapAdjustedPriorDay, movingAverage } from '../optionIndicators'
import { buildTradeMarkerDetails } from '../strategyTradeAnnotations'
import { ExpiryDateFilter } from './ExpiryDateFilter'
import {
  contractKey,
  DEFAULT_MAS,
  formatDate,
  formatMinute,
  formatPnl,
  isAbortError,
  type ContractFills,
} from '../multipleChartShared'

type Band = 'low' | 'premium'
type CallPutFilter = 'ALL' | 'CALL' | 'PUT'

const KST_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const KST_WEEK_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const KST_DAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit',
})

function kstTimeLabel(time: Time) {
  if (typeof time === 'number') {
    return KST_TIME_FORMATTER.format(new Date(time * 1000))
  }
  return String(time)
}

function kstWeekLabel(time: Time) {
  if (typeof time === 'number') {
    return KST_WEEK_FORMATTER.format(new Date(time * 1000))
  }
  return String(time)
}

// Anchor on the expiry session so the latest prices and trade levels stay on
// the same scale. Connect each earlier close to the following session's open.
function gapAdjustBars(bars: OptionBar[]): OptionBar[] {
  let factor = 1
  const adjusted = bars.slice()
  for (let index = bars.length - 2; index >= 0; index--) {
    const bar = bars[index]
    const next = bars[index + 1]
    if (bar.tradingDate !== next.tradingDate && bar.close > 0 && next.open > 0) {
      factor *= next.open / bar.close
    }
    if (factor !== 1) {
      adjusted[index] = {
        ...bar,
        open: bar.open * factor,
        high: bar.high * factor,
        low: bar.low * factor,
        close: bar.close * factor,
      }
    }
  }
  return adjusted
}

function priorTradingDate(bars: OptionBar[], expiryDate: string) {
  let priorDate = ''
  for (const { tradingDate } of bars) {
    if (tradingDate && tradingDate < expiryDate && tradingDate > priorDate) priorDate = tradingDate
  }
  return priorDate
}

function kstTimestamp(day: string, hour: string) {
  return Date.parse(`${formatDate(day)}T${hour}:00+09:00`) / 1000 as UTCTimestamp
}

function expiryTimeline(bars: OptionBar[], oppositeBars: OptionBar[] | null, expiryDate: string) {
  const visibleSessions = [...bars, ...(oppositeBars ?? [])].filter((bar) =>
    !bar.synthetic && bar.sortKey >= 900 && bar.tradingDate && bar.tradingDate <= expiryDate,
  )
  const prior = priorTradingDate(visibleSessions, expiryDate)
  const open = kstTimestamp(expiryDate, '09:00')
  const from = prior ? kstTimestamp(prior, '15:00') : open
  const to = kstTimestamp(expiryDate, '12:00')
  const times = [...new Set([...visibleSessions.map((bar) => bar.time as UTCTimestamp), from, open, to])]
    .sort((a, b) => a - b)
  return { times, from, to }
}

const seriesBarsCache = new Map<string, OptionBar[]>()

async function loadSeriesBars(
  date: string,
  code: string,
  signal?: AbortSignal,
): Promise<OptionBar[]> {
  const key = `${date}:${code}`
  const cached = seriesBarsCache.get(key)
  if (cached) return cached
  const response = await fetchOptionSeriesBars(date, code, signal)
  seriesBarsCache.set(key, response.bars)
  return response.bars
}

type ExpiryViewport = ReturnType<typeof createSyncedExpiryViewport>

interface ExpiryPriceChartProps {
  bars: OptionBar[]
  enabledMas: Set<MaPeriod>
  p0: number | null
  halfPrice: number | null
  buyPrices: number[]
  halfBar?: OptionBar
  trades?: StrategyTradeRecord[]
  decisionLine?: { time: number; value: number }[]
  expiryDate: string
  visible: boolean
  fullSeries: boolean
  timeline: ReturnType<typeof expiryTimeline>
  panel: ExpiryChartPanel
  viewport: ExpiryViewport
}

const CHART_HEIGHT = 680

// The strategy's entry MA120: the prior session scaled to the expiry open, then a
// 09:00~15:19 minute grid. The MA lines above join every listed session instead.
function decisionMa120Points(bars: OptionBar[], expiryDate: string) {
  const today = bars.filter((bar) => bar.tradingDate === expiryDate && !bar.synthetic && bar.volume > 0 &&
    Math.min(bar.open, bar.high, bar.low, bar.close) > 0)
  const firstOpen = today.find((bar) => bar.sortKey >= 900)?.open ?? 0
  const current = daySessionGrid(today, false)
  const actualTimes = new Set(current.filter((bar) => !bar.synthetic).map((bar) => bar.time))
  return movingAverage([...gapAdjustedPriorDay(bars, expiryDate, firstOpen), ...current], 120)
    .filter((point) => actualTimes.has(point.time))
}

function ExpiryPriceChart({
  bars,
  enabledMas,
  p0,
  halfPrice,
  buyPrices,
  halfBar,
  trades,
  decisionLine,
  expiryDate,
  visible,
  fullSeries,
  timeline,
  panel,
  viewport,
}: ExpiryPriceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const savedViewport = useRef<{ range: IRange<Time> | null; fullSeries: boolean } | null>(null)
  const [visibleExtrema, setVisibleExtrema] = useState<{ high: number; low: number } | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || !visible || bars.length === 0) return

    const realBars = bars.filter((bar) => !bar.synthetic)
    const expiryOpen = kstTimestamp(expiryDate, '09:00')
    const dayStarts = new Set<number>()
    let previousDay = ''
    for (const time of timeline.times) {
      const day = KST_DAY_FORMATTER.format(new Date(time * 1000))
      if (day !== previousDay) dayStarts.add(time)
      previousDay = day
    }
    const { chart, expiryLabels } = createExpiryChart(container, {
      width: container.clientWidth,
      height: CHART_HEIGHT,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#64748b',
        fontSize: 12,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.12)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.16)' },
      },
      leftPriceScale: { visible: true, minimumWidth: 110, borderColor: '#e2e8f0' },
      rightPriceScale: {
        visible: true, minimumWidth: 76, borderColor: '#e2e8f0',
        scaleMargins: { top: 0.07, bottom: 0.11 },
      },
      // The wheel is handled below so it can leave the price axes to scroll the page.
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false, axisPressedMouseMove: { time: true, price: true } },
      timeScale: {
        borderColor: '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
        allowBoldLabels: true,
        tickMarkMaxCharacterLength: 11,
        lockVisibleTimeRangeOnResize: true,
        tickMarkFormatter: (time: Time) => {
          if (time === expiryOpen) {
            return `${KST_DAY_FORMATTER.format(new Date(time * 1000))} 09:00`
          }
          if (typeof time === 'number' && dayStarts.has(time)) {
            return KST_DAY_FORMATTER.format(new Date(time * 1000))
          }
          return kstTimeLabel(time)
        },
      },
      localization: {
        priceFormatter: (price: number) => price.toFixed(2),
        timeFormatter: kstWeekLabel,
      },
    }, expiryDate)

    const candleSeries = chart.addSeries(CandlestickSeries, {
      priceScaleId: 'right',
      upColor: '#dc2626',
      downColor: '#2563eb',
      borderUpColor: '#dc2626',
      borderDownColor: '#2563eb',
      wickUpColor: '#dc2626',
      wickDownColor: '#2563eb',
      priceLineSource: PriceLineSource.LastVisible,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    })
    candleSeries.attachPrimitive(expiryLabels)
    const actualCandles: CandlestickData<Time>[] = realBars.map((bar) => ({
      time: bar.time as UTCTimestamp,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    }))
    const candlesByTime = new Map(actualCandles.map((bar) => [bar.time, bar]))
    const candleData: (CandlestickData<Time> | WhitespaceData<Time>)[] = timeline.times.map((time) =>
      candlesByTime.get(time) ?? { time },
    )
    candleSeries.setData(candleData)
    const barsByTime = new Map(realBars.map((bar) => [bar.time, bar]))
    const detachTooltip = attachCandleTooltip(chart, container, () => barsByTime)

    if (p0 != null) {
      candleSeries.createPriceLine({
        price: p0,
        color: P0_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: false,
        title: 'P0',
      })
    }
    for (const price of buyPrices) {
      candleSeries.createPriceLine({
        price,
        color: BUY_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: false,
        title: '매수가',
      })
    }
    if (halfPrice != null) {
      candleSeries.createPriceLine({
        price: halfPrice,
        color: HALF_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: HALF_PRICE_LABEL,
      })
    }
    const pane = chart.panes()[0]
    const axisViews = candleSeries.priceLines().map((line): ISeriesPrimitiveAxisView => {
      const { color, price, title } = line.options()
      const label = `${title} ${price.toFixed(title === HALF_PRICE_LABEL ? 3 : 2)}`
      return {
        coordinate: () => candleSeries.priceToCoordinate(price) ?? -1,
        text: () => label,
        textColor: () => '#fff',
        backColor: () => color,
        tickVisible: () => false,
        visible: () => {
          const y = candleSeries.priceToCoordinate(price)
          return y != null && y >= 0 && y <= pane.getHeight()
        },
      }
    })
    // An empty series hosts the left labels without creating ticks or a second price range.
    const labelSeries = chart.addSeries(LineSeries, { priceScaleId: 'left' })
    labelSeries.attachPrimitive({ priceAxisViews: () => axisViews })
    const markers: SeriesMarker<Time>[] = (trades ?? []).flatMap((record) =>
      buildTradeMarkerDetails(record, realBars).map(({ marker }): SeriesMarker<Time> => ({
        time: marker.time as UTCTimestamp,
        position: marker.side === 'BUY' ? 'belowBar' : 'aboveBar',
        shape: marker.side === 'BUY' ? 'arrowUp' : 'arrowDown',
        color: marker.side === 'BUY' ? BUY_COLOR : SELL_COLOR,
        text: marker.text,
      })),
    )
    if (halfBar) {
      markers.push({
        time: halfBar.time as UTCTimestamp,
        position: 'aboveBar',
        shape: 'arrowDown',
        color: '#000000',
        text: '반토막 ' + formatMinute(halfBar.sortKey) + ' · ' + halfBar.close.toFixed(2),
      })
    }

    // Keep the full adjusted series for MA warm-up before the visible window.
    for (const period of MA_PERIODS) {
      if (!enabledMas.has(period)) continue
      const config = MA_CONFIG[period]
      const series = chart.addSeries(LineSeries, {
        priceScaleId: 'right',
        color: config.color,
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => null,
      })
      series.setData(
        movingAverage(bars, period)
          .filter(({ time }) => candlesByTime.has(time as UTCTimestamp))
          .map((point) => ({ ...point, time: point.time as UTCTimestamp })),
      )
    }
    if (decisionLine && decisionLine.length > 0) {
      const series = chart.addSeries(LineSeries, {
        priceScaleId: 'right',
        color: DECISION_COLOR,
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: () => null,
      })
      series.setData(decisionLine
        .filter(({ time }) => candlesByTime.has(time as UTCTimestamp))
        .map((point) => ({ time: point.time as UTCTimestamp, value: point.value })))
    }
    if (markers.length > 0) {
      markers.sort((a, b) => Number(a.time) - Number(b.time))
      createSeriesMarkers(candleSeries, markers, { autoScale: false, zOrder: 'top' })
    }

    const timeScale = chart.timeScale()
    const lastBar = realBars.at(-1)
    const lastIndex = lastBar ? timeScale.timeToIndex(lastBar.time as UTCTimestamp) ?? -1 : -1
    function updateVisibleExtrema(range: LogicalRange | null) {
      let high = -Infinity
      let low = Infinity
      if (range) {
        // Include boundary candles even when the chart reports a slightly rounded index.
        const first = Math.max(0, Math.ceil(range.from - 1e-6))
        const last = Math.min(lastIndex, Math.floor(range.to + 1e-6))
        for (let index = first; index <= last; index++) {
          const candle = candleSeries.dataByIndex(index)
          if (!candle || !('high' in candle)) continue
          high = Math.max(high, candle.high)
          low = Math.min(low, candle.low)
        }
      }
      const next = high === -Infinity ? null : { high, low }
      setVisibleExtrema((previous) =>
        previous?.high === next?.high && previous?.low === next?.low ? previous : next,
      )
    }

    timeScale.subscribeVisibleLogicalRangeChange(updateVisibleExtrema)
    const saved = savedViewport.current?.fullSeries === fullSeries ? savedViewport.current.range : null
    const initialRange = saved ?? (fullSeries ? null : { from: timeline.from, to: timeline.to })
    if (initialRange) timeScale.setVisibleRange(initialRange)
    else timeScale.fitContent()
    const disconnectViewport = viewport.connect(panel, timeScale)

    let viewportReady = false
    const initialFrame = requestAnimationFrame(() => {
      viewportReady = true
      updateVisibleExtrema(timeScale.getVisibleLogicalRange())
    })

    // Over the plot the wheel zooms around the cursor; a sideways swipe or Shift + wheel pans.
    // Over the price axes it is left alone, so the long card list can still be scrolled.
    function zoom(event: WheelEvent) {
      const x = event.clientX - container!.getBoundingClientRect().left - chart.priceScale('left').width()
      if (x < 0 || x > timeScale.width()) return
      event.preventDefault()
      const range = timeScale.getVisibleLogicalRange()
      if (!range) return
      const unit = event.deltaMode === 1 ? 33 : 1
      const sideways = (event.shiftKey ? event.deltaY : event.deltaX) * unit
      const vertical = event.shiftKey ? 0 : event.deltaY * unit
      if (Math.abs(sideways) > Math.abs(vertical)) {
        const shift = sideways * (range.to - range.from) / timeScale.width()
        timeScale.setVisibleLogicalRange({ from: range.from + shift, to: range.to + shift })
        return
      }
      const anchor = timeScale.coordinateToLogical(x) ?? (range.from + range.to) / 2
      const factor = Math.exp(Math.max(-100, Math.min(100, vertical)) * 0.002)
      const from = anchor - (anchor - range.from) * factor
      const to = anchor + (range.to - anchor) * factor
      if (to - from >= 10) timeScale.setVisibleLogicalRange({ from, to })
    }
    // Double-click returns to the opening view and lets the price axis fit again.
    function resetView() {
      if (fullSeries) timeScale.fitContent()
      else timeScale.setVisibleRange({ from: timeline.from, to: timeline.to })
      chart.priceScale('right').applyOptions({ autoScale: true })
    }
    container.addEventListener('wheel', zoom, { passive: false })
    container.addEventListener('dblclick', resetView)

    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
    })
    observer.observe(container)

    return () => {
      container.removeEventListener('wheel', zoom)
      container.removeEventListener('dblclick', resetView)
      observer.disconnect()
      disconnectViewport()
      cancelAnimationFrame(initialFrame)
      timeScale.unsubscribeVisibleLogicalRangeChange(updateVisibleExtrema)
      if (viewportReady) savedViewport.current = { range: timeScale.getVisibleRange(), fullSeries }
      detachTooltip()
      chart.remove()
    }
  }, [bars, enabledMas, p0, halfPrice, buyPrices, halfBar, trades, decisionLine, expiryDate, visible, fullSeries, timeline, panel, viewport])

  return (
    <>
      <div className="multiple-price-levels" title="현재 보이는 분봉의 갭보정 가격">
        <span>화면 최고가 {visibleExtrema?.high.toFixed(2) ?? '—'}</span>
        <span>화면 최저가 {visibleExtrema?.low.toFixed(2) ?? '—'}</span>
        <small className="multiple-chart-hint">끌어서 이동 · 휠 확대·축소 · 시간축·가격축 끌어 늘리기 · 더블클릭 처음 보기 · 가격축 위에서 휠은 페이지 스크롤</small>
      </div>
      <div className="multiple-mini-chart" ref={containerRef} style={{ height: CHART_HEIGHT }} />
    </>
  )
}

const P0_COLOR = '#000000'
const BUY_COLOR = '#b91c1c'
const SELL_COLOR = '#1d4ed8'
const HALF_COLOR = '#1d4ed8'
const HALF_PRICE_LABEL = '50% P0'
const DECISION_COLOR = '#c2410c'
const NO_BUY_PRICES: number[] = []
const TRADE_STRATEGY = 'S1-v0.2'

const TRADE_DAY_LABELS: Record<MultipleTradeDays, string> = {
  all: '전체',
  entry: '진입일',
  profit: '수익일',
  loss: '손실일',
}

function pnlColor(pnl: number) {
  return pnl > 0 ? 'profit' : pnl < 0 ? 'loss' : ''
}

export function TradePnl({ title, pnl }: { title: string; pnl: number }) {
  return <span className={'multiple-pnl ' + pnlColor(pnl)}>{title} <strong>{formatPnl(pnl)}</strong></span>
}

function useSeriesBars(date: string, code: string, load: boolean) {
  const [bars, setBars] = useState<OptionBar[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    loadSeriesBars(date, code, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setBars(loaded)
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted && !isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '분봉 조회 실패')
        }
      })
    return () => controller.abort()
  }, [load, date, code])

  return { bars, error }
}

interface ContractChartProps {
  contract: MultipleChartContract
  fillsByContract: ReadonlyMap<string, ContractFills> | null
  fullSeries: boolean
}

function pairFor(contract: MultipleChartContract, fillsByContract: ContractChartProps['fillsByContract']) {
  return fillsByContract?.get(contractKey(contract.expiryDate, contract.code))?.opposite ?? contract.s1Pair
}

function ExpiryContractChart({
  bars,
  expiryDate,
  recordedP0,
  buyPrices = NO_BUY_PRICES,
  showNoFills,
  opposite,
  trades,
  decisionMa120,
  fullSeries,
  enabledMas,
  visible,
  timeline,
  panel,
  viewport,
}: {
  bars: OptionBar[]
  expiryDate: string
  recordedP0?: number | null
  buyPrices?: number[]
  showNoFills?: boolean
  opposite?: S1ChartPair
  trades?: StrategyTradeRecord[]
  decisionMa120?: boolean
  fullSeries: boolean
  enabledMas: Set<MaPeriod>
  visible: boolean
  timeline: ReturnType<typeof expiryTimeline>
  panel: ExpiryChartPanel
  viewport: ExpiryViewport
}) {
  const adjusted = useMemo(() => gapAdjustBars(bars.filter((bar) => bar.sortKey >= 900)), [bars])
  const p0 = useMemo(() => {
    if (recordedP0 != null) return recordedP0
    const expiryBars = bars.filter((bar) => bar.tradingDate === expiryDate && bar.volume > 0)
    return findP0Observation(expiryBars)?.price ?? null
  }, [bars, expiryDate, recordedP0])
  const halfPrice = p0 != null ? p0 / 2 : null
  const decisionLine = useMemo(
    () => decisionMa120 ? decisionMa120Points(bars, expiryDate) : undefined,
    [decisionMa120, bars, expiryDate],
  )
  const halfMinute = opposite?.halfMinute
  const halfBar = halfMinute == null ? undefined : bars.find((bar) =>
    bar.tradingDate === expiryDate && bar.sortKey === halfMinute && !bar.synthetic && bar.volume > 0,
  )

  if (adjusted.length === 0) {
    return <ChartPlaceholder>표시할 분봉이 없습니다.</ChartPlaceholder>
  }

  return (
    <div className="multiple-card-chart">
      <div className="multiple-price-levels">
        <span style={{ color: P0_COLOR }}>P0 {p0?.toFixed(2) ?? '—'}</span>
        {halfPrice != null && <span style={{ color: HALF_COLOR }}>{HALF_PRICE_LABEL} {halfPrice.toFixed(3)}</span>}
        {opposite && <span style={{ color: '#000000' }}>
          {halfMinute == null ? '반토막 없음' : '반토막 ' + formatMinute(halfMinute)}
          {halfBar && ' · 종가 ' + halfBar.close.toFixed(2)}
        </span>}
        {buyPrices.length > 0 ? (
          <span style={{ color: BUY_COLOR }}>매수가 {buyPrices.map((price) => price.toFixed(2)).join(' · ')}</span>
        ) : showNoFills ? (
          <span>S1 매수 기록 없음</span>
        ) : null}
        {decisionLine && <span style={{ color: DECISION_COLOR }}>점선 = 매매판정 120선(전일 접합)</span>}
      </div>
      <ExpiryPriceChart
        bars={adjusted}
        enabledMas={enabledMas}
        p0={p0}
        halfPrice={halfPrice}
        buyPrices={buyPrices}
        halfBar={halfBar}
        trades={trades}
        decisionLine={decisionLine}
        expiryDate={expiryDate}
        visible={visible}
        fullSeries={fullSeries}
        timeline={timeline}
        panel={panel}
        viewport={viewport}
      />
    </div>
  )
}

function ChartPlaceholder({ children }: { children?: string }) {
  return <div className="multiple-card-placeholder" style={{ height: CHART_HEIGHT + 44 }}>{children}</div>
}

function ContractCharts({
  contract,
  fillsByContract,
  fullSeries,
  enabledMas,
  visible,
  opposite,
  oppositeChartId,
  showOpposite,
  viewport,
  decisionMa120,
}: ContractChartProps & {
  enabledMas: Set<MaPeriod>
  visible: boolean
  opposite?: S1ChartPair | null
  oppositeChartId: string
  showOpposite: boolean
  viewport: ExpiryViewport
  decisionMa120?: boolean
}) {
  const { expiryDate, code } = contract
  const { bars, error } = useSeriesBars(expiryDate, code, visible)
  const fills = fillsByContract ? fillsByContract.get(contractKey(expiryDate, code)) ?? null : undefined
  const second = useSeriesBars(expiryDate, opposite?.code ?? '', visible && showOpposite && Boolean(opposite))
  const oppositeFills = opposite ? fillsByContract?.get(contractKey(expiryDate, opposite.code)) : undefined
  const timeline = useMemo(
    () => bars ? expiryTimeline(bars, second.bars, expiryDate) : null,
    [bars, second.bars, expiryDate],
  )

  return (
    <div className="multiple-chart-pair">
      <div className="multiple-chart-panel">
        {error || !bars || !timeline ? (
          <ChartPlaceholder>{error || (visible ? '분봉 로딩 중…' : undefined)}</ChartPlaceholder>
        ) : (
          <ExpiryContractChart
            bars={bars}
            expiryDate={expiryDate}
            recordedP0={fills?.p0 ?? opposite?.ownP0}
            buyPrices={fills?.buyPrices}
            trades={fills?.records}
            showNoFills={fills !== undefined}
            decisionMa120={decisionMa120}
            enabledMas={enabledMas}
            fullSeries={fullSeries}
            visible={visible}
            timeline={timeline}
            panel="main"
            viewport={viewport}
          />
        )}
      </div>
      {showOpposite && opposite && (
        <div className="multiple-chart-panel multiple-opposite-panel" id={oppositeChartId}>
          <div className="multiple-chart-panel-label">S1 반대편 · {contract.callPut === 'CALL' ? 'PUT' : 'CALL'} · {opposite.code}</div>
          {second.error || !second.bars || !timeline ? (
            <ChartPlaceholder>{second.error || '반대편 분봉 로딩 중…'}</ChartPlaceholder>
          ) : (
            <ExpiryContractChart
              bars={second.bars}
              expiryDate={expiryDate}
              recordedP0={opposite.p0}
              buyPrices={oppositeFills?.buyPrices}
              trades={oppositeFills?.records}
              opposite={opposite}
              fullSeries={fullSeries}
              enabledMas={enabledMas}
              visible={visible}
              timeline={timeline}
              panel="opposite"
              viewport={viewport}
            />
          )}
        </div>
      )}
    </div>
  )
}

// `metric`, `details`, `foot`, `anchorId` and `decisionMa120` let the selected-contracts page reuse the
// same card; left out, the card is exactly the multiple-chart card.
export function ContractCard({
  contract,
  fillsByContract,
  fullSeries,
  dayPnl,
  enabledMas,
  metric,
  details,
  foot,
  anchorId,
  decisionMa120,
}: ContractChartProps & {
  enabledMas: Set<MaPeriod>
  dayPnl?: number
  metric?: { value: string; caption: string }
  details?: ReactNode
  foot?: ReactNode
  anchorId?: string
  decisionMa120?: boolean
}) {
  const cardRef = useRef<HTMLElement>(null)
  const titleId = useId()
  const oppositeChartId = titleId + '-opposite'
  const [visible, setVisible] = useState(false)
  const [showOpposite, setShowOpposite] = useState(false)
  const viewport = useMemo(createSyncedExpiryViewport, [])
  const opposite = pairFor(contract, fillsByContract)
  const fills = fillsByContract?.get(contractKey(contract.expiryDate, contract.code))

  useEffect(() => {
    const node = cardRef.current
    if (!node) return
    // Release canvas resources for distant rows while retaining the loaded bars and viewport.
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: '500px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const date = formatDate(contract.expiryDate)
  return (
    <article className="multiple-contract-card" aria-labelledby={titleId} ref={cardRef} id={anchorId}>
      <header className="multiple-card-head">
        <div>
          <h3 className="multiple-card-title" id={titleId}>{contract.name || contract.code}</h3>
          <time className="multiple-expiry-date" dateTime={date}>{date}</time>
          <span className={'cp-tag ' + contract.callPut.toLowerCase()}>{contract.callPut}</span>
          <small className="multiple-contract-code">{contract.code}</small>
        </div>
        <div className="multiple-card-actions">
          <div className="multiple-card-metric">
            <span>{metric?.value ?? contract.maxMultiple.toFixed(2) + '×'}</span>
            <small>{metric?.caption ?? '행사가 ' + (contract.strike ?? '—')}</small>
          </div>
          {opposite && <>
            <button
              className="multiple-opposite-toggle"
              type="button"
              aria-expanded={showOpposite}
              aria-controls={showOpposite ? oppositeChartId : undefined}
              onClick={() => setShowOpposite((shown) => !shown)}
            >
              {showOpposite ? '반대편 숨기기' : '반대편 보기'}
            </button>
            <button
              className="multiple-align-time"
              type="button"
              aria-controls={showOpposite ? oppositeChartId : undefined}
              title="위 차트에서 보고 있는 시간 범위를 반대편 차트에 적용"
              onClick={() => {
                setShowOpposite(true)
                viewport.alignOpposite()
              }}
            >
              시간축 맞추기
            </button>
          </>}
        </div>
      </header>
      {details}
      {(dayPnl != null || fills) && <div className="multiple-trade-pnl">
        {fills && <TradePnl title="종목 순손익" pnl={fills.pnl} />}
        {dayPnl != null && <TradePnl title="만기일 순손익" pnl={dayPnl} />}
      </div>}
      <ContractCharts
        contract={contract}
        fillsByContract={fillsByContract}
        enabledMas={enabledMas}
        fullSeries={fullSeries}
        visible={visible}
        opposite={opposite}
        showOpposite={showOpposite}
        oppositeChartId={oppositeChartId}
        viewport={viewport}
        decisionMa120={decisionMa120}
      />
      <div className="multiple-card-foot">
        {foot ?? <>
          <span>탐색 기준 {formatMinute(contract.firstEligibleTime)}</span>
          <span>2배 {formatMinute(contract.target2xTime)}</span>
          <span>최고 {formatMinute(contract.maxMultipleTime)}</span>
        </>}
      </div>
    </article>
  )
}

type MultipleRange = { min: number; max: number }
type MultipleRangeLimits = { [Bound in keyof MultipleRange]: number | null }
const DEFAULT_MULTIPLE_RANGE: MultipleRange = { min: 2, max: 10 }
const MULTIPLE_SLIDER_STEPS = 1000
const MULTIPLE_RANGE_LABEL = { min: '최소', max: '최대' }
const MULTIPLE_RANGE_BOUNDS = ['min', 'max'] as const

function serverAppliedPeriod(response: MultipleChartsContractsResponse | undefined, from?: string, to?: string) {
  if (!from && !to) return true
  return response != null && (
    (response.expiryFrom === from && response.expiryTo === to)
    || (from === to && response.expiryDate === from)
  )
}

async function loadChartContracts(
  query: Parameters<typeof fetchMultipleChartsContracts>[0],
  signal: AbortSignal,
): Promise<MultipleChartsContractsResponse> {
  const first = await fetchMultipleChartsContracts(query, signal)
  const filteredByServer = serverAppliedPeriod(first, query.expiryFrom, query.expiryTo)
    && (query.tradeDays === 'all' || first.tradeDays === query.tradeDays)
  if (filteredByServer || !first.truncated || query.multipleMaxInclusive == null) return first

  // Earlier local backends cap unfiltered results. Split the range before filtering
  // the ledger in the browser so earlier dates stay eligible.
  async function loadPart(min: number, max: number, depth: number, result?: MultipleChartsContractsResponse): Promise<MultipleChartContract[]> {
    const part = result ?? await fetchMultipleChartsContracts({ ...query, multipleMin: min, multipleMaxInclusive: max }, signal)
    const middle = Math.sqrt(min * max)
    if (!part.truncated || middle - min < 1e-6 || max - middle < 1e-6 || depth === 8) return part.contracts
    const [lower, upper] = await Promise.all([loadPart(min, middle, depth + 1), loadPart(middle, max, depth + 1)])
    return [...lower, ...upper]
  }

  const matches = await loadPart(query.multipleMin, query.multipleMaxInclusive, 0, first)
  const unique = new Map(matches.map((item) => [contractKey(item.expiryDate, item.code), item]))
  const contracts = [...unique.values()].sort((a, b) =>
    b.expiryDate.localeCompare(a.expiryDate) || b.maxMultiple - a.maxMultiple,
  )
  return { ...first, contracts, truncated: contracts.length < first.contractCount }
}

function resolveMultipleRange(limits: MultipleRangeLimits): MultipleRange {
  return { min: limits.min ?? 1, max: limits.max ?? MULTIPLE_CHART_MAX }
}

function isValidMultiple(value: number) {
  return Number.isFinite(value) && value >= 1 && value <= MULTIPLE_CHART_MAX
}

// A log scale leaves room to adjust the common 1~10× range while reaching 1000×.
function multiplePosition(value: number) {
  return Math.log(value) / Math.log(MULTIPLE_CHART_MAX)
}

function MultipleRangeFilter({
  limits,
  onChange,
}: {
  limits: MultipleRangeLimits
  onChange: (limits: MultipleRangeLimits) => void
}) {
  const [draft, setDraft] = useState({
    min: String(limits.min ?? DEFAULT_MULTIPLE_RANGE.min),
    max: String(limits.max ?? DEFAULT_MULTIPLE_RANGE.max),
  })
  const [error, setError] = useState('')
  const range = resolveMultipleRange(limits)
  const lower = multiplePosition(range.min)
  const upper = multiplePosition(range.max)
  const hasLimit = limits.min !== null || limits.max !== null

  function applyLimits(next: MultipleRangeLimits) {
    setDraft((current) => ({
      min: next.min === null ? current.min : String(next.min),
      max: next.max === null ? current.max : String(next.max),
    }))
    setError('')
    onChange(next)
  }

  function setBound(bound: keyof MultipleRange, value: number) {
    applyLimits({
      ...limits,
      [bound]: bound === 'min' ? Math.min(value, range.max) : Math.max(value, range.min),
    })
  }

  function toggleBound(bound: keyof MultipleRange, checked: boolean) {
    if (checked) {
      const value = Number(draft[bound])
      setBound(bound, isValidMultiple(value) ? value : DEFAULT_MULTIPLE_RANGE[bound])
    } else {
      applyLimits({ ...limits, [bound]: null })
    }
  }

  function updateThumb(bound: keyof MultipleRange, position: number) {
    if (limits[bound] === null) return
    setBound(bound, Math.round(MULTIPLE_CHART_MAX ** position * 100) / 100)
  }

  function clickTrack(event: PointerEvent<HTMLDivElement>) {
    if (!hasLimit || event.target instanceof HTMLInputElement || event.button !== 0) return
    const rail = event.currentTarget.querySelector('.multiple-range-rail')
    if (!rail) return
    const { left, width } = rail.getBoundingClientRect()
    const position = Math.min(1, Math.max(0, (event.clientX - left) / width))
    const useMin = limits.min !== null && (limits.max === null || position < (lower + upper) / 2)
    updateThumb(useMin ? 'min' : 'max', position)
  }

  function applyDraft() {
    const next = {
      min: limits.min === null ? null : Number(draft.min),
      max: limits.max === null ? null : Number(draft.max),
    }
    const { min, max } = resolveMultipleRange(next)
    if (!isValidMultiple(min) || !isValidMultiple(max)) {
      setError('최소·최대 배수를 1~' + MULTIPLE_CHART_MAX.toLocaleString() + ' 사이로 입력하세요.')
      return
    }
    if (min > max) {
      setError('최대 배수는 최소 배수 이상이어야 합니다.')
      return
    }
    applyLimits(next)
  }

  return (
    <div className="multiple-range-control" role="group" aria-labelledby="multiple-range-title">
      <div className="multiple-range-heading">
        <span id="multiple-range-title">배수 범위</span>
        <strong>{range.min}~{range.max}배</strong>
      </div>
      <div className="multiple-range-track" aria-disabled={!hasLimit} onPointerDown={clickTrack}>
        <div className="multiple-range-rail" aria-hidden="true">
          <div style={{ left: lower * 100 + '%', right: (1 - upper) * 100 + '%' }} />
        </div>
        {MULTIPLE_RANGE_BOUNDS.map((bound) => (
          <input
            aria-label={MULTIPLE_RANGE_LABEL[bound] + ' 배수 슬라이더'}
            aria-valuetext={range[bound] + '배'}
            className={'multiple-range-slider is-' + bound}
            disabled={limits[bound] === null}
            key={bound}
            max={MULTIPLE_SLIDER_STEPS}
            min={0}
            onChange={(event) => updateThumb(bound, Number(event.target.value) / MULTIPLE_SLIDER_STEPS)}
            type="range"
            value={Math.round(multiplePosition(range[bound]) * MULTIPLE_SLIDER_STEPS)}
          />
        ))}
      </div>
      <form className="multiple-range-fields" noValidate onSubmit={(event) => { event.preventDefault(); applyDraft() }}>
        {MULTIPLE_RANGE_BOUNDS.map((bound) => (
          <div className="multiple-range-field" key={bound}>
            <label>
              <input
                checked={limits[bound] !== null}
                onChange={(event) => toggleBound(bound, event.target.checked)}
                type="checkbox"
              />
              {MULTIPLE_RANGE_LABEL[bound]}
            </label>
            <input
              aria-label={MULTIPLE_RANGE_LABEL[bound] + ' 배수'}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'multiple-range-error' : undefined}
              disabled={limits[bound] === null}
              inputMode="decimal"
              min={1}
              max={MULTIPLE_CHART_MAX}
              onChange={(event) => {
                setDraft((current) => ({ ...current, [bound]: event.target.value }))
                setError('')
              }}
              step="any"
              type="number"
              value={limits[bound] === null ? range[bound] : draft[bound]}
            />
          </div>
        ))}
        <button disabled={!hasLimit} type="submit">적용</button>
      </form>
      {error && <small id="multiple-range-error" role="alert">{error}</small>}
    </div>
  )
}

export function MaLegend({ enabledMas, onToggle }: { enabledMas: Set<MaPeriod>; onToggle: (period: MaPeriod) => void }) {
  return (
    <div className="multiple-ma-legend">
      <span>이동평균(분)</span>
      {MA_PERIODS.map((period) => (
        <button
          className={enabledMas.has(period) ? `ma-${period} active` : ''}
          key={period}
          onClick={() => onToggle(period)}
          type="button"
        >
          <i style={{ background: MA_CONFIG[period].color }} />
          MA {period}
        </button>
      ))}
    </div>
  )
}

export function MultipleChartsPage() {
  const [band, setBand] = useState<Band>('low')
  const [fullSeries, setFullSeries] = useState(false)
  const [summary, setSummary] = useState<MultipleChartsSummaryResponse | null>(
    null,
  )
  const [limits, setLimits] = useState<MultipleRangeLimits>(DEFAULT_MULTIPLE_RANGE)
  const [callPut, setCallPut] = useState<CallPutFilter>('ALL')
  const [year, setYear] = useState<string>('2026')
  const [expiryPeriod, setExpiryPeriod] = useState<ExpiryPeriod | null>(null)
  const [tradeDays, setTradeDays] = useState<MultipleTradeDays>('profit')
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set(DEFAULT_MAS),
  )
  const [result, setResult] = useState<{
    key: string
    response?: MultipleChartsContractsResponse
    error?: string
  } | null>(null)
  const [summaryError, setSummaryError] = useState('')
  const [tradeLedger, setTradeLedger] = useState<{
    fillsByContract: Map<string, ContractFills>
    pnlByDate: Map<string, number>
  } | null>(null)
  const [fillsError, setFillsError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchStrategyTradeRecords(TRADE_STRATEGY, false, controller.signal)
      .then(({ records }) => {
        if (controller.signal.aborted) return
        const fills = new Map<string, ContractFills>()
        const pnlByDate = new Map<string, number>()
        for (const record of records) {
          const key = contractKey(record.date, record.code)
          const previous = fills.get(key)
          const prices = record.trades.filter((trade) => trade.side === 'BUY').map((trade) => trade.price)
          const signal = record.pairSignal
          pnlByDate.set(record.date, (pnlByDate.get(record.date) ?? 0) + record.pnl)
          fills.set(key, {
            p0: signal?.ownP0 ?? previous?.p0 ?? null,
            buyPrices: [...new Set([...(previous?.buyPrices ?? []), ...prices])],
            opposite: signal
              ? { code: signal.code, ownP0: signal.ownP0, p0: signal.p0, halfMinute: signal.minute }
              : previous?.opposite ?? null,
            records: [...(previous?.records ?? []), record],
            pnl: (previous?.pnl ?? 0) + record.pnl,
          })
        }
        setTradeLedger({ fillsByContract: fills, pnlByDate })
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted && !isAbortError(reason)) {
          setFillsError('S1 진입·손익 기록을 불러오지 못했습니다.')
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchMultipleChartsSummary(band, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setSummary(response)
          setSummaryError('')
        }
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setSummaryError(reason instanceof Error ? reason.message : '요약 조회 실패')
        }
      })
    return () => controller.abort()
  }, [band])

  const { min: multipleMin, max: multipleMax } = resolveMultipleRange(limits)
  const expiryFrom = expiryPeriod?.from
  const expiryTo = expiryPeriod?.to
  const selectedYear = year === 'ALL' ? null : year
  const yearFrom = expiryFrom?.slice(0, 4) ?? selectedYear
  const yearTo = expiryTo?.slice(0, 4) ?? selectedYear
  const queryKey = [band, callPut, yearFrom, yearTo, multipleMin, multipleMax, tradeDays, expiryFrom, expiryTo].join(':')
  const currentResult = result?.key === queryKey ? result : null
  const meta = currentResult?.response
  const serverTradeFilter = meta?.tradeDays === tradeDays || tradeDays === 'all'
  const serverDateFilter = serverAppliedPeriod(meta, expiryFrom, expiryTo)
  const serverFiltered = serverTradeFilter && serverDateFilter
  const fillsByContract = tradeLedger?.fillsByContract ?? null
  const pnlByDate = tradeLedger?.pnlByDate
  const latestCalendarDate = useMemo(
    () => [...(pnlByDate?.keys() ?? [])].filter((date) => year === 'ALL' || date.startsWith(year)).sort().at(-1),
    [pnlByDate, year],
  )
  const localFilterPending = Boolean(meta && !serverTradeFilter && !tradeLedger && !fillsError)
  const loading = !currentResult || localFilterPending
  const contracts = useMemo(() => {
    if (!meta) return []
    if (serverFiltered) return meta.contracts
    return meta.contracts.filter(({ expiryDate: day, code }) => {
      if ((expiryFrom && day < expiryFrom) || (expiryTo && day > expiryTo)) return false
      if (serverTradeFilter) return true
      if (!fillsByContract?.get(contractKey(day, code))?.buyPrices.length) return false
      const pnl = pnlByDate?.get(day) ?? 0
      return tradeDays === 'entry' || (tradeDays === 'profit' ? pnl > 0 : pnl < 0)
    })
  }, [meta, serverFiltered, serverTradeFilter, tradeDays, expiryFrom, expiryTo, fillsByContract, pnlByDate])
  const shownDates = new Set(contracts.map((contract) => contract.expiryDate))
  const totals = { profit: 0, loss: 0 }
  for (const date of shownDates) {
    const pnl = pnlByDate?.get(date) ?? 0
    if (pnl > 0) totals.profit += pnl
    else totals.loss += pnl
  }
  const error = currentResult?.error || summaryError

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      loadChartContracts(
        {
          multipleMin,
          multipleMaxInclusive: multipleMax,
          callPut,
          band,
          yearFrom,
          yearTo,
          tradeDays,
          expiryDate: expiryFrom === expiryTo ? expiryFrom : undefined,
          expiryFrom,
          expiryTo,
          limit: tradeDays === 'all' && !expiryFrom ? 600 : 2000,
        },
        controller.signal,
      )
        .then((response) => {
          if (!controller.signal.aborted) setResult({ key: queryKey, response })
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted && !isAbortError(reason)) {
            setResult({ key: queryKey, error: reason instanceof Error ? reason.message : '계약 조회 실패' })
          }
        })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [multipleMin, multipleMax, callPut, band, yearFrom, yearTo, tradeDays, expiryFrom, expiryTo, queryKey])

  function chooseYear(nextYear: string) {
    setYear(nextYear)
    if (expiryPeriod && nextYear !== 'ALL' &&
      (!expiryPeriod.from.startsWith(nextYear) || !expiryPeriod.to.startsWith(nextYear))) setExpiryPeriod(null)
  }

  function chooseExpiryPeriod(period: ExpiryPeriod | null) {
    setExpiryPeriod(period)
    if (!period || year === 'ALL') return
    const firstYear = period.from.slice(0, 4)
    const lastYear = period.to.slice(0, 4)
    setYear(firstYear === lastYear ? firstYear : 'ALL')
  }

  function toggleMa(period: MaPeriod) {
    setEnabledMas((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  return (
    <section className="multiple-charts-page">
      {error && <div className="error-banner" role="alert">{error}</div>}
      {fillsError && <div className="error-banner" role="alert">{fillsError}</div>}

      <ExpiryDateFilter
        value={expiryPeriod}
        dates={summary?.band === band ? summary.expiryDates : undefined}
        latestDate={latestCalendarDate}
        year={year}
        key={year}
        onChange={chooseExpiryPeriod}
      />
      <div className="multiple-controls">
        <MultipleRangeFilter limits={limits} onChange={setLimits} />
        <div className="control-group">
          <span>가격대(기준)</span>
          <div className="segmented">
            <button
              className={band === 'low' ? 'active' : ''}
              onClick={() => setBand('low')}
              type="button"
            >
              0.40~1.20 (S5 v0.7)
            </button>
            <button
              className={band === 'premium' ? 'active' : ''}
              onClick={() => setBand('premium')}
              type="button"
            >
              1.00~5.00
            </button>
          </div>
        </div>

        <div className="control-group">
          <span>방향</span>
          <div className="segmented">
            {(['ALL', 'CALL', 'PUT'] as CallPutFilter[]).map((value) => (
              <button
                className={callPut === value ? 'active' : ''}
                key={value}
                onClick={() => setCallPut(value)}
                type="button"
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <span>연도</span>
          <div className="segmented wrap">
            <button
              className={year === 'ALL' ? 'active' : ''}
              onClick={() => chooseYear('ALL')}
              type="button"
            >
              전체
            </button>
            {(summary?.years ?? []).map((value) => (
              <button
                className={year === value ? 'active' : ''}
                key={value}
                onClick={() => chooseYear(value)}
                type="button"
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        <label className="control-group multiple-trade-day-filter">
          <span>거래일</span>
          <select value={tradeDays} onChange={(event) => setTradeDays(event.target.value as MultipleTradeDays)}>
            {Object.entries(TRADE_DAY_LABELS).map(([value, label]) =>
              <option key={value} value={value}>{label}</option>,
            )}
          </select>
        </label>
      </div>

      <div className="multiple-week-options">
        <label className="gap-toggle">
          <input
            checked={fullSeries}
            onChange={(event) => setFullSeries(event.target.checked)}
            type="checkbox"
          />
          <span>상장일부터 전체 보기</span>
        </label>
        <small>만기일 가격을 기준으로 전일 종가와 다음 날 시가를 이어 붙입니다. 반대편과 매수가는 S1 기록을 사용합니다.</small>
      </div>

      <MaLegend enabledMas={enabledMas} onToggle={toggleMa} />

      <div className="multiple-summary-line">
        {loading ? (
          <span>불러오는 중…</span>
        ) : meta ? (
          <span>
            {expiryPeriod && `${formatDate(expiryPeriod.from)}~${formatDate(expiryPeriod.to)} · `}{multipleMin}~{multipleMax}배 ·{' '}
            <strong>{(serverFiltered ? meta.contractCount : contracts.length).toLocaleString()}</strong>개 계약 ·{' '}
            <strong>{(serverFiltered ? meta.expiryDayCount : shownDates.size).toLocaleString()}</strong>개 만기일
            {meta.truncated ? ` · 최근 ${contracts.length}개만 표시` : ''}
          </span>
        ) : (
          <span>조건을 선택하세요.</span>
        )}
        {summary ? <small>{summary.bandLabel}</small> : null}
      </div>
      {pnlByDate && contracts.some(({ expiryDate }) => pnlByDate.has(expiryDate)) && (
        <div className="multiple-trade-pnl">
          <TradePnl title="수익 합계" pnl={totals.profit} />
          <TradePnl title="손실 합계" pnl={totals.loss} />
          <small>표시된 만기일 · {TRADE_STRATEGY} · 수수료 반영</small>
        </div>
      )}

      <div className="multiple-chart-grid">
        {contracts.map((contract) => (
          <ContractCard
            contract={contract}
            enabledMas={enabledMas}
            fillsByContract={fillsByContract}
            dayPnl={pnlByDate?.get(contract.expiryDate)}
            fullSeries={fullSeries}
            key={contractKey(contract.expiryDate, contract.code)}
          />
        ))}
        {!loading && contracts.length === 0 ? (
          <div className="multiple-card-placeholder empty">
            {expiryPeriod ? '선택한 기간에 현재 조건과 맞는 계약이 없습니다.' : '조건에 맞는 계약이 없습니다.'}
          </div>
        ) : null}
      </div>

    </section>
  )
}
