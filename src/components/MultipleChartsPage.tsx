import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  CandlestickSeries,
  ColorType,
  createSeriesMarkers,
  LineStyle,
  LineSeries,
  type Time,
  type UTCTimestamp,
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
  MultipleChartContract,
  MultipleChartsContractsResponse,
  MultipleChartsSummaryResponse,
  OptionBar,
  S1ChartPair,
} from '../types'
import { attachCandleTooltip } from '../candleTooltip'
import { createExpiryChart } from '../expiryTimeScale'
import { findP0Observation, movingAverage } from '../optionIndicators'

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

function priorDayToExpiryBars(bars: OptionBar[], expiryDate: string) {
  let priorDate = ''
  for (const { tradingDate } of bars) {
    if (tradingDate && tradingDate < expiryDate && tradingDate > priorDate) priorDate = tradingDate
  }
  return bars.filter((bar) =>
    bar.tradingDate && bar.tradingDate >= (priorDate || expiryDate) && bar.tradingDate <= expiryDate,
  )
}

function formatDate(value: string) {
  if (value.length !== 8) return value
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function formatMinute(minute: number | null) {
  if (minute == null) return '—'
  const text = String(minute).padStart(4, '0')
  return `${text.slice(0, 2)}:${text.slice(2)}`
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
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

interface CompactChartProps {
  bars: OptionBar[]
  maBars: OptionBar[]
  enabledMas: Set<MaPeriod>
  p0: number | null
  buyPrices: number[]
  opposite?: S1ChartPair
  halfBar?: OptionBar
  height: number
  expiryDate: string
}

function CompactChart({
  bars,
  maBars,
  enabledMas,
  p0,
  buyPrices,
  opposite,
  halfBar,
  height,
  expiryDate,
}: CompactChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || bars.length === 0) return

    const dayStarts = new Set<number>()
    let previousDay = ''
    for (const bar of bars) {
      const day = KST_DAY_FORMATTER.format(new Date(bar.time * 1000))
      if (day !== previousDay) dayStarts.add(bar.time)
      previousDay = day
    }
    const chart = createExpiryChart(container, {
      width: container.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#64748b',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.12)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.16)' },
      },
      rightPriceScale: { borderColor: '#e2e8f0' },
      timeScale: {
        borderColor: '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
        allowBoldLabels: true,
        tickMarkFormatter: (time: Time) => {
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

    const realBars = bars.filter((bar) => !bar.synthetic)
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
      realBars.map((bar) => ({
        time: bar.time as UTCTimestamp,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })),
    )
    const barsByTime = new Map(realBars.map((bar) => [bar.time, bar]))
    const detachTooltip = attachCandleTooltip(chart, container, () => barsByTime)

    if (p0 != null) {
      candleSeries.createPriceLine({
        price: p0,
        color: P0_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: 'P0',
      })
    }
    for (const [index, price] of buyPrices.entries()) {
      candleSeries.createPriceLine({
        price,
        color: BUY_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.LargeDashed,
        axisLabelVisible: index === 0 && price !== p0,
        title: '매수가',
      })
    }
    if (opposite) {
      candleSeries.createPriceLine({
        price: opposite.p0 / 2,
        color: HALF_COLOR,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '0.5×P0',
      })
      if (halfBar) {
        createSeriesMarkers(candleSeries, [{
          time: halfBar.time as UTCTimestamp,
          position: 'aboveBar',
          shape: 'arrowDown',
          color: HALF_COLOR,
          text: '반토막 ' + formatMinute(halfBar.sortKey) + ' · ' + halfBar.close.toFixed(2),
        }])
      }
    }

    // Warm up moving averages with the full adjusted series before clipping.
    const displayStart = bars[0]?.time ?? 0
    const displayEnd = bars[bars.length - 1]?.time ?? 0
    for (const period of MA_PERIODS) {
      if (!enabledMas.has(period)) continue
      const config = MA_CONFIG[period]
      const series = chart.addSeries(LineSeries, {
        color: config.color,
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      })
      series.setData(
        movingAverage(maBars, period)
          .filter(({ time }) => time >= displayStart && time <= displayEnd)
          .map((point) => ({ ...point, time: point.time as UTCTimestamp })),
      )
    }

    chart.timeScale().fitContent()
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
      chart.timeScale().fitContent()
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      detachTooltip()
      chart.remove()
    }
  }, [bars, maBars, enabledMas, p0, buyPrices, opposite, halfBar, height, expiryDate])

  return <div className="multiple-mini-chart" ref={containerRef} style={{ height }} />
}

interface ContractFills {
  p0: number | null
  buyPrices: number[]
  opposite: S1ChartPair | null
}

