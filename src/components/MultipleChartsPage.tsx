import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  ColorType,
  createChart,
  LineSeries,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import {
  fetchBars,
  fetchMultipleChartsContracts,
  fetchMultipleChartsSummary,
} from '../api'
import {
  MA_CONFIG,
  MA_PERIODS,
  OptionChart,
  type MaPeriod,
} from './OptionChart'
import type {
  MultipleChartContract,
  MultipleChartsSummaryResponse,
  OptionBar,
} from '../types'

type Band = 'low' | 'premium'
type Mode = 'union' | 'exact'
type CallPutFilter = 'ALL' | 'CALL' | 'PUT'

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
  return String(time)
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

function movingAverage(bars: OptionBar[], period: number) {
  let sum = 0
  return bars.flatMap((bar, index) => {
    sum += bar.close
    if (index >= period) sum -= bars[index - period].close
    if (index < period - 1) return []
    return [{ time: bar.time as UTCTimestamp, value: sum / period }]
  })
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

const barsCache = new Map<string, OptionBar[]>()

async function loadBars(
  date: string,
  code: string,
  signal?: AbortSignal,
): Promise<OptionBar[]> {
  const key = `${date}:${code}`
  const cached = barsCache.get(key)
  if (cached) return cached
  const response = await fetchBars(date, code, 'day', signal, true)
  barsCache.set(key, response.bars)
  return response.bars
}

interface CompactChartProps {
  bars: OptionBar[]
  enabledMas: Set<MaPeriod>
  entryPrice: number | null
}

function CompactChart({ bars, enabledMas, entryPrice }: CompactChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container || bars.length === 0) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 200,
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
        tickMarkFormatter: (time: Time) => kstTimeLabel(time),
      },
      handleScroll: false,
      handleScale: false,
      localization: {
        priceFormatter: (price: number) => price.toFixed(2),
        timeFormatter: (time: Time) => kstTimeLabel(time),
      },
    })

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

    if (entryPrice != null && entryPrice > 0) {
      candleSeries.createPriceLine({
        price: entryPrice,
        color: '#0f766e',
        lineWidth: 1,
        axisLabelVisible: true,
        title: '진입',
      })
    }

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
      series.setData(movingAverage(bars, period))
    }

    chart.timeScale().fitContent()
    const observer = new ResizeObserver(([entry]) => {
      chart.applyOptions({ width: entry.contentRect.width })
      chart.timeScale().fitContent()
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [bars, enabledMas, entryPrice])

  return <div className="multiple-mini-chart" ref={containerRef} />
}

interface ContractCardProps {
  contract: MultipleChartContract
  enabledMas: Set<MaPeriod>
  onOpen: (contract: MultipleChartContract) => void
}

function ContractCard({ contract, enabledMas, onOpen }: ContractCardProps) {
  const cardRef = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  const [bars, setBars] = useState<OptionBar[] | null>(null)
  const [error, setError] = useState('')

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

  useEffect(() => {
    if (!visible) return
    const controller = new AbortController()
    loadBars(contract.expiryDate, contract.code, controller.signal)
      .then((loaded) => setBars(loaded))
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '분봉 조회 실패')
        }
      })
    return () => controller.abort()
  }, [visible, contract.expiryDate, contract.code])

  return (
    <button
      className="multiple-contract-card"
      onClick={() => onOpen(contract)}
      ref={cardRef}
      type="button"
    >
      <div className="multiple-card-head">
        <div>
          <strong>{formatDate(contract.expiryDate)}</strong>
          <span className={`cp-tag ${contract.callPut.toLowerCase()}`}>
            {contract.callPut}
          </span>
        </div>
        <div className="multiple-card-metric">
          <span>{contract.maxMultiple.toFixed(1)}×</span>
          <small>행사가 {contract.strike ?? '—'}</small>
        </div>
      </div>
      <div className="multiple-card-chart">
        {error ? (
          <div className="multiple-card-placeholder">{error}</div>
        ) : bars && bars.length ? (
          <CompactChart
            bars={bars}
            enabledMas={enabledMas}
            entryPrice={contract.firstEligibleLow}
          />
        ) : (
          <div className="multiple-card-placeholder">
            {visible ? '분봉 로딩 중…' : '스크롤하면 표시'}
          </div>
        )}
      </div>
      <div className="multiple-card-foot">
        <span>진입 {formatMinute(contract.firstEligibleTime)}</span>
        <span>2배 {formatMinute(contract.target2xTime)}</span>
        <span>최고 {formatMinute(contract.maxMultipleTime)}</span>
      </div>
    </button>
  )
}

interface DetailModalProps {
  contract: MultipleChartContract
  onClose: () => void
}

