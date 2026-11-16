import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  fetchBars,
  fetchContracts,
  fetchMarketContext,
  fetchOptionSeriesBars,
  fetchStrategyTradeRecords,
} from '../api'
import type {
  MarketContextResponse,
  OptionBar,
  StrategyChartLevel,
  StrategyTrade,
  StrategyTradeRecordsResponse,
} from '../types'
import {
  MA_CONFIG,
  MA_PERIODS,
  OptionChart,
  type ChartTimeRange,
  type MaPeriod,
  type OptionChartMarker,
  type OptionChartPriceLine,
} from './OptionChart'
import { MarketContextChart } from './MarketContextChart'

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
  if (value === 'VIX_RV_PUT_ENTRY') {
    return 'VIX 상승·옵션 RV20 확인 PUT 진입'
  }
  if (value === 'TARGET_2X') {
    return '실제 체결가 2배 회수'
  }
  if (value === 'TARGET_10X') {
    return '실제 체결가 10배 러너청산'
  }
  if (value === 'RV60_SLOPE10_REJECT_2X_EXIT') {
    return '2배 확인 후 RV60·10분 기울기 미통과 러너청산'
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

const DAY_OPEN_MINUTE = 900 // 매매·표시는 09:00부터(08:45~08:59 장전단일가 제외)

// 거래일 series(야간 제외 day 분봉)에서 '바로 전 거래일'만 뽑아, 그 전일 종가가
// 현재일 첫 시가에 이어지도록 비례 보정한다. 현재일 캔들·가격은 건드리지 않고
// 전일만 스케일해 붙이므로 실제 매수·매도가는 그대로 유지된다. 09:00 이전은 제외.
function gapAdjustedPriorDay(
  seriesBars: OptionBar[],
  currentDate: string,
  currentFirstOpen: number,
): OptionBar[] {
  const priorDates = seriesBars
    .map((bar) => bar.tradingDate)
    .filter((date): date is string => !!date && date < currentDate)
  if (priorDates.length === 0) return []
  const priorDay = priorDates.reduce((a, b) => (a > b ? a : b))
  const priorBars = seriesBars.filter(
    (bar) => bar.tradingDate === priorDay && bar.sortKey >= DAY_OPEN_MINUTE,
  )
  if (priorBars.length === 0 || currentFirstOpen <= 0) return priorBars
  const lastClose = [...priorBars]
    .reverse()
    .find((bar) => bar.close > 0)?.close
  if (!lastClose || lastClose <= 0) return priorBars
  const factor = currentFirstOpen / lastClose
  return priorBars.map((bar) => ({
    ...bar,
    open: bar.open * factor,
    high: bar.high * factor,
    low: bar.low * factor,
    close: bar.close * factor,
  }))
}

function branchLabel(value: string) {
  if (value === 'EARLY_CONFIRMED') return '09:30 이전 1.5배 확인'
  if (value === 'EARLY_FAILED') return '09:30 미확인'
  if (value === 'LATE_REENTRY') return '실패대금 지연 재진입'
  return value
}

// --- S8 반대편(신호) 대표종목 산출: 엔진(p0_of / signal_rep / half_index)과 동일 규칙 ---
const OBS_START_MIN = 900 // 09:00
const OBS_END_MIN = 910 // 09:10
const P0_BAND_LOW = 0.4
const P0_BAND_HIGH = 1.2

// p0_of: 09:00~09:10 중 첫 실제봉의 (시·종·고·저) 가운데 0.40~1.20 밴드 첫 값이 P0.
function computeP0(bars: OptionBar[]): number | null {
  for (const bar of bars) {
    if (bar.synthetic) continue
    if (bar.sortKey < OBS_START_MIN) continue
    if (bar.sortKey > OBS_END_MIN) break
    for (const price of [bar.open, bar.close, bar.high, bar.low]) {
      if (price != null && price >= P0_BAND_LOW && price <= P0_BAND_HIGH) {
        return price
      }
    }
  }
  return null
}

// half_index(field="close"): 09:10 이후 종가가 0.5×P0 이하로 처음 닿은 분(없으면 null).
function computeHalfMinute(bars: OptionBar[], p0: number): number | null {
  const stop = 0.5 * p0
  for (const bar of bars) {
    if (bar.synthetic) continue
    if (bar.sortKey <= OBS_END_MIN) continue
    if (bar.close != null && bar.close <= stop + 1e-9) return bar.sortKey
  }
  return null
}

function sideLabel(side: StrategyTrade['side']) {
  if (side === 'BUY') return '진입(매수)'
  if (side === 'SELL') return '청산(매도)'
  return '만기소멸'
}

function sideKo(callPut: string) {
  if (callPut === 'CALL') return '콜'
  if (callPut === 'PUT') return '풋'
  return callPut
}

function oppositeKo(callPut: string) {
  if (callPut === 'CALL') return '풋'
  if (callPut === 'PUT') return '콜'
  return '반대편'
}

// 매수 행의 '자세히' = 왜 이 종목을 샀는지(구매 로직). S8(하프컷)은 "반대편이 먼저 반토막 →
// 이 종목(반대편) 매수"라는 방향 전제를 앞에 붙이고, 그 뒤에 체결 분기(아래/120돌파)를 설명한다.
function buyLogicDetail(strategy: string, callPut: string, reason: string) {
  const mechanic = reasonDetail(reason)
  if (strategy.startsWith('S8') && reason.startsWith('PAIR_ENTRY')) {
    return (
      `${oppositeKo(callPut)} 옵션이 먼저 0.5×P0로 반토막(방향 신호) → ` +
      `반대편인 ${sideKo(callPut)}을 매수 대상으로 선택. ` +
      mechanic
    )
  }
  return mechanic
}

// 사유 코드(영문)를 짧은 한글 태그로. CSV '사유' 컬럼에 쓴다(영어 노출 방지).
function reasonShort(reason: string): string {
  const target = reason.match(/^TARGET_(\d+)X(?:_ALL)?$/)
  if (target) return `${target[1]}배 익절`
  switch (reason) {
    case 'PAIR_ENTRY_BELOW_P0':
      return 'P0 아래 진입'
    case 'PAIR_ENTRY_MA120_CROSS':
      return '120선 돌파 진입'
    case 'STOP_HALF':
      return '0.5×P0 손절'
    case 'SETTLE':
      return '만기결제'
    case 'TIME_EXIT':
    case 'TIME':
      return '시간청산(15:15)'
    case 'NO_09_30_LIQUIDITY_ZERO':
      return '무유동성 0원 청산'
    case 'NO_1_5X_09_30_EXIT':
      return '1.5배 미확인 청산'
    case 'RV60_SLOPE10_REJECT_2X_EXIT':
      return '기울기 미통과 러너청산'
    case 'VIX_RV_PUT_ENTRY':
      return 'VIX·RV 확인 PUT 진입'
    case 'UNFILLED_ZERO_VALUE':
      return '미체결 0원 평가'
    default:
      return reasonLabel(reason)
  }
}

// 사유 코드(영문)를 한글로 풀어 설명한다. CSV '자세히' 컬럼에 쓴다.
function reasonDetail(reason: string): string {
  const target = reason.match(/^TARGET_(\d+)X(?:_ALL)?$/)
  if (target) {
    return `익절: 체결가(진입가)의 ${target[1]}배에 도달해 전량 익절`
  }
  switch (reason) {
    case 'PAIR_ENTRY_BELOW_P0':
      return (
        '매수 로직 — 진입 시점(09:11 이후) 가격이 기준가 P0보다 낮아, 그 시점부터 ' +
        '분봉 거래량 10%씩 분할 매수(아래 분기). 0.5×P0 이하 가격에선 매수하지 않고, ' +
        '11시 이후 신규매수 없음.'
      )
    case 'PAIR_ENTRY_MA120_CROSS':
      return (
        '매수 로직 — 진입 시점 가격이 P0 이상이라, 갭보정 120분 이동평균선을 상향돌파하는 ' +
        '순간 매수(위 분기). 0.5×P0 이하 매수 금지, 11시 이후 신규매수 없음.'
      )
    case 'STOP_HALF':
      return '손절: 저가가 P0의 절반(0.5×P0) 이하로 닿아 전량 손절'
    case 'SETTLE':
      return '만기결제: 익절·손절 없이 만기까지 보유 후 마지막 체결가로 청산'
    case 'TIME_EXIT':
    case 'TIME':
      return '시간청산: 15:15 종가로 전량 청산'
    case 'NO_09_30_LIQUIDITY_ZERO':
      return '청산: 09:30 실제 거래가 없어 보수적으로 0원 평가 청산'
    case 'NO_1_5X_09_30_EXIT':
      return '청산: 09:30까지 1.5배 미확인 → 전량 청산'
    case 'RV60_SLOPE10_REJECT_2X_EXIT':
      return '청산: 2배 확인 후 RV60·10분 기울기 미통과로 러너 청산'
    case 'VIX_RV_PUT_ENTRY':
      return '진입: VIX 상승·옵션 RV20 확인 후 PUT 매수'
    case 'UNFILLED_ZERO_VALUE':
      return '청산: 장 종료까지 미체결된 잔량을 0원으로 평가'
    default:
      // 매핑이 없으면 기존 한글 라벨(없으면 원본 코드)로 대체
      return reasonLabel(reason)
  }
}

function csvCell(value: string | number) {
  const text = String(value)
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

// 현재 필터로 보이는 거래들의 진입·청산 체결을 한 줄씩 CSV로 만든다.
function buildTradesCsv(
  records: StrategyTradeRecordsResponse['records'],
  strategy: string,
): string {
  const header = [
    '날짜',
    '종목코드',
    '콜풋',
    '캠페인',
    '구분',
    '차수',
    '시각',
    '가격',
    '수량',
    '매수원금',
    '수수료',
    '현금흐름',
    '사유',
    '자세히',
    '캠페인순손익',
  ]
  const rows: string[] = [header.join(',')]
  for (const record of records) {
    for (const trade of record.trades) {
      rows.push(
        [
          dateLabel(record.date),
          record.code,
          record.callPut,
          record.campaign,
          sideLabel(trade.side),
          trade.stage > 0 ? `${trade.stage}차` : '',
          minuteLabel(trade.minute),
          trade.price.toFixed(2),
          trade.quantity,
          Math.round(trade.principal),
          Math.round(trade.fee),
          Math.round(trade.cashFlow),
          reasonShort(trade.reason),
          trade.side === 'BUY'
            ? buyLogicDetail(strategy, record.callPut, trade.reason)
            : reasonDetail(trade.reason),
          Math.round(record.pnl),
        ]
          .map(csvCell)
          .join(','),
      )
    }
  }
  return rows.join('\r\n')
}

function triggerCsvDownload(filename: string, content: string) {
  // 엑셀 한글 깨짐 방지용 UTF-8 BOM
  const blob = new Blob(['\ufeff' + content], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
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
  strategyVersion?: string
  onStrategyChange?: (strategy: string) => void
  allowedDates?: string[]
  summaryOverride?: StrategyTradeRecordsResponse['summary']
}

export function StrategyTradeInspector({
  selection = null,
  strategyVersion,
  onStrategyChange,
  allowedDates,
  summaryOverride,
}: StrategyTradeInspectorProps) {
  const [strategy, setStrategy] = useState(
    strategyVersion ?? 'S4-v0.2',
  )
  const [tradeFilter, setTradeFilter] = useState<'loss' | 'profit' | 'all'>(
    'loss',
  )
  // 손실만 조회는 백엔드에서 거르고(가벼움), 수익만/전체는 전체를 받아 프론트에서 거른다.
  const lossesOnly = tradeFilter === 'loss'
  const [selectedYear, setSelectedYear] = useState('ALL')
  const [data, setData] =
    useState<StrategyTradeRecordsResponse | null>(null)
  const [selectedRecordId, setSelectedRecordId] = useState('')
  const [bars, setBars] = useState<OptionBar[]>([])
  const [priorBars, setPriorBars] = useState<OptionBar[]>([])
  // 갭보정(전일 접합) 표시 토글 — 전일 데이터가 있을 때만 의미가 있다.
  const [gapAdjust, setGapAdjust] = useState(false)
  const [marketContext, setMarketContext] =
    useState<MarketContextResponse | null>(null)
  const [marketContextLoading, setMarketContextLoading] = useState(false)
  const [marketContextError, setMarketContextError] = useState('')
  const [syncRange, setSyncRange] = useState<ChartTimeRange | null>(null)
  const [syncCrosshairTime, setSyncCrosshairTime] = useState<number | null>(
    null,
  )
  const [selectedMarkerId, setSelectedMarkerId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const sectionRef = useRef<HTMLElement>(null)
  const chartRef = useRef<HTMLDivElement>(null)
  // 기본값은 MA120까지만 켠다(240·480은 분봉 당일만으로는 거의 안 그려져 토글로).
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set<MaPeriod>([5, 20, 60, 120]),
  )
  function toggleMa(period: MaPeriod) {
    setEnabledMas((prev) => {
      const next = new Set(prev)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }
  // S8(하프컷 리버스) 전용: 반대편(신호) 대표종목 차트를 동시에 띄워 방향 신호를 검증.
  const isS8 = strategy.startsWith('S8')
  const [showOpposite, setShowOpposite] = useState(true)
  const [oppositeRep, setOppositeRep] = useState<{
    code: string
    callPut: string
    strike: number | null
    bars: OptionBar[]
    priorBars: OptionBar[]
    p0: number
    halfMinute: number | null
  } | null>(null)
  const [oppositeLoading, setOppositeLoading] = useState(false)
  const [oppositeError, setOppositeError] = useState('')

  useEffect(() => {
    if (!strategyVersion || strategyVersion === strategy) return
    // 상위 전략 선택과 체결 차트의 전략을 동기화한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setStrategy(strategyVersion)
  }, [strategy, strategyVersion])

  useEffect(() => {
    if (!selection) return
    // 계좌곡선·손실표에서 요청한 전략의 손실 거래로 전환한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setStrategy(selection.strategy)
    // oxlint-disable-next-line react/set-state-in-effect
    setTradeFilter('loss')
    // 외부에서 클릭한 날짜가 기간 필터에 가려지지 않도록 전체기간으로 연다.
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedYear('ALL')
    sectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }, [selection])

  useEffect(() => {
    // 전략이 바뀌면 기간(연도) 필터를 전체기간으로 초기화한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedYear('ALL')
  }, [strategy])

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

  const allowedDateSet = useMemo(
    () => (allowedDates ? new Set(allowedDates) : null),
    [allowedDates],
  )
  const availableYears = useMemo(() => {
    const years = new Set<string>()
    for (const record of data?.records ?? []) {
      years.add(record.date.slice(0, 4))
    }
    return [...years].sort()
  }, [data])
  const visibleRecords = useMemo(
    () =>
      (data?.records ?? []).filter(
        (record) =>
          (allowedDateSet === null || allowedDateSet.has(record.date)) &&
          (selectedYear === 'ALL' ||
            record.date.slice(0, 4) === selectedYear) &&
          (tradeFilter === 'all' ||
            (tradeFilter === 'loss' ? record.pnl < 0 : record.pnl > 0)),
      ),
    [allowedDateSet, data, selectedYear, tradeFilter],
  )
  const displayedSummary = summaryOverride ?? data?.summary

  const handleDownloadCsv = useCallback(() => {
    if (visibleRecords.length === 0) return
    const filterTag =
      tradeFilter === 'loss'
        ? '손실'
        : tradeFilter === 'profit'
          ? '수익'
          : '전체'
    const yearTag = selectedYear === 'ALL' ? '전체기간' : `${selectedYear}년`
    const filename = `${strategy}_진입청산_${yearTag}_${filterTag}.csv`
    triggerCsvDownload(filename, buildTradesCsv(visibleRecords, strategy))
  }, [selectedYear, strategy, tradeFilter, visibleRecords])

  useEffect(() => {
    if (!data) return
    // 사용자 시드에서 실제 실행된 날짜만 선택 목록에 남긴다.
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedRecordId((current) =>
      visibleRecords.some((record) => record.id === current)
        ? current
        : (visibleRecords[0]?.id ?? ''),
    )
  }, [data, visibleRecords])

  useEffect(() => {
    if (!selection || data?.strategyVersion !== selection.strategy) return
    const candidates = visibleRecords.filter(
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
  }, [data, selection, visibleRecords])

  const selectedRecord = useMemo(
    () =>
      visibleRecords.find((record) => record.id === selectedRecordId) ??
      null,
    [selectedRecordId, visibleRecords],
  )

  useEffect(() => {
    if (!selectedRecord) {
      // 선택이 없으면 이전 차트를 즉시 제거한다.
      // oxlint-disable-next-line react/set-state-in-effect
      setBars([])
      // oxlint-disable-next-line react/set-state-in-effect
      setPriorBars([])
      return
    }
    const controller = new AbortController()
    let active = true
    setError('')
    // 종목이 바뀌는 동안 이전 종목의 차트를 노출하지 않는다.
    // oxlint-disable-next-line react/set-state-in-effect
    setBars([])
    // oxlint-disable-next-line react/set-state-in-effect
    setPriorBars([])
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
        // 전일(이전 거래일)이 있으면 갭보정해 붙인다(야간 제외 day series).
        const currentFirstOpen =
          response.bars.find(
            (bar) => !bar.synthetic && bar.sortKey >= DAY_OPEN_MINUTE,
          )?.open ?? 0
        fetchOptionSeriesBars(
          selectedRecord.date,
          selectedRecord.code,
          controller.signal,
        )
          .then((series) => {
            if (!active) return
            setPriorBars(
              gapAdjustedPriorDay(
                series.bars,
                selectedRecord.date,
                currentFirstOpen,
              ),
            )
          })
          .catch((reason: unknown) => {
            // 전일 series 조회 실패 시에는 당일 차트만 보여준다(치명적 아님).
            if (
              active &&
              !(reason instanceof DOMException && reason.name === 'AbortError')
            ) {
              setPriorBars([])
            }
          })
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
          setPriorBars([])
        }
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [selectedRecord])

  // S8 전용: 선택한 종목의 '반대편' 쪽에서 엔진이 쓰는 신호 대표종목(ATM=P0 최대)을
  // 찾아 그 분봉 차트를 동시에 띄운다. 엔진 규칙(p0_of/signal_rep/half_index) 그대로:
  //   후보 = 반대편 중 장중 가격범위가 밴드(0.40~1.20)와 겹치는 종목 → 각 분봉으로
  //   정확한 P0(09:00~09:10 O/C/H/L 밴드 첫 값) 산출 → P0 최대가 신호 대표.
  useEffect(() => {
    if (!selectedRecord || !isS8 || !showOpposite) {
      // oxlint-disable-next-line react/set-state-in-effect
      setOppositeRep(null)
      setOppositeLoading(false)
      setOppositeError('')
      return
    }
    const controller = new AbortController()
    let active = true
    const oppCp = selectedRecord.callPut === 'CALL' ? 'PUT' : 'CALL'
    // oxlint-disable-next-line react/set-state-in-effect
    setOppositeLoading(true)
    setOppositeError('')
    setOppositeRep(null)
    const date = selectedRecord.date
    ;(async () => {
      try {
        const resp = await fetchContracts(date, 'day', controller.signal)
        // P0는 '첫 봉 시가'가 아니라 09:00~09:10 중 O/C/H/L이 밴드(0.40~1.20)에
        // 처음 닿는 값이다. 급락 종목은 08:45 시가가 밴드 밖이어도 09시대에 밴드로
        // 내려오며 ATM 대표가 될 수 있으므로, firstOpen이 아닌 '장중 가격범위가
        // 밴드와 겹치는지'로 후보를 추린다(진짜 대표를 빠뜨리지 않는 안전 조건).
        const cands = resp.contracts
          .filter(
            (c) =>
              c.callPut === oppCp &&
              c.totalVolume > 0 &&
              c.minLow <= P0_BAND_HIGH &&
              c.maxHigh >= P0_BAND_LOW,
          )
          .sort((a, b) => b.maxHigh - a.maxHigh)
          .slice(0, 24)
        if (cands.length === 0) throw new Error('반대편 후보 종목이 없습니다')
        const loaded = await Promise.all(
          cands.map((c) =>
            fetchBars(date, c.code, 'day', controller.signal, true)
              .then((r) => ({ contract: c, bars: r.bars, p0: computeP0(r.bars) }))
              .catch(() => null),
          ),
        )
        let best: {
          contract: (typeof cands)[number]
          bars: OptionBar[]
          p0: number
        } | null = null
        for (const item of loaded) {
          if (!item || item.p0 == null) continue
          if (!best || item.p0 > best.p0) {
            best = { contract: item.contract, bars: item.bars, p0: item.p0 }
          }
        }
        if (!best) throw new Error('반대편 P0를 산출할 수 없습니다')
        // 갭보정용 전일(바로 전 거래일) 분봉도 함께 받아둔다(토글 시 사용).
        let priorBars: OptionBar[] = []
        try {
          const firstOpen =
            best.bars.find(
              (bar) => !bar.synthetic && bar.sortKey >= DAY_OPEN_MINUTE,
            )?.open ?? 0
          const series = await fetchOptionSeriesBars(
            date,
            best.contract.code,
            controller.signal,
          )
          priorBars = gapAdjustedPriorDay(series.bars, date, firstOpen)
        } catch {
          priorBars = []
        }
        if (!active) return
        setOppositeRep({
          code: best.contract.code,
          callPut: oppCp,
          strike: best.contract.strike,
          bars: best.bars,
          priorBars,
          p0: best.p0,
          halfMinute: computeHalfMinute(best.bars, best.p0),
        })
        setOppositeLoading(false)
      } catch (reason) {
        if (
          active &&
          !(reason instanceof DOMException && reason.name === 'AbortError')
        ) {
          setOppositeError(
            reason instanceof Error ? reason.message : '반대편 차트 조회 실패',
          )
          setOppositeRep(null)
          setOppositeLoading(false)
        }
      }
    })()
    return () => {
      active = false
      controller.abort()
    }
  }, [selectedRecord, isS8, showOpposite])

  // 반대편 차트 표시용 bars(09:00~, 갭보정 토글 반영) + P0·반토막 가격선/마커
  const oppositeChartBars = useMemo(() => {
    if (!oppositeRep) return []
    const current = oppositeRep.bars.filter(
      (bar) => bar.sortKey >= DAY_OPEN_MINUTE,
    )
    return gapAdjust && oppositeRep.priorBars.length > 0
      ? [...oppositeRep.priorBars, ...current]
      : current
  }, [gapAdjust, oppositeRep])
  const oppositePriceLines = useMemo<OptionChartPriceLine[]>(() => {
    if (!oppositeRep) return []
    return [
      {
        price: oppositeRep.p0,
        color: '#334155',
        title: `반대편 P0 ${oppositeRep.p0.toFixed(2)}`,
      },
      {
        price: 0.5 * oppositeRep.p0,
        color: '#dc2626',
        title: `0.5×P0 ${(0.5 * oppositeRep.p0).toFixed(2)}`,
      },
    ]
  }, [oppositeRep])
  const oppositeMarkers = useMemo<OptionChartMarker[]>(() => {
    if (!oppositeRep || oppositeRep.halfMinute == null) return []
    const half = oppositeRep.halfMinute
    // 정확히 그 분봉이 있으면 거기에, 없으면(합성봉 등) 그 분 이후 가장 가까운
    // 실제봉에 붙여 '반토막' 마커가 항상 보이게 한다.
    const exact = oppositeChartBars.find((item) => item.sortKey === half)
    const bar =
      exact ??
      oppositeChartBars
        .filter((item) => item.sortKey >= half)
        .sort((a, b) => a.sortKey - b.sortKey)[0]
    if (!bar) return []
    return [
      {
        id: 'opp-half',
        time: bar.time,
        side: 'SELL',
        text: `반토막 ${minuteLabel(half)}`,
      },
    ]
  }, [oppositeChartBars, oppositeRep])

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
  // 차트 표시용: 당일(09:00~)만 보이는 게 기본. 갭보정 토글을 켜고 전일 데이터가
  // 있으면 전일(갭보정)을 앞에 이어붙인다. 마커·P0 등은 당일 bars로 계산하므로
  // 전일을 붙여도 체결가·판단가는 그대로다. 09:00 이전(장전)·야간은 화면에서 제외.
  const chartBars = useMemo(() => {
    const current = bars.filter((bar) => bar.sortKey >= DAY_OPEN_MINUTE)
    return gapAdjust && priorBars.length > 0
      ? [...priorBars, ...current]
      : current
  }, [bars, priorBars, gapAdjust])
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

  useEffect(() => {
    if (!selectedRecord) {
      // oxlint-disable-next-line react/set-state-in-effect
      setMarketContext(null)
      setMarketContextError('')
      setMarketContextLoading(false)
      return
    }
    const controller = new AbortController()
    let active = true
    setMarketContextLoading(true)
    setMarketContextError('')
    setMarketContext(null)
    setSyncRange(null)
    setSyncCrosshairTime(null)
    fetchMarketContext(
      selectedRecord.date,
      firstBuy?.minute ?? 930,
      controller.signal,
    )
      .then((response) => {
        if (active) setMarketContext(response)
      })
      .catch((reason: unknown) => {
        if (
          active &&
          !(reason instanceof DOMException && reason.name === 'AbortError')
        ) {
          setMarketContextError(
            reason instanceof Error
              ? reason.message
              : '현물·선물·VIX 시장상황 조회 실패',
          )
        }
      })
      .finally(() => {
        if (active) setMarketContextLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [firstBuy?.minute, selectedRecord])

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
        color: '#334155',
        title: '09:10 시가',
      })
    }
    if (data?.strategyVersion.startsWith('S6-v0.') && firstBuy) {
      const s6Levels = [
        {
          key: 'TARGET_2X' as const,
          label: 'S6 2배 회수',
          price: firstBuy.price * 2,
        },
        {
          key: 'TARGET_10X' as const,
          label: 'S6 10배 러너',
          price: firstBuy.price * 10,
        },
      ]
      s6Levels.forEach((level) => {
        if (maximumHigh <= 0 || level.price <= maximumHigh * 1.15) {
          result.push({
            price: level.price,
            color: STRATEGY_LEVEL_COLORS[level.key],
            title: level.label,
          })
        }
      })
    }
    if (firstBuy) {
      result.unshift({
        price: firstBuy.price,
        color: '#40dfc5',
        title: `실제 BUY ${minuteLabel(firstBuy.minute)}`,
      })
    }
    return result
  }, [bars, data?.strategyVersion, decisionBar, firstBuy, selectedRecord])
  const selectedTrade =
    markerDetails.find((item) => item.id === selectedMarkerId)?.trade ?? null
  const extremeIsProfit = tradeFilter === 'profit'
  const worstRecords = useMemo(
    () =>
      extremeIsProfit
        ? [...visibleRecords]
            .filter((record) => record.pnl > 0)
            .sort((left, right) => right.pnl - left.pnl)
            .slice(0, 15)
        : [...visibleRecords]
            .filter((record) => record.pnl < 0)
            .sort((left, right) => left.pnl - right.pnl)
            .slice(0, 15),
    [extremeIsProfit, visibleRecords],
  )
  const handleMarkerClick = useCallback((markerId: string) => {
    setSelectedMarkerId(markerId)
  }, [])
  const handleRecordClick = useCallback((recordId: string) => {
    setSyncRange(null)
    setSyncCrosshairTime(null)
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
    setSyncRange(null)
    setSyncCrosshairTime(null)
    setSelectedRecordId(recordId)
    setSelectedMarkerId('')
    requestAnimationFrame(() => {
      chartRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    })
  }, [])
  const handleStrategyChange = useCallback(
    (nextStrategy: string) => {
      setStrategy(nextStrategy)
      setTradeFilter('loss')
      onStrategyChange?.(nextStrategy)
    },
    [onStrategyChange],
  )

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
            S1~S5 모든 버전에서 손실 날짜나 계좌곡선의 파란 손실 막대를
            클릭하면 BUY·SELL 체결 위치가 표시됩니다.
          </p>
        </div>
        <div className="strategy-trade-controls">
          <label>
            <span>전략</span>
            <select
              value={strategy}
              onChange={(event) =>
                handleStrategyChange(event.target.value)
              }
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
          <label>
            <span>기간</span>
            <select
              value={selectedYear}
              onChange={(event) => setSelectedYear(event.target.value)}
            >
              <option value="ALL">전체기간</option>
              {availableYears.map((year) => (
                <option value={year} key={year}>
                  {year}년
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>거래</span>
            <select
              value={tradeFilter}
              onChange={(event) =>
                setTradeFilter(
                  event.target.value as 'loss' | 'profit' | 'all',
                )
              }
            >
              <option value="loss">손실 거래만</option>
              <option value="profit">수익 거래만</option>
              <option value="all">전체 거래</option>
            </select>
          </label>
          <button
            type="button"
            className="trade-csv-download"
            onClick={handleDownloadCsv}
            disabled={loading || visibleRecords.length === 0}
            title="현재 화면에 보이는 거래의 진입·청산 시점을 엑셀(CSV)로 내려받습니다"
          >
            진입·청산 CSV 내려받기
          </button>
        </div>
      </div>

      {data && displayedSummary && (
        <div className="strategy-trade-summary">
          <div>
            <small>선택 전략</small>
            <strong>{data.strategyLabel}</strong>
          </div>
          <div>
            <small>거래일 기준 승률</small>
            <strong>{displayedSummary.winRatePct.toFixed(2)}%</strong>
          </div>
          <div>
            <small>수익 / 손실 / 보합</small>
            <strong>
              {displayedSummary.profitableDays} /{' '}
              {displayedSummary.losingDays} /{' '}
              {displayedSummary.breakEvenDays}일
            </strong>
          </div>
          <div>
            <small>누적 순손익</small>
            <strong
              className={
                displayedSummary.totalPnl >= 0
                  ? 'pnl-positive'
                  : 'pnl-negative'
              }
            >
              {money(displayedSummary.totalPnl, true)}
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
                onClick={() => handleStrategyChange(item.version)}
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
              {tradeFilter === 'loss'
                ? '손실 날짜 선택'
                : tradeFilter === 'profit'
                  ? '수익 날짜 선택'
                  : '거래 날짜 선택'}
            </strong>
            <span>
              {loading ? '조회 중' : `${visibleRecords.length}건`}
            </span>
          </div>
          {visibleRecords.map((record) => (
            <button
              type="button"
              key={record.id}
              className={[
                record.pnl > 0 ? 'profit' : record.pnl < 0 ? 'loss' : 'flat',
                record.id === selectedRecordId ? 'selected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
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
          {!loading && visibleRecords.length === 0 && (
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
              <div className="multiple-ma-legend">
                <span>이동평균(분)</span>
                {MA_PERIODS.map((period) => (
                  <button
                    className={
                      enabledMas.has(period) ? `ma-${period} active` : ''
                    }
                    key={period}
                    onClick={() => toggleMa(period)}
                    type="button"
                  >
                    <i style={{ background: MA_CONFIG[period].color }} />
                    MA {period}
                  </button>
                ))}
              </div>
              {priorBars.length > 0 && (
                <label className="inspector-gap-toggle">
                  <input
                    type="checkbox"
                    checked={gapAdjust}
                    onChange={(event) =>
                      setGapAdjust(event.target.checked)
                    }
                  />
                  <span>갭보정(전일 접합, 야간 제외)</span>
                </label>
              )}
              <OptionChart
                key={`option:${selectedRecord.id}`}
                bars={chartBars}
                enabledMas={enabledMas}
                markers={markers}
                priceLines={chartPriceLines}
                onMarkerClick={handleMarkerClick}
                syncRange={syncRange}
                onSyncRangeChange={setSyncRange}
                syncCrosshairTime={syncCrosshairTime}
                onSyncCrosshairTimeChange={setSyncCrosshairTime}
                showViewportControls
              />
              {isS8 && (
                <div className="opposite-chart-block">
                  <div className="opposite-chart-header">
                    <strong>
                      반대편(신호) 차트
                      {selectedRecord.callPut
                        ? ` · ${selectedRecord.callPut === 'CALL' ? 'PUT' : 'CALL'}`
                        : ''}
                    </strong>
                    <label className="inspector-gap-toggle">
                      <input
                        type="checkbox"
                        checked={showOpposite}
                        onChange={(event) =>
                          setShowOpposite(event.target.checked)
                        }
                      />
                      <span>반대편 동시 표시</span>
                    </label>
                  </div>
                  {showOpposite && (
                    <>
                      {oppositeLoading && (
                        <div className="market-context-loading">
                          반대편 신호 대표종목을 찾는 중입니다.
                        </div>
                      )}
                      {oppositeError && (
                        <div className="market-context-error">
                          {oppositeError}
                        </div>
                      )}
                      {oppositeRep && oppositeChartBars.length > 0 && (
                        <>
                          <div className="opposite-chart-meta">
                            <span>{oppositeRep.code}</span>
                            {oppositeRep.strike != null && (
                              <span>행사가 {oppositeRep.strike}</span>
                            )}
                            <span>P0 {oppositeRep.p0.toFixed(2)}</span>
                            <span>
                              반토막{' '}
                              {oppositeRep.halfMinute != null
                                ? `${minuteLabel(oppositeRep.halfMinute)} 도달`
                                : '없음(신호 미발생)'}
                            </span>
                          </div>
                          <OptionChart
                            key={`opposite:${oppositeRep.code}:${selectedRecord.id}`}
                            bars={oppositeChartBars}
                            enabledMas={enabledMas}
                            markers={oppositeMarkers}
                            priceLines={oppositePriceLines}
                            syncRange={syncRange}
                            onSyncRangeChange={setSyncRange}
                            syncCrosshairTime={syncCrosshairTime}
                            onSyncCrosshairTimeChange={setSyncCrosshairTime}
                            showViewportControls
                          />
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
              {marketContextLoading && (
                <div className="market-context-loading">
                  현물·선물·VIX 시장상황을 불러오는 중입니다.
                </div>
              )}
              {marketContextError && (
                <div className="market-context-error">
                  {marketContextError}
                </div>
              )}
              {marketContext && (
                <MarketContextChart
                  key={`market:${selectedRecord.id}`}
                  data={marketContext}
                  tradeMarkers={markers}
                  syncRange={syncRange}
                  syncCrosshairTime={syncCrosshairTime}
                  onSyncCrosshairTimeChange={setSyncCrosshairTime}
                />
              )}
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
                            data?.strategyVersion === 'S5-v0.6-10X' ||
                            data?.strategyVersion.startsWith('S5-v0.7') ||
                            data?.strategyVersion.startsWith('S5-v0.8') ||
                            data?.strategyVersion.startsWith('S5-v0.9')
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
              <h3>
                {data?.strategyVersion}{' '}
                {extremeIsProfit ? '최고 수익 거래' : '최악 손실 거래'}
              </h3>
              <p>
                {extremeIsProfit ? '수익' : '손실'}이 큰 순서 15건입니다. 날짜를
                클릭하면 위 체결 차트로 이동합니다.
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
                    <td className={extremeIsProfit ? 'profit' : 'loss'}>
                      {money(record.pnl)}
                    </td>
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