const P0_COLOR = '#1d4ed8'
const BUY_COLOR = '#b91c1c'
const HALF_COLOR = '#b45309'
const NO_BUY_PRICES: number[] = []

function contractKey(date: string, code: string) {
  return date + ':' + code.replace(/^KR4/, '')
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
  fills: ContractFills | null | undefined
  fullSeries: boolean
}

function ExpiryContractChart({
  bars,
  expiryDate,
  recordedP0,
  buyPrices = NO_BUY_PRICES,
  showNoFills,
  opposite,
  fullSeries,
  enabledMas,
  height = 320,
}: {
  bars: OptionBar[]
  expiryDate: string
  recordedP0?: number | null
  buyPrices?: number[]
  showNoFills?: boolean
  opposite?: S1ChartPair
  fullSeries: boolean
  enabledMas: Set<MaPeriod>
  height?: number
}) {
  const adjusted = useMemo(() => gapAdjustBars(bars), [bars])
  const shownBars = useMemo(
    () => fullSeries ? adjusted : priorDayToExpiryBars(adjusted, expiryDate),
    [adjusted, expiryDate, fullSeries],
  )
  const p0 = useMemo(() => {
    if (recordedP0 != null) return recordedP0
    const expiryBars = bars.filter((bar) => bar.tradingDate === expiryDate && bar.volume > 0)
    return findP0Observation(expiryBars)?.price ?? null
  }, [bars, expiryDate, recordedP0])
  const halfMinute = opposite?.halfMinute
  const halfBar = halfMinute == null ? undefined : bars.find((bar) =>
    bar.tradingDate === expiryDate && bar.sortKey === halfMinute && !bar.synthetic && bar.volume > 0,
  )

  if (shownBars.length === 0) {
    return <div className="multiple-card-placeholder">표시할 분봉이 없습니다.</div>
  }

  return (
    <div className="multiple-card-chart">
      <div className="multiple-price-levels">
        <span style={{ color: P0_COLOR }}>P0 {p0?.toFixed(2) ?? '—'}</span>
        {opposite && (
          <span style={{ color: HALF_COLOR }}>
            0.5×P0 {(opposite.p0 / 2).toFixed(3)} · {halfMinute == null
              ? '반토막 없음'
              : '반토막 ' + formatMinute(halfMinute)}
            {halfBar && ' · 종가 ' + halfBar.close.toFixed(2)}
          </span>
        )}
        {buyPrices.length > 0 ? (
          <span style={{ color: BUY_COLOR }}>매수가 {buyPrices.map((price) => price.toFixed(2)).join(' · ')}</span>
        ) : showNoFills ? (
          <span>S1 매수 기록 없음</span>
        ) : null}
      </div>
      <CompactChart
        bars={shownBars}
        maBars={adjusted}
        enabledMas={enabledMas}
        p0={p0}
        buyPrices={buyPrices}
        opposite={opposite}
        halfBar={halfBar}
        height={height}
        expiryDate={expiryDate}
      />
    </div>
  )
}

function OppositeContractChart({
  expiryDate,
  callPut,
  opposite,
  fullSeries,
  enabledMas,
  height,
}: {
  expiryDate: string
  callPut: 'CALL' | 'PUT'
  opposite: S1ChartPair
  fullSeries: boolean
  enabledMas: Set<MaPeriod>
  height: number
}) {
  const { bars, error } = useSeriesBars(expiryDate, opposite.code, true)

  return (
    <div className="multiple-chart-panel multiple-opposite-panel">
      <div className="multiple-chart-panel-label">S1 반대편 · {callPut} · {opposite.code}</div>
      {error || !bars ? (
        <div className="multiple-card-placeholder">{error || '반대편 분봉 로딩 중…'}</div>
      ) : (
        <ExpiryContractChart
          bars={bars}
          expiryDate={expiryDate}
          recordedP0={opposite.p0}
          opposite={opposite}
          enabledMas={enabledMas}
          fullSeries={fullSeries}
          height={height}
        />
      )}
    </div>
  )
}

