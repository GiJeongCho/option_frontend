import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { fetchBars, fetchStrategyTradeRecords } from '../api'
import type {
  OptionBar,
  StrategyChartLevel,
  StrategyTrade,
  StrategyTradeRecordsResponse,
} from '../types'
import {
  OptionChart,
  type MaPeriod,
  type OptionChartMarker,
  type OptionChartPriceLine,
} from './OptionChart'

function money(value: number, withSign = false) {
  const sign = withSign && value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('ko-KR')}원`
}

function dateLabel(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function minuteLabel(value: number) {
  return `${String(Math.floor(value / 100)).padStart(2, '0')}:${String(
    value % 100,
  ).padStart(2, '0')}`
}

function tradeLabel(trade: StrategyTrade) {
  if (
    trade.side === 'EXPIRE' &&
    trade.reason === 'NO_09_30_LIQUIDITY_ZERO'
  ) {
    return '09:30 무유동성 0원 청산'
  }
  if (trade.side === 'EXPIRE') return '만기 잔량 0원'
  const stage = trade.stage > 0 ? ` ${trade.stage}차` : ''
  return `${trade.side}${stage} ${trade.quantity}계약 @ ${trade.price.toFixed(2)}`
}

function reasonLabel(value: string) {
  if (value === 'NO_09_30_LIQUIDITY_ZERO') {
    return '09:30 실제 거래 없음 · 보수적 0원 청산'
  }
  if (value === 'NO_1_5X_09_30_EXIT') {
    return '09:30 1.5배 미확인 전량청산'
  }
  if (value === 'TARGET_10X_ALL') {
    return 'P0 기준 10배 전량청산'
  }
  if (value === 'UNFILLED_ZERO_VALUE') {
    return '장 종료 미체결 잔량 0원 평가'
  }
  if (value === 'TIME') {
    return '15:15 시간청산'
  }
  return value
}

const STRATEGY_LEVEL_COLORS: Record<StrategyChartLevel['key'], string> = {
  P0: '#f3c969',
  CONFIRM_1_5X: '#40dfc5',
  DECAY_HALF: '#ffad66',
  DECAY_FINAL: '#ff667d',
  TARGET_EV: '#c084fc',
  TARGET_2X: '#79d69f',
  TARGET_5X: '#56b4e9',
  TARGET_10X: '#a78bfa',
}

function branchLabel(value: string) {
  if (value === 'EARLY_CONFIRMED') return '09:30 이전 1.5배 확인'
  if (value === 'EARLY_FAILED') return '09:30 미확인'
  if (value === 'LATE_REENTRY') return '실패대금 지연 재진입'
  return value
}

export interface StrategyTradeSelection {
  requestId: number
  strategy: string
  date: string
  code?: string
  campaign?: number
}

interface StrategyTradeInspectorProps {
  selection?: StrategyTradeSelection | null
}

export function StrategyTradeInspector({
  selection = null,
}: StrategyTradeInspectorProps) {
  const [strategy, setStrategy] = useState('S4-v0.2')
  const [lossesOnly, setLossesOnly] = useState(true)
  const [data, setData] =
    useState<StrategyTradeRecordsResponse | null>(null)
  const [selectedRecordId, setSelectedRecordId] = useState('')
  const [bars, setBars] = useState<OptionBar[]>([])
  const [selectedMarkerId, setSelectedMarkerId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const sectionRef = useRef<HTMLElement>(null)
  const chartRef = useRef<HTMLDivElement>(null)
  const enabledMas = useMemo<Set<MaPeriod>>(() => new Set([5, 20]), [])

  useEffect(() => {
    if (!selection) return
    // 계좌곡선·손실표에서 요청한 전략의 손실 거래로 전환한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setStrategy(selection.strategy)
    // oxlint-disable-next-line react/set-state-in-effect
    setLossesOnly(true)
    sectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }, [selection])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    // 전략 변경 직후 새 조회 상태를 표시한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedRecordId('')
    setError('')
    fetchStrategyTradeRecords(strategy, lossesOnly, controller.signal)
      .then((response) => {
        if (!active) return
        setData(response)
        setSelectedRecordId((current) =>
          response.records.some((record) => record.id === current)
            ? current
            : (response.records[0]?.id ?? ''),
        )
      })
      .catch((reason: unknown) => {
        if (
          active &&
          !(reason instanceof DOMException && reason.name === 'AbortError')
        ) {
          setError(
            reason instanceof Error
              ? reason.message
              : '전략 거래 조회 실패',
          )
          setData(null)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [strategy, lossesOnly])

  useEffect(() => {
    if (!selection || data?.strategyVersion !== selection.strategy) return
    const candidates = data.records.filter(
      (record) =>
        record.date === selection.date &&
        (!selection.code || record.code === selection.code) &&
        (selection.campaign === undefined ||
          record.campaign === selection.campaign),
    )
    const selected = [...candidates].sort(
      (left, right) => left.pnl - right.pnl,
    )[0]
    if (!selected) return
    // 외부에서 클릭한 날짜의 가장 큰 손실 캠페인을 선택한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedRecordId(selected.id)
  }, [data, selection])

  const selectedRecord = useMemo(
    () =>
      data?.records.find((record) => record.id === selectedRecordId) ??
      null,
    [data, selectedRecordId],
  )

  useEffect(() => {
    if (!selectedRecord) {
      // 선택이 없으면 이전 차트를 즉시 제거한다.
      // oxlint-disable-next-line react/set-state-in-effect
      setBars([])
      return
    }
    const controller = new AbortController()
    let active = true
    setError('')
    // 종목이 바뀌는 동안 이전 종목의 차트를 노출하지 않는다.
    // oxlint-disable-next-line react/set-state-in-effect
    setBars([])
    fetchBars(
      selectedRecord.date,
      selectedRecord.code,
      'day',
      controller.signal,
      true,
    )
      .then((response) => {
        if (!active) return
        setBars(response.bars)
        setSelectedMarkerId('')
      })
      .catch((reason: unknown) => {
        if (
          active &&
          !(reason instanceof DOMException && reason.name === 'AbortError')
        ) {
          setError(
            reason instanceof Error
              ? reason.message
              : '전략 차트 조회 실패',
          )
          setBars([])
        }
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [selectedRecord])

  const markerDetails = useMemo(() => {
    if (!selectedRecord) return []
    return selectedRecord.trades.flatMap((trade, index) => {
      if (trade.side !== 'BUY' && trade.side !== 'SELL') return []
      const bar = bars.find((item) => item.sortKey === trade.minute)
      if (!bar) return []
      const id = `${selectedRecord.id}:${index}`
      return [
        {
          id,
          trade,
          marker: {
            id,
            time: bar.time,
            side: trade.side,
            text: `${trade.side === 'BUY' ? 'B' : 'S'}${
              trade.stage > 0 ? trade.stage : ''
            } ${trade.quantity}@${trade.price.toFixed(2)}`,
          } satisfies OptionChartMarker,
        },
      ]
    })
  }, [bars, selectedRecord])

  const markers = useMemo(
    () => markerDetails.map((item) => item.marker),
    [markerDetails],
  )
  const decisionBar = useMemo(
    () => bars.find((bar) => bar.sortKey === 910) ?? null,
    [bars],
  )
  const firstBuy = useMemo(
    () =>
      selectedRecord?.trades.find((trade) => trade.side === 'BUY') ??
      null,
    [selectedRecord],
  )
  const chartPriceLines = useMemo(() => {
    const levels = selectedRecord?.strategyContext?.levels ?? []
    const maximumHigh = Math.max(
      0,
      ...bars.filter((bar) => !bar.synthetic).map((bar) => bar.high),
    )
    const upperKeys = new Set<StrategyChartLevel['key']>([
      'TARGET_EV',
      'TARGET_2X',
      'TARGET_5X',
      'TARGET_10X',
    ])
    const result = levels.flatMap((level) => {
      if (
        level.price <= 0 ||
        (upperKeys.has(level.key) &&
          maximumHigh > 0 &&
          level.price > maximumHigh * 1.15)
      ) {
        return []
      }
      return [
        {
          price: level.price,
          color: STRATEGY_LEVEL_COLORS[level.key],
          title: level.label,
        } satisfies OptionChartPriceLine,
      ]
    })
    if (
      selectedRecord?.strategyContext &&
      decisionBar &&
      !decisionBar.synthetic
    ) {
      result.unshift({
        price: decisionBar.open,
        color: '#f8fafc',
        title: '09:10 시가',
      })
    }
    if (selectedRecord?.strategyContext && firstBuy) {
      result.unshift({
        price: firstBuy.price,
        color: '#40dfc5',
        title: `실제 BUY ${minuteLabel(firstBuy.minute)}`,
      })
    }
    return result
  }, [bars, decisionBar, firstBuy, selectedRecord])
  const selectedTrade =
    markerDetails.find((item) => item.id === selectedMarkerId)?.trade ?? null
  const worstRecords = useMemo(
    () =>
      [...(data?.records ?? [])]
        .filter((record) => record.pnl < 0)
        .sort((left, right) => left.pnl - right.pnl)
        .slice(0, 15),
    [data],
  )
  const handleMarkerClick = useCallback((markerId: string) => {
    setSelectedMarkerId(markerId)
  }, [])
  const handleRecordClick = useCallback((recordId: string) => {
    setSelectedRecordId(recordId)
    setSelectedMarkerId('')
    if (window.matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(() => {
        chartRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        })
      })
    }
  }, [])
  const handleWorstRecordClick = useCallback((recordId: string) => {
    setSelectedRecordId(recordId)
    setSelectedMarkerId('')
    requestAnimationFrame(() => {
      chartRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    })
  }, [])

  return (
    <section
      className="strategy-trade-inspector"
      id="strategy-trade-inspector"
      ref={sectionRef}
    >
      <div className="analysis-section-header">
        <div>
          <h3>손실 날짜별 실제 매수·매도 차트</h3>
          <p>
            S3·S4·S5를 포함해 왼쪽 손실 날짜나 계좌곡선의 파란 손실
            막대를 클릭하면 BUY·SELL 체결 위치가 표시됩니다.
          </p>
        </div>
        <div className="strategy-trade-controls">
          <label>
            <span>전략</span>
            <select
              value={strategy}
              onChange={(event) => setStrategy(event.target.value)}
            >
              {(data?.strategies ?? [
                {
                  version: 'S4-v0.2',
                  label: 'S4-v0.2 LSMA 추세 정렬',
                },
              ]).map((item) => (
                <option value={item.version} key={item.version}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="loss-only-toggle">
            <input
              type="checkbox"
              checked={lossesOnly}
              onChange={(event) => setLossesOnly(event.target.checked)}
            />
            손실 거래만
          </label>
        </div>
      </div>

      {data && (
        <div className="strategy-trade-summary">
          <div>
            <small>선택 전략</small>
            <strong>{data.strategyLabel}</strong>
          </div>
          <div>
            <small>거래일 기준 승률</small>
            <strong>{data.summary.winRatePct.toFixed(2)}%</strong>
          </div>
          <div>
            <small>수익 / 손실 / 보합</small>
            <strong>
              {data.summary.profitableDays} / {data.summary.losingDays} /{' '}
              {data.summary.breakEvenDays}일
            </strong>
          </div>
          <div>
            <small>누적 순손익</small>
            <strong
              className={
                data.summary.totalPnl >= 0
                  ? 'pnl-positive'
                  : 'pnl-negative'
              }
            >
              {money(data.summary.totalPnl, true)}
            </strong>
          </div>
        </div>
      )}

      {data && (
        <div className="strategy-version-shortcuts">
          <span>전략별 누적 순손익</span>
          <div>
            {data.strategies.map((item) => (
              <button
                type="button"
                key={item.version}
                className={item.version === strategy ? 'active' : ''}
                onClick={() => {
                  setStrategy(item.version)
                  setLossesOnly(true)
                }}
                aria-label={`${item.version} 누적 순손익 ${money(
                  item.totalPnl,
                  true,
                )}`}
              >
                <span>{item.version}</span>
                <strong
                  className={
                    item.totalPnl >= 0
                      ? 'pnl-positive'
                      : 'pnl-negative'
                  }
                >
                  {money(item.totalPnl, true)}
                </strong>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <div className="analysis-error">{error}</div>}
      <div className="strategy-trade-layout">
        <div className="strategy-trade-list">
          <div className="strategy-trade-list-title">
            <strong>
              {lossesOnly ? '손실 날짜 선택' : '거래 날짜 선택'}
            </strong>
            <span>{loading ? '조회 중' : `${data?.count ?? 0}건`}</span>
          </div>
          {data?.records.map((record) => (
            <button
              type="button"
              key={record.id}
              className={
                record.id === selectedRecordId ? 'selected' : ''
              }
              onClick={() => handleRecordClick(record.id)}
              aria-label={`${dateLabel(record.date)} ${record.callPut} ${money(
                record.pnl,
                true,
              )} 차트 보기`}
            >
              <span>
                {dateLabel(record.date)} · {record.callPut || '옵션'}
              </span>
              <strong>{money(record.pnl, true)}</strong>
              <small>
                {record.trades.filter((trade) => trade.side === 'BUY').length}
                회 매수 · {record.code}
              </small>
            </button>
          ))}
          {!loading && data?.records.length === 0 && (
            <p className="empty-trades">조건에 맞는 거래가 없습니다.</p>
          )}
        </div>

        <div className="strategy-trade-chart" ref={chartRef}>
          {selectedRecord && bars.length > 0 ? (
            <>
              <div className="strategy-trade-chart-title">
                <div>
                  <strong>
                    {dateLabel(selectedRecord.date)} {selectedRecord.callPut}
                  </strong>
                  <span>{selectedRecord.code}</span>
                </div>
                <div>
                  <small>캠페인 손익</small>
                  <strong>{money(selectedRecord.pnl, true)}</strong>
                </div>
              </div>
              <OptionChart
                bars={bars}
                enabledMas={enabledMas}
                markers={markers}
                priceLines={chartPriceLines}
                onMarkerClick={handleMarkerClick}
              />
              {selectedRecord.strategyContext && (
                <div className="strategy-chart-levels">
                  <div className="strategy-entry-premium">
                    <strong>
                      09:10 옵션 프리미엄{' '}
                      {decisionBar && !decisionBar.synthetic
                        ? decisionBar.open.toFixed(2)
                        : '실제 거래 없음'}
                    </strong>
                    <span>
                      {decisionBar && !decisionBar.synthetic
                        ? `O ${decisionBar.open.toFixed(2)} · H ${decisionBar.high.toFixed(2)} · L ${decisionBar.low.toFixed(2)} · C ${decisionBar.close.toFixed(2)}`
                        : '보간 가격은 매수 프리미엄으로 사용하지 않음'}
                    </span>
                    {firstBuy && (
                      <span>
                        실제 BUY {minuteLabel(firstBuy.minute)} · 체결{' '}
                        {firstBuy.price.toFixed(2)} (슬리피지 포함)
                      </span>
                    )}
                  </div>
                  <div className="strategy-chart-branch">
                    <strong>
                      {branchLabel(selectedRecord.strategyContext.branch)}
                    </strong>
                    <span>
                      P0 {selectedRecord.strategyContext.observationPrice.toFixed(2)}
                      {' · '}관측{' '}
                      {minuteLabel(
                        selectedRecord.strategyContext.observationMinute,
                      )}
                      {selectedRecord.strategyContext.confirmationMinute
                        ? ` · 확인 ${minuteLabel(
                            selectedRecord.strategyContext.confirmationMinute,
                          )}`
                        : data?.strategyVersion === 'S5-v0.5' ||
                            data?.strategyVersion === 'S5-v0.6-10X'
                          ? ' · 09:29 미확인'
                          : ' · 09:30 미확인'}
                    </span>
                  </div>
                  <div className="strategy-chart-level-chips">
                    {selectedRecord.strategyContext.levels.map((level) => (
                      <span
                        key={level.key}
                        style={{
                          borderColor: STRATEGY_LEVEL_COLORS[level.key],
                          color: STRATEGY_LEVEL_COLORS[level.key],
                        }}
                      >
                        {level.label} {level.price.toFixed(2)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="strategy-trade-tape">
                {selectedRecord.trades.map((trade, index) => {
                  const markerId = `${selectedRecord.id}:${index}`
                  return (
                    <button
                      type="button"
                      key={markerId}
                      className={`${trade.side.toLowerCase()} ${
                        markerId === selectedMarkerId ? 'selected' : ''
                      }`}
                      onClick={() => setSelectedMarkerId(markerId)}
                    >
                      <span>{minuteLabel(trade.minute)}</span>
                      <strong>{tradeLabel(trade)}</strong>
                      <small>{reasonLabel(trade.reason)}</small>
                    </button>
                  )
                })}
              </div>
              {selectedTrade && (
                <div className="selected-trade-detail">
                  <strong>{tradeLabel(selectedTrade)}</strong>
                  <span>
                    {minuteLabel(selectedTrade.minute)} ·{' '}
                    {reasonLabel(selectedTrade.reason)} · 수수료{' '}
                    {money(selectedTrade.fee)}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="chart-placeholder">
              <strong>거래를 선택하세요</strong>
              <span>선택한 옵션의 MA5·MA20과 체결 지점을 표시합니다.</span>
            </div>
          )}
        </div>
      </div>

      {worstRecords.length > 0 && (
        <section className="strategy-worst-losses">
          <div className="analysis-section-header">
            <div>
              <h3>{data?.strategyVersion} 최악 손실 거래</h3>
              <p>
                손실이 큰 순서 15건입니다. 날짜를 클릭하면 위 체결
                차트로 이동합니다.
              </p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="analysis-table wide">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>방향</th>
                  <th>진입/청산</th>
                  <th>매수 횟수</th>
                  <th>매수원금</th>
                  <th>손익</th>
                </tr>
              </thead>
              <tbody>
                {worstRecords.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <button
                        type="button"
                        className="loss-date-link"
                        onClick={() =>
                          handleWorstRecordClick(record.id)
                        }
                      >
                        {dateLabel(record.date)}
                      </button>
                    </td>
                    <td>{record.callPut || '옵션'}</td>
                    <td>
                      {minuteLabel(record.firstMinute)} /{' '}
                      {minuteLabel(record.lastMinute)}
                    </td>
                    <td>
                      {
                        record.trades.filter(
                          (trade) => trade.side === 'BUY',
                        ).length
                      }
                      회
                    </td>
                    <td>{money(record.buyPrincipal)}</td>
                    <td className="loss">{money(record.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  )
}