function DetailModal({ contract, onClose }: DetailModalProps) {
  const [bars, setBars] = useState<OptionBar[] | null>(null)
  const [error, setError] = useState('')
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set<MaPeriod>([5, 20, 60]),
  )

  useEffect(() => {
    const controller = new AbortController()
    loadBars(contract.expiryDate, contract.code, controller.signal)
      .then((loaded) => setBars(loaded))
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '분봉 조회 실패')
        }
      })
    return () => controller.abort()
  }, [contract.expiryDate, contract.code])

  function toggleMa(period: MaPeriod) {
    setEnabledMas((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  const priceLines = useMemo(() => {
    if (contract.firstEligibleLow == null) return []
    return [
      {
        price: contract.firstEligibleLow,
        color: '#0f766e',
        title: '진입가',
      },
    ]
  }, [contract.firstEligibleLow])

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
      >
        <div className="multiple-modal-head">
          <div>
            <h3>{contract.name}</h3>
            <p>
              {formatDate(contract.expiryDate)} · {contract.callPut} · 행사가{' '}
              {contract.strike ?? '—'} · 최대 {contract.maxMultiple.toFixed(2)}×
            </p>
          </div>
          <button onClick={onClose} type="button">
            닫기
          </button>
        </div>
        <div className="ma-controls">
          <span>이동평균</span>
          {MA_PERIODS.map((period) => (
            <button
              className={enabledMas.has(period) ? `ma-${period} active` : ''}
              key={period}
              onClick={() => toggleMa(period)}
              type="button"
            >
              MA {period}
            </button>
          ))}
        </div>
        <div className="multiple-modal-chart">
          {error ? (
            <div className="multiple-card-placeholder">{error}</div>
          ) : bars && bars.length ? (
            <OptionChart
              bars={bars}
              enabledMas={enabledMas}
              priceLines={priceLines}
              showViewportControls
            />
          ) : (
            <div className="multiple-card-placeholder">분봉 로딩 중…</div>
          )}
        </div>
      </div>
    </div>
  )
}

const DEFAULT_RUNGS = [2, 3, 5, 10]

export function MultipleChartsPage() {
  const [band, setBand] = useState<Band>('low')
  const [summary, setSummary] = useState<MultipleChartsSummaryResponse | null>(
    null,
  )
  const [multiple, setMultiple] = useState(10)
  const [customMultiple, setCustomMultiple] = useState('')
  const [mode, setMode] = useState<Mode>('union')
  const [callPut, setCallPut] = useState<CallPutFilter>('ALL')
  const [year, setYear] = useState<string>('ALL')
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set<MaPeriod>([5, 20, 60]),
  )
  const [contracts, setContracts] = useState<MultipleChartContract[]>([])
  const [meta, setMeta] = useState<{
    contractCount: number
    expiryDayCount: number
    truncated: boolean
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<MultipleChartContract | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchMultipleChartsSummary(band, controller.signal)
      .then((response) => setSummary(response))
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '요약 조회 실패')
        }
      })
    return () => controller.abort()
  }, [band])

  const upperExclusive = useMemo(() => {
    if (mode !== 'exact') return null
    const rungs = summary?.standardRungs ?? []
    const match = rungs.find((rung) => Math.abs(rung.multiple - multiple) < 1e-6)
    if (match) return match.upperExclusive
    // 자유 배수의 정확 구간은 다음 정수 배수 바로 아래로 근사한다.
    return multiple + 1
  }, [mode, multiple, summary])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    fetchMultipleChartsContracts(
      {
        multipleMin: multiple,
        multipleMax: upperExclusive ?? undefined,
        callPut,
        band,
        yearFrom: year === 'ALL' ? null : year,
        yearTo: year === 'ALL' ? null : year,
        limit: 600,
      },
      controller.signal,
    )
      .then((response) => {
        setContracts(response.contracts)
        setMeta({
          contractCount: response.contractCount,
          expiryDayCount: response.expiryDayCount,
          truncated: response.truncated,
        })
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '계약 조회 실패')
          setContracts([])
          setMeta(null)
        }
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [multiple, upperExclusive, callPut, band, year])

  function toggleMa(period: MaPeriod) {
    setEnabledMas((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  function applyCustomMultiple() {
    const value = Number(customMultiple)
    if (Number.isFinite(value) && value >= 1) {
      setMultiple(value)
    }
  }

  const rungStats = summary?.standardRungs ?? []

  return (
    <section className="multiple-charts-page">
      <div className="error-banner" hidden={!error}>
        {error}
      </div>

      <div className="multiple-controls">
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
          <span>배수(이상)</span>
          <div className="segmented wrap">
            {DEFAULT_RUNGS.map((rung) => {
              const stat = rungStats.find(
                (item) => Math.abs(item.multiple - rung) < 1e-6,
              )
              const count =
                mode === 'exact'
                  ? stat?.exactContractCount
                  : stat?.unionContractCount
              return (
                <button
                  className={
                    Math.abs(multiple - rung) < 1e-6 ? 'active' : ''
                  }
                  key={rung}
                  onClick={() => setMultiple(rung)}
                  type="button"
                >
                  {rung}×{count != null ? ` (${count})` : ''}
                </button>
              )
            })}
          </div>
        </div>

        <div className="control-group">
          <span>자유 배수</span>
          <div className="custom-multiple">
            <input
              inputMode="decimal"
              onChange={(event) => setCustomMultiple(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') applyCustomMultiple()
              }}
              placeholder="예: 6, 7"
              value={customMultiple}
            />
            <button onClick={applyCustomMultiple} type="button">
              적용
            </button>
          </div>
        </div>

        <div className="control-group">
          <span>집합</span>
          <div className="segmented">
            <button
              className={mode === 'union' ? 'active' : ''}
              onClick={() => setMode('union')}
              type="button"
            >
              이상(합집합)
            </button>
            <button
              className={mode === 'exact' ? 'active' : ''}
              onClick={() => setMode('exact')}
              type="button"
            >
              정확히(차집합)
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
            {mode === 'union' ? '이상' : '정확'} {multiple}× ·{' '}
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
            key={`${contract.expiryDate}:${contract.code}`}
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
        <DetailModal contract={selected} onClose={() => setSelected(null)} />
      ) : null}
    </section>
  )
}