function ContractCharts({
  contract,
  fills,
  fullSeries,
  enabledMas,
  visible,
  height = 320,
}: ContractChartProps & { enabledMas: Set<MaPeriod>; visible: boolean; height?: number }) {
  const { expiryDate, code } = contract
  const { bars, error } = useSeriesBars(expiryDate, code, visible)
  const opposite = fills?.opposite ?? contract.s1Pair

  return (
    <div className={opposite && visible ? 'multiple-chart-pair has-opposite' : 'multiple-chart-pair'}>
      <div className="multiple-chart-panel">
        {opposite && <div className="multiple-chart-panel-label">선택 종목 · {contract.callPut} · {code}</div>}
        {error || !bars ? (
          <div className="multiple-card-placeholder">
            {error || (visible ? '분봉 로딩 중…' : '스크롤하면 표시')}
          </div>
        ) : (
          <ExpiryContractChart
            bars={bars}
            expiryDate={expiryDate}
            recordedP0={fills?.p0 ?? opposite?.ownP0}
            buyPrices={fills?.buyPrices}
            showNoFills={fills !== undefined}
            enabledMas={enabledMas}
            fullSeries={fullSeries}
            height={height}
          />
        )}
      </div>
      {visible && opposite && (
        <OppositeContractChart
          key={opposite.code}
          expiryDate={expiryDate}
          callPut={contract.callPut === 'CALL' ? 'PUT' : 'CALL'}
          opposite={opposite}
          fullSeries={fullSeries}
          enabledMas={enabledMas}
          height={height}
        />
      )}
      {visible && !opposite && fills !== undefined && (
        <small className="multiple-pair-status">{contract.s1Pair === undefined
          ? 'S1 후보 기록을 확인할 수 없습니다.'
          : 'S1 반대편 짝 기록 없음'}</small>
      )}
    </div>
  )
}

function ContractCard({
  contract,
  fills,
  fullSeries,
  enabledMas,
  onOpen,
}: ContractChartProps & {
  enabledMas: Set<MaPeriod>
  onOpen: (contract: MultipleChartContract) => void
}) {
  const cardRef = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = cardRef.current
    if (!node || visible) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '300px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [visible])

  const date = formatDate(contract.expiryDate)
  return (
    <button
      className="multiple-contract-card"
      onClick={() => onOpen(contract)}
      ref={cardRef}
      type="button"
    >
      <div className="multiple-card-head">
        <div>
          <time className="multiple-expiry-date" dateTime={date}>{date}</time>
          <span className={'cp-tag ' + contract.callPut.toLowerCase()}>{contract.callPut}</span>
        </div>
        <div className="multiple-card-metric">
          <span>{contract.maxMultiple.toFixed(1)}×</span>
          <small>행사가 {contract.strike ?? '—'}</small>
        </div>
      </div>
      <ContractCharts
        contract={contract}
        fills={fills}
        enabledMas={enabledMas}
        fullSeries={fullSeries}
        visible={visible}
      />
      <div className="multiple-card-foot">
        <span>탐색 기준 {formatMinute(contract.firstEligibleTime)}</span>
        <span>2배 {formatMinute(contract.target2xTime)}</span>
        <span>최고 {formatMinute(contract.maxMultipleTime)}</span>
      </div>
    </button>
  )
}

function DetailModal({
  contract,
  fills,
  fullSeries,
  onClose,
}: ContractChartProps & { onClose: () => void }) {
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set<MaPeriod>([5, 20, 60]),
  )

  function toggleMa(period: MaPeriod) {
    setEnabledMas((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  const date = formatDate(contract.expiryDate)
  return (
    <div
      className="multiple-modal-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="multiple-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="multiple-modal-title"
      >
        <div className="multiple-modal-head">
          <div>
            <h3 id="multiple-modal-title">{contract.name}</h3>
            <p>
              <time className="multiple-expiry-date" dateTime={date}>{date}</time> · {contract.callPut} · 행사가{' '}
              {contract.strike ?? '—'} · 최대 {contract.maxMultiple.toFixed(2)}×
            </p>
          </div>
          <button onClick={onClose} type="button">닫기</button>
        </div>
        <div className="ma-controls">
          <span>이동평균</span>
          {MA_PERIODS.map((period) => (
            <button
              className={enabledMas.has(period) ? 'ma-' + period + ' active' : ''}
              key={period}
              onClick={() => toggleMa(period)}
              type="button"
            >
              MA {period}
            </button>
          ))}
        </div>
        <div className="multiple-modal-chart">
          <ContractCharts
            contract={contract}
            fills={fills}
            enabledMas={enabledMas}
            fullSeries={fullSeries}
            visible
            height={440}
          />
        </div>
      </div>
    </div>
  )
}

type MultipleRange = { min: number; max: number }
type MultipleRangeLimits = { [Bound in keyof MultipleRange]: number | null }
const DEFAULT_MULTIPLE_RANGE: MultipleRange = { min: 1.5, max: 6 }
const MULTIPLE_SLIDER_STEPS = 1000
const MULTIPLE_RANGE_LABEL = { min: '최소', max: '최대' }
const MULTIPLE_RANGE_BOUNDS = ['min', 'max'] as const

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

export function MultipleChartsPage() {
  const [band, setBand] = useState<Band>('low')
  const [fullSeries, setFullSeries] = useState(false)
  const [summary, setSummary] = useState<MultipleChartsSummaryResponse | null>(
    null,
  )
  const [limits, setLimits] = useState<MultipleRangeLimits>(DEFAULT_MULTIPLE_RANGE)
  const [callPut, setCallPut] = useState<CallPutFilter>('ALL')
  const [year, setYear] = useState<string>('ALL')
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set<MaPeriod>([5, 20, 60]),
  )
  const [result, setResult] = useState<{
    key: string
    response?: MultipleChartsContractsResponse
    error?: string
  } | null>(null)
  const [summaryError, setSummaryError] = useState('')
  const [selected, setSelected] = useState<MultipleChartContract | null>(null)
  const [fillsByContract, setFillsByContract] = useState<Map<string, ContractFills> | null>(null)
  const [fillsError, setFillsError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    // All S1 target multiples share the same entry ledger.
    fetchStrategyTradeRecords('S1-v0.2', false, controller.signal)
      .then(({ records }) => {
        if (controller.signal.aborted) return
        const fills = new Map<string, ContractFills>()
        for (const record of records) {
          const key = contractKey(record.date, record.code)
          const previous = fills.get(key)
          const prices = record.trades.filter((trade) => trade.side === 'BUY').map((trade) => trade.price)
          const signal = record.pairSignal
          fills.set(key, {
            p0: signal?.ownP0 ?? previous?.p0 ?? null,
            buyPrices: [...new Set([...(previous?.buyPrices ?? []), ...prices])],
            opposite: signal
              ? { code: signal.code, ownP0: signal.ownP0, p0: signal.p0, halfMinute: signal.minute }
              : previous?.opposite ?? null,
          })
        }
        setFillsByContract(fills)
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted && !isAbortError(reason)) {
          setFillsError('S1 매수가 기록을 불러오지 못했습니다.')
        }
      })
    return () => controller.abort()
  }, [])

  function fillsFor(contract: MultipleChartContract) {
    return fillsByContract ? fillsByContract.get(contractKey(contract.expiryDate, contract.code)) ?? null : undefined
  }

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
  const queryKey = [band, callPut, year, multipleMin, multipleMax].join(':')
  const loading = result?.key !== queryKey
  const meta = result?.response
  const contracts = meta?.contracts ?? []
  const error = (!loading && result?.error) || summaryError

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      fetchMultipleChartsContracts(
        {
          multipleMin,
          multipleMaxInclusive: multipleMax,
          callPut,
          band,
          yearFrom: year === 'ALL' ? null : year,
          yearTo: year === 'ALL' ? null : year,
          limit: 600,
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
  }, [multipleMin, multipleMax, callPut, band, year, queryKey])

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
              onClick={() => setYear('ALL')}
              type="button"
            >
              전체
            </button>
            {(summary?.years ?? []).map((value) => (
              <button
                className={year === value ? 'active' : ''}
                key={value}
                onClick={() => setYear(value)}
                type="button"
              >
                {value}
              </button>
            ))}
          </div>
        </div>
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

      <div className="multiple-ma-legend">
        <span>이동평균(분)</span>
        {MA_PERIODS.map((period) => (
          <button
            className={enabledMas.has(period) ? `ma-${period} active` : ''}
            key={period}
            onClick={() => toggleMa(period)}
            type="button"
          >
            <i style={{ background: MA_CONFIG[period].color }} />
            MA {period}
          </button>
        ))}
      </div>

      <div className="multiple-summary-line">
        {loading ? (
          <span>불러오는 중…</span>
        ) : meta ? (
          <span>
            {multipleMin}~{multipleMax}배 ·{' '}
            <strong>{meta.contractCount.toLocaleString()}</strong>개 계약 ·{' '}
            <strong>{meta.expiryDayCount.toLocaleString()}</strong>개 만기일
            {meta.truncated ? ` · 최근 ${contracts.length}개만 표시` : ''}
          </span>
        ) : (
          <span>조건을 선택하세요.</span>
        )}
        {summary ? <small>{summary.bandLabel}</small> : null}
      </div>

      <div className="multiple-chart-grid">
        {contracts.map((contract) => (
          <ContractCard
            contract={contract}
            enabledMas={enabledMas}
            fills={fillsFor(contract)}
            fullSeries={fullSeries}
            key={contractKey(contract.expiryDate, contract.code)}
            onOpen={setSelected}
          />
        ))}
        {!loading && contracts.length === 0 ? (
          <div className="multiple-card-placeholder empty">
            조건에 맞는 계약이 없습니다.
          </div>
        ) : null}
      </div>

      {selected ? (
        <DetailModal
          contract={selected}
          fills={fillsFor(selected)}
          fullSeries={fullSeries}
          key={contractKey(selected.expiryDate, selected.code)}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </section>
  )
}
