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
  OptionContract,
  StrategyChartLevel,
  StrategyTrade,
  StrategyTradeRecord,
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
import {
  daySessionGrid, findMA120Cross, findMA5MA120Cross, findP0Observation, gapAdjustedPriorDay,
  movingAverage, P0_START_MINUTE as OBS_START_MIN, P0_END_MINUTE as OBS_END_MIN,
  P0_BAND_HIGH, P0_BAND_LOW,
} from '../optionIndicators'
import { buildMA120SignalMarker, buildTradeMarkerDetails, tradeMarkerLabel } from '../strategyTradeAnnotations'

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

function nextMinute(value: number) {
  const total = Math.floor(value / 100) * 60 + value % 100 + 1
  return Math.floor(total / 60) * 100 + total % 60
}

function priceLabel(value: number) {
  return value.toLocaleString('ko-KR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })
}

function resultUpdatedLabel(value?: string) {
  return value ? `${new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })} KST` : ''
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
  return `${trade.side}${stage} ${trade.quantity}계약 @ ${priceLabel(trade.price)}`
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

function branchLabel(value: string) {
  if (value === 'EARLY_CONFIRMED') return '09:30 이전 1.5배 확인'
  if (value === 'EARLY_FAILED') return '09:30 미확인'
  if (value === 'LATE_REENTRY') return '실패대금 지연 재진입'
  return value
}

function computeP0(bars: OptionBar[]): number | null {
  return findP0Observation(bars)?.price ?? null
}

interface P0ExportContext {
  minute: number
  field: string
  dayOpen: number | null
  detail: string
  maCross?: ReturnType<typeof findMA120Cross>
}

function p0ExportKey(record: StrategyTradeRecord) {
  return `${record.date}:${record.code}`
}

function mainSourceBars(bars: OptionBar[]) {
  return bars.filter((bar) => !bar.synthetic && bar.volume > 0 && bar.sortKey >= 900 && bar.sortKey <= 1519 &&
    Math.min(bar.open, bar.high, bar.low, bar.close) > 0 &&
    bar.high >= Math.max(bar.open, bar.low, bar.close) && bar.low <= Math.min(bar.open, bar.high, bar.close))
}

async function loadAdjustedPrior(record: StrategyTradeRecord, code: string, firstOpen: number, signal: AbortSignal, opposite = false) {
  const saved = record.pairSignal
  if (/^S1-v0\.[23456]:/.test(record.id)) {
    const priorDate = saved?.ma120PriorDate
    const priorCode = opposite ? saved?.signalPriorCode : saved?.ma120PriorCode
    if (!priorDate || !priorCode) return []
    const response = await fetchBars(priorDate, priorCode, 'day', signal, true)
    return gapAdjustedPriorDay(mainSourceBars(response.bars).map((bar) => ({ ...bar, tradingDate: priorDate })), record.date, firstOpen, false)
  }
  const series = await fetchOptionSeriesBars(record.date, code, signal)
  return gapAdjustedPriorDay(series.bars, record.date, firstOpen)
}

function verifiedMainCross(record: StrategyTradeRecord, bars: OptionBar[], prior: OptionBar[]) {
  const saved = record.pairSignal
  if (!saved?.ma120CrossMinute || saved.ma120CrossClose == null || saved.ma120CrossValue == null ||
      saved.ma120CrossPrevClose == null || saved.ma120CrossPrevValue == null) return null
  const current = daySessionGrid(mainSourceBars(bars), false)
  const all = [...prior, ...current]
  const actual = current.find((bar) => !bar.synthetic && bar.sortKey === saved.ma120CrossMinute)
  if (!actual) return null
  const index = all.findIndex((bar) => bar.time === actual.time)
  const mas = new Map(movingAverage(all, 120).map((point) => [point.time, point.value]))
  const previous = all[index - 1]
  const value = mas.get(actual.time)
  const previousValue = previous ? mas.get(previous.time) : undefined
  if (!previous || value == null || previousValue == null ||
      Math.abs(actual.close - saved.ma120CrossClose) > 1e-9 || Math.abs(value - saved.ma120CrossValue) > 1e-9 ||
      Math.abs(previous.close - saved.ma120CrossPrevClose) > 1e-9 || Math.abs(previousValue - saved.ma120CrossPrevValue) > 1e-9 ||
      saved.ma120CrossMinute < saved.minute || saved.ma120CrossPrevClose > saved.ma120CrossPrevValue ||
      saved.ma120CrossClose <= saved.ma120CrossValue) return null
  return { minute: saved.ma120CrossMinute, close: saved.ma120CrossClose, value: saved.ma120CrossValue,
    ma5: null, orderReadyMinute: saved.orderReadyMinute ?? nextMinute(saved.ma120CrossMinute) }
}

async function loadP0ExportContexts(
  records: StrategyTradeRecord[],
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
) {
  const uniqueRecords = [...new Map(records
    .filter((record) => record.pairSignal)
    .map((record) => [p0ExportKey(record), record])).values()]
  const contexts = new Map<string, P0ExportContext>()
  let nextIndex = 0
  let done = 0
  onProgress(0, uniqueRecords.length)
  await Promise.all(Array.from({ length: Math.min(4, uniqueRecords.length) }, async () => {
    while (nextIndex < uniqueRecords.length) {
      signal.throwIfAborted()
      const record = uniqueRecords[nextIndex++]
      const saved = record.pairSignal!
      const response = await fetchBars(record.date, record.code, 'day', signal, true)
      if (/^S1-v0\.[23456]:/.test(record.id)) response.bars = mainSourceBars(response.bars)
      const observation = findP0Observation(response.bars)
      if (
        !observation || observation.minute !== saved.ownP0Minute ||
        Math.abs(observation.price - saved.ownP0) > 1e-9
      ) {
        throw new Error(`${dateLabel(record.date)} ${record.code}: 저장된 P0와 원본 분봉이 일치하지 않습니다.`)
      }
      const dayOpen = response.bars.find(
        (bar) => !bar.synthetic && bar.sortKey === OBS_START_MIN,
      )?.open ?? null
      const openDetail = dayOpen == null
        ? '09:00에 실제 거래 분봉이 없음. '
        : `09:00 시가 ${priceLabel(dayOpen)}. ${dayOpen < P0_BAND_LOW
          ? '0.40 미만이라 P0로 선택하지 않음'
          : dayOpen > P0_BAND_HIGH ? '1.20 초과라 P0로 선택하지 않음' : '관측 범위 안의 가격'}. `
      const detail = 'P0는 매수가가 아닌 09:00~09:10 관측 기준가. ' + openDetail +
        (observation.minute > OBS_START_MIN
          ? '이전 관측 분봉에는 0.40~1.20에 해당하는 가격이 없어 건너뜀. ' : '') +
        `${minuteLabel(observation.minute)} 분봉의 ${observation.field} ${priceLabel(observation.price)}를 P0로 확정` +
        '(분봉은 시간순, 각 봉은 시가→종가→고가→저가 순으로 0.40~1.20의 첫 값 선택). ' +
        (record.trades.some((trade) => trade.stopPolicy)
          ? `신규매수 제외선은 P0의 절반 ${priceLabel(saved.ownP0 * 0.5)}이며 손절선과 다름. ` +
            '각 실제 매수가가 P0 미만이면 가격 손절 없음, P0 이상이면 P0×9.91%를 0.01 단위로 내린 가격에 손절. '
          : `손절 기준가는 매수가가 아닌 P0의 절반 ${priceLabel(saved.ownP0 * 0.5)}. `) +
        '08:45~08:59와 야간장은 제외.'
      let maCross: ReturnType<typeof findMA120Cross> = null
      const maEntry = record.trades.find((trade) => trade.side === 'BUY' &&
        (trade.reason === 'PAIR_ENTRY_MA120_CROSS' || trade.reason === 'PAIR_ENTRY_MA5_MA120_CROSS'))
      if (maEntry) {
        const current = daySessionGrid(response.bars, !/^S1-v0\.[23456]:/.test(record.id))
        const prior = await loadAdjustedPrior(record, record.code, current[0]?.open ?? 0, signal)
        maCross = /^S1-v0\.[23456]:/.test(record.id) ? verifiedMainCross(record, response.bars, prior)
          : maEntry.reason === 'PAIR_ENTRY_MA5_MA120_CROSS'
          ? findMA5MA120Cross(response.bars, prior, saved.minute)
          : findMA120Cross(response.bars, prior, saved.minute, maEntry.stopPolicy ? 1e-9 : 0)
        if (!maCross || (saved.ma120CrossMinute != null && saved.ma120CrossMinute !== maCross.minute) ||
            (saved.ma120CrossClose != null && Math.abs(saved.ma120CrossClose - maCross.close) > 1e-9) ||
            (saved.ma120CrossValue != null && Math.abs(saved.ma120CrossValue - maCross.value) > 1e-9) ||
            (saved.ma120CrossMa5 != null && (maCross.ma5 == null || Math.abs(saved.ma120CrossMa5 - maCross.ma5) > 1e-9))) {
          throw new Error(`${dateLabel(record.date)} ${record.code}: 저장된 진입과 갭보정 MA120 돌파 시각을 확인할 수 없습니다.`)
        }
      }
      contexts.set(p0ExportKey(record), { minute: observation.minute, field: observation.field, dayOpen, detail, maCross })
      onProgress(++done, uniqueRecords.length)
    }
  }))
  return contexts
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

function usesFixedP0Pair(strategy: string) {
  return /^S1-v0\.[23456]$/.test(strategy)
}

function isHalfCutReverseStrategy(strategy: string) {
  return usesFixedP0Pair(strategy)
}

function stopPolicyLabel(trade: StrategyTrade) {
  if (trade.stopPolicy === 'AVG_P0_0991') {
    return trade.stopPrice != null
      ? `가격 손절선 ${priceLabel(trade.stopPrice)} · 종목 평균가 ≥ P0, P0×9.91%를 0.01 단위로 내림`
      : '가격 손절 없음 · 종목 평균가 < P0'
  }
  if (trade.stopPolicy === 'REV_DAY_LOW' && trade.stopPrice != null) {
    return `가격 손절선 ${priceLabel(trade.stopPrice)} · 전환매수 MA120 돌파봉 확정까지 관측한 당일 저가`
  }
  if (trade.stopPolicy === 'NO_PRICE_STOP') return '가격 손절 없음 · 실제 매수가 < P0'
  if (trade.stopPolicy === 'P0_0991_FLOOR' && trade.stopPrice != null) {
    return `가격 손절선 ${priceLabel(trade.stopPrice)} · 실제 매수가 ≥ P0, P0×9.91%를 0.01 단위로 내림`
  }
  return ''
}

function tradeReasonDetail(strategy: string, record: StrategyTradeRecord, trade: StrategyTrade) {
  const detail = trade.side === 'BUY'
    ? buyLogicDetail(strategy, record.callPut, trade.reason, record)
    : reasonDetail(trade.reason)
  if (!trade.stopPolicy) return detail
  if (strategy === 'S1-v3.5') {
    // base4: every basic-leg buy of a code (first share, ladder, switch) shares one average; the reversal leg is base3's.
    if (trade.stopPolicy === 'REV_DAY_LOW') {
      return detail + ' ' + stopPolicyLabel(trade) + '. 전환매수 몫은 base3와 같은 주문이며 자기 평균가 5배 익절·당일 저가 손절로 따로 청산.'
    }
    const buy = trade.side === 'BUY' ? BASE4_BUY[trade.reason] ?? detail : trade.reason === 'LAST_TRADE_CLOSE'
      ? '그날 마지막 실제 봉까지 남아, 패키지 규칙대로 그 봉 종가에 청산한 것으로 계산. 실제로는 사는 쪽이 없어 0원 결제될 수 있음.' : detail
    return buy + ' ' + stopPolicyLabel(trade) + '. 첫 몫·분할매수·전환 추가매수를 합친 종목 평균가로 함께 청산하며 같은 봉에서는 손절 우선. 거래량 한도 없이 체결한 것으로 계산.'
  }
  if (strategy === 'S1-v2.5') {
    // base3: the initial lots and their same-code re-cross add share one average; the reversal leg has its own exits.
    const stale = trade.side === 'SELL' && trade.reason === 'LAST_TRADE_CLOSE'
      ? ' 이 종목은 15:19까지 거래가 끊겨, 패키지 규칙대로 마지막 관측 종가(0.01)에 청산한 것으로 계산. 실제로는 사는 쪽이 없어 0원 결제될 수 있음.' : ''
    const group = trade.stopPolicy === 'REV_DAY_LOW'
      ? '전환매수 몫은 자기 평균가 5배 익절·당일 저가 손절로 따로 청산.'
      : '최초 매수분과 같은 종목 재돌파 추가분을 합친 평균가로 함께 청산하며 같은 봉에서는 손절 우선.'
    return detail + stale + ' ' + stopPolicyLabel(trade) + '. ' + group
  }
  if (/^S1-v1\.[2345]$/.test(strategy)) {
    // base2: one stop/target for the whole code, judged on its average fill price.
    return detail + ' ' + stopPolicyLabel(trade) + '. 같은 종목 청산은 먼저 산 lot부터 나눠 표시하며 같은 봉에서는 손절 우선.'
  }
  if (/^S1-v0\.[23456]$/.test(strategy)) {
    const exit = trade.reason.startsWith('TARGET_')
      ? '고가가 호가 단위로 올린 목표가를 1호가 초과해야 익절하며, 목표가와 발동 분봉 시가 중 높은 가격으로 청산.'
      : trade.reason === 'STOP_P0_0991' ? '손절 저가 도달 시 손절선·발동 분봉 시가·고가 중 최솟값에 청산.' : detail
    return (trade.side === 'BUY' ? detail + ' 수량은 매수원금 기준으로 정하고 원금과 수수료를 체결 후 차감하므로 남은 예산이 소액 음수일 수 있음.' : exit) +
      ' ' + stopPolicyLabel(trade) + '. 매수 다음 실제 분봉부터 검사하며 같은 봉에서는 손절 우선.'
  }
  return detail + ' ' + stopPolicyLabel(trade) + '. ' + (trade.side === 'BUY'
    ? '시가+1틱이 해당 분봉 고가를 넘으면 건너뜀. 매수 수수료를 포함하여 하루 공유 예산 500만원 이내. '
    : '') + '청산은 매수 다음 분봉부터 검사하며 같은 봉에서는 손절 우선.'
}

// base4 (S1-v3.5) basic-leg buys, backend/docs/S1_v3_base4.md.
const BASE4_BUY: Record<string, string> = {
  STANDARD_ENTRY: '매수 로직 — base4 첫 몫. base2 진입 신호봉(거래량 10 미만 포함) 다음 실제 분봉 시가에 첫 몫 19만원으로 살 수 있는 만큼(거래량 한도 없음, 11:00까지).',
  LADDER_ENTRY: '매수 로직 — base4 하락 분할매수. 보유 중 종가가 첫 매수가×(1−0.07×k) 이하가 되면 다음 실제 분봉 시가에 k번째 몫(k=1~14)을 삼. 몫마다 금액이 정해져 있고 한 몫으로 1계약도 못 사면 그 종목의 분할매수가 끝남.',
  SWITCH_ENTRY: '매수 로직 — base4 전환 추가매수(하루 한 번). 보유 종목 종가가 직전 종가와 평균가를 함께 넘고 그 봉에 전환 신호(MACD·스토캐스틱 골든크로스)가 있어, 다음 두 봉 시가에 남은 예산의 절반과 나머지를 삼. 이후 그날 최초 매수·분할매수 없음.',
}

// Use the exact recorded main-strategy signal.
// 이 종목(반대편) 매수"라는 방향 전제를 앞에 붙이고, 그 뒤에 체결 분기(아래/120돌파)를 설명한다.
function buyLogicDetail(
  strategy: string, callPut: string, reason: string,
  record?: StrategyTradeRecord,
) {
  const mechanic = /^S1-v0\.[23456]$/.test(strategy)
    ? (reason === 'PAIR_ENTRY_BELOW_P0' ? '판단 종가가 P0 미만이라 다음 실제 분봉부터 주문. ' : '판단 종가가 P0 이상이라 갭보정 MA120 종가 상향돌파 다음 실제 분봉부터 주문. ') +
      '시가 10.00 미만은 +0.01, 이상은 +0.05. 고가 초과 및 0.5×P0 이하 체결을 제외하고 거래량의 최대 10%씩 11:00까지 분할 매수.'
    : reasonDetail(reason)
  const signal = record?.pairSignal
  if (usesFixedP0Pair(strategy) && signal && reason.startsWith('PAIR_ENTRY')) {
    return (
      `${sideKo(callPut)} P0 ${signal.ownP0.toFixed(2)}의 반대 짝은 ` +
      `${signal.code}(${sideKo(signal.callPut)}, P0 ${signal.p0.toFixed(2)}). ` +
      `같은 만기·주차에서 ${signal.pairRule === 'exact_p0' ? 'P0가 같은' : 'P0가 가장 가까운'} 종목으로 고정. ` +
      `09:10 이후 처음 확인한 ${minuteLabel(signal.minute)} 종가 ${signal.close.toFixed(2)}가 반대 짝의 ` +
      `0.5×P0(${(signal.p0 * 0.5).toFixed(3)}) 이하가 되어 매수 신호 발생. ` +
      `이때 매수 종목 종가 ${signal.decisionClose.toFixed(2)}, 자신의 P0 ${signal.ownP0.toFixed(2)}. ` +
      mechanic
    )
  }
  if (usesFixedP0Pair(strategy) && reason.startsWith('PAIR_ENTRY')) {
    return `이 거래에는 실제 신호 짝 정보가 없습니다. 최신 ${strategy} 결과와 백엔드를 갱신한 뒤 확인해 주세요.`
  }
  return mechanic
}

// 사유 코드(영문)를 짧은 한글 태그로. CSV '사유' 컬럼에 쓴다(영어 노출 방지).
function reasonShort(reason: string): string {
  const target = reason.match(/^TARGET_(\d+)X(?:_ALL)?$/)
  if (target) return `${target[1]}배 익절`
  const average = reason.match(/^AVG_TARGET_(\d+)X$/)
  if (average) return `평균가 ${average[1]}배 익절`
  switch (reason) {
    case 'STANDARD_ENTRY':
      return '표준 후보 진입'
    case 'RECROSS_ENTRY':
      return '재돌파 추가매수'
    case 'LADDER_ENTRY':
      return '하락 분할매수'
    case 'SWITCH_ENTRY':
      return '전환 추가매수'
    case 'REVERSAL_ENTRY':
      return '전환매수 진입'
    case 'REV_TARGET_5X':
      return '전환매수 5배 익절'
    case 'REV_STOP_DAY_LOW':
      return '전환매수 당일저가 손절'
    case 'AVG_STOP_P0_0991':
      return '평균가 손절(P0×9.91%)'
    case 'TIME_1519':
      return '시간청산(15:19)'
    case 'PAIR_ENTRY_BELOW_P0':
      return 'P0 아래 진입'
    case 'PAIR_ENTRY_MA120_CROSS':
      return '120선 돌파 진입'
    case 'PAIR_ENTRY_MA5_MA120_CROSS':
      return 'MA5→MA120 돌파 진입'
    case 'STOP_HALF':
      return '0.5×P0 손절'
    case 'STOP_P0_0991':
      return 'P0×9.91% 손절'
    case 'LAST_TRADE_CLOSE':
      return '마지막 종가 청산'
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
  const average = reason.match(/^AVG_TARGET_(\d+)X$/)
  if (average) {
    return `익절: 확정봉 고가가 종목 평균 체결가×${average[1]}(10.00 이상은 0.05 단위 올림)보다 1호가 이상 높아 다음 실제 분봉 시가에 종목 전량 청산`
  }
  switch (reason) {
    case 'STANDARD_ENTRY':
      return (
        '매수 로직 — 표준 base 후보(P0·고정 짝·짝의 반토막·판단 종가<P0 또는 갭보정 MA120 돌파)의 신호봉 다음 실제 분봉 시가에 매수. ' +
        '수량은 신호봉 거래량÷10과 남은 예산÷(시가×250,000+500) 중 작은 값. 매수 수수료 포함 하루 예산(base2 500만원 · base3 최초 매수 380만원), 매도대금 재사용 없음.'
      )
    case 'RECROSS_ENTRY':
      return (
        '매수 로직 — base3 같은 종목 재돌파 추가매수. 최초 매수분을 보유한 종목의 종가가 P0의 절반 이하로 내려간 뒤 처음 다시 P0의 절반을 넘으면 ' +
        '다음 실제 분봉 시가에 추가 매수(종목당 하루 1회). 수량은 신호봉 거래량÷10에서 같은 봉 최초 매수 수량을 뺀 값과 남은 추가매수 예산 120만원 중 작은 값. ' +
        '신호봉에 청산 신호가 있거나 거래량 10 미만, 15:19 신호면 취소.'
      )
    case 'REVERSAL_ENTRY':
      return (
        '매수 로직 — base3 독립 전환매수. 그날 최초 매수 첫 체결의 반대편에서 MA120 상향돌파 종가가 0.40~1.20인 종목을 다음 실제 분봉 시가에 봉당 최대 3계약씩 15:19 전까지 매수. ' +
        '하루 예산 500만원을 최초 매수·재돌파 추가매수와 따로 씀.'
      )
    case 'REV_TARGET_5X':
      return '익절: 전환매수 몫의 평균 체결가×5를 확정봉 고가가 넘어 다음 실제 분봉 시가에 전량 청산'
    case 'REV_STOP_DAY_LOW':
      return '손절: 확정봉 저가가 MA120 돌파봉 확정까지 관측한 당일 저가에 닿아 다음 실제 분봉 시가에 전량 청산'
    case 'AVG_STOP_P0_0991':
      return '손절: 종목 평균 체결가가 P0 이상이고 확정봉 저가가 floor(P0×9.91%) 0.01 단위 손절선에 닿아 다음 실제 분봉 시가에 종목 전량 청산'
    case 'TIME_1519':
      return '시간청산: 15:19 봉에서 남은 수량을 청산(다음 봉이 없어 마지막 실제 종가)'
    case 'PAIR_ENTRY_BELOW_P0':
      return (
        '매수 로직 — 판단 분봉 종가가 기준가 P0보다 낮아 아래 분기로 결정. 종가 확인 후 ' +
        '다음 거래 가능 분봉부터 시가+1틱으로 주문하고, 분봉 거래량의 최대 10%씩 나누어 매수. ' +
        '0.5×P0 이하 체결은 제외하며, 11시 이후 신규매수 없음.'
      )
    case 'PAIR_ENTRY_MA120_CROSS':
      return (
        '매수 로직 — 판단 분봉 종가가 P0 이상이라 위 분기로 결정. 갭보정 120분 이동평균선 ' +
        '상향돌파가 종가로 확인된 다음 거래 가능 분봉부터 시가+1틱으로 주문하고, 분봉 거래량의 ' +
        '최대 10%씩 나누어 매수. 0.5×P0 이하 체결은 제외하며, 11시 이후 신규매수 없음.'
      )
    case 'PAIR_ENTRY_MA5_MA120_CROSS':
      return (
        '매수 로직 — 판단 분봉 종가가 P0 이상이라 이평 돌파 분기로 결정. 갭보정 MA5가 MA120을 ' +
        '상향돌파(직전 MA5≤MA120, 현재 MA5>MA120)한 완성 분봉을 확인한 다음 거래 가능 분봉부터 ' +
        '시가+1틱으로 주문하고, 분봉 거래량의 최대 10%씩 나누어 매수. ' +
        '0.5×P0 이하 체결은 제외하며, 11시 이후 신규매수 없음.'
      )
    case 'STOP_HALF':
      return '손절: 저가가 P0의 절반(0.5×P0) 이하로 닿아 전량 손절'
    case 'STOP_P0_0991':
      return '손절: 실제 매수가가 P0 이상인 체결의 저가가 floor(P0×0.0991÷0.01)×0.01에 닿아 해당 체결 전량 청산'
    case 'LAST_TRADE_CLOSE':
      return '청산: 매수 다음 분봉부터 익절·적용 가능한 손절에 닿지 않아 마지막 실제 거래 분봉 종가로 청산'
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
  p0Contexts: Map<string, P0ExportContext>,
  source?: Pick<StrategyTradeRecordsResponse, 'dataRevision' | 'dataUpdatedAt'>,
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
    '본종목P0',
    '신호종목코드',
    '신호P0',
    '반토막신호시각',
    '짝선정',
    '본종목P0확정시각',
    '본종목P0선택가격종류',
    '본종목09시시가',
    '본종목손절기준가',
    '본종목P0선정자세히',
    '진입시각',
    '청산시각',
    'MA120돌파확인시각',
    'MA120돌파봉종가',
    '돌파당시갭보정MA120',
    '최초주문가능시각',
    '차트마커',
    '결과갱신시각',
    '결과ID',
    '체결연결ID',
    '대응매수시각',
    '대응매수가',
    '대응매수원가(수수료포함)',
    '실현손익(원)',
    '실현수익률(%)',
  ]
  const isMain = /^S1-v0\.[23456]$/.test(strategy)
  if (isMain) header.push('체결모형', '목표배수', '매수활성화시각', '실제매수원본파일', '실제매수원본행', '실제매도원본파일', '실제매도원본행', '당일주문순서', '주문전예산', '주문후예산', '예산제한수량(수수료제외)', '거래량제한수량', '익절목표가격', 'MA계산전일', 'MA계산전일종목')
  const rows: string[] = [header.join(',')]
  for (const record of records) {
    const p0Context = p0Contexts.get(p0ExportKey(record))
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
          Number(trade.price.toFixed(4)),
          trade.quantity,
          Math.round(trade.principal),
          Math.round(trade.fee),
          Math.round(trade.cashFlow),
          reasonShort(trade.reason),
          tradeReasonDetail(strategy, record, trade),
          Math.round(record.pnl),
          record.pairSignal?.ownP0 ?? '',
          record.pairSignal?.code ?? '',
          record.pairSignal?.p0 ?? '',
          record.pairSignal ? minuteLabel(record.pairSignal.minute) : '',
          record.pairSignal
            ? record.pairSignal.pairRule === 'exact_p0' ? '동일 P0' : '가장 가까운 P0'
            : '',
          record.pairSignal ? minuteLabel(record.pairSignal.ownP0Minute) : '',
          p0Context?.field ?? '',
          p0Context?.dayOpen ?? '',
          trade.stopPolicy ? trade.stopPrice ?? ''
            : record.pairSignal ? Number((record.pairSignal.ownP0 * 0.5).toFixed(4)) : '',
          p0Context?.detail ?? '',
          trade.side === 'BUY' ? minuteLabel(trade.minute) : '',
          trade.side !== 'BUY' ? minuteLabel(trade.minute) : '',
          record.pairSignal?.ma120CrossMinute
            ? minuteLabel(record.pairSignal.ma120CrossMinute)
            : p0Context?.maCross ? minuteLabel(p0Context.maCross.minute)
              : trade.reason === 'PAIR_ENTRY_BELOW_P0' ? '해당 없음(P0 아래 진입)' : '',
          record.pairSignal?.ma120CrossClose ?? p0Context?.maCross?.close ?? '',
          record.pairSignal?.ma120CrossValue ?? p0Context?.maCross?.value ?? '',
          record.pairSignal?.orderReadyMinute ? minuteLabel(record.pairSignal.orderReadyMinute)
            : p0Context?.maCross ? minuteLabel(p0Context.maCross.orderReadyMinute)
              : record.pairSignal ? minuteLabel(nextMinute(record.pairSignal.minute)) : '',
          trade.side === 'BUY' || trade.side === 'SELL' ? tradeMarkerLabel(trade) : '',
          resultUpdatedLabel(source?.dataUpdatedAt),
          source?.dataRevision ?? '',
          trade.executionId ?? '',
          trade.entryMinute != null ? minuteLabel(trade.entryMinute) : '',
          trade.entryPrice ?? '',
          trade.entryCashCost ?? '',
          trade.realizedPnl ?? '',
          trade.realizedReturnPct != null ? Number(trade.realizedReturnPct.toFixed(6)) : '',
          ...(isMain ? [
            trade.executionContext?.mode === 'range_adjusted' ? '원봉 시가 반영' : '',
            trade.executionContext?.targetMultiple ?? '',
            trade.executionContext?.activationMinute ? minuteLabel(trade.executionContext.activationMinute) : '',
            trade.executionContext?.sourceBuyFile ?? '', trade.executionContext?.sourceBuyRow ?? '',
            trade.executionContext?.sourceSellFile ?? '', trade.executionContext?.sourceSellRow ?? '',
            trade.executionContext?.orderSequence ?? '', trade.executionContext?.budgetBefore ?? '',
            trade.executionContext?.budgetAfter ?? '', trade.executionContext?.quantityByBudget ?? '',
            trade.executionContext?.quantityByVolume ?? '', trade.executionContext?.targetPrice ?? '',
            record.pairSignal?.ma120PriorDate ? dateLabel(record.pairSignal.ma120PriorDate) : '',
            record.pairSignal?.ma120PriorCode ?? '',
          ] : []),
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
  allowedStrategies?: string[]
  summaryOverride?: StrategyTradeRecordsResponse['summary']
}

export function StrategyTradeInspector({
  selection = null,
  strategyVersion,
  onStrategyChange,
  allowedDates,
  allowedStrategies,
  summaryOverride,
}: StrategyTradeInspectorProps) {
  const [strategy, setStrategy] = useState(
    strategyVersion ?? 'S1-v0.2',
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
  const [chartContract, setChartContract] = useState<OptionContract | null>(null)
  const [priorBars, setPriorBars] = useState<OptionBar[]>([])
  const [priorBarsLoading, setPriorBarsLoading] = useState(false)
  const [priorBarsError, setPriorBarsError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  // 갭보정(전일 접합) 표시 토글 — 전일 데이터가 있을 때만 의미가 있다.
  const [gapAdjust, setGapAdjust] = useState(true)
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
  const [csvDownloading, setCsvDownloading] = useState(false)
  const [csvError, setCsvError] = useState('')
  const [csvProgress, setCsvProgress] = useState({ done: 0, total: 0 })
  const csvControllerRef = useRef<AbortController | null>(null)
  useEffect(() => () => {
    csvControllerRef.current?.abort()
    csvControllerRef.current = null
  }, [])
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
  // Use the exact recorded main-strategy signal.
  const isHalfCutReverse = isHalfCutReverseStrategy(strategy)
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
    setError('')
    fetchStrategyTradeRecords(strategy, lossesOnly, controller.signal)
      .then((response) => {
        if (!active) return
        setData((current) => current?.strategyVersion === response.strategyVersion &&
          current.lossesOnly === response.lossesOnly && current.executionProfitAvailable === response.executionProfitAvailable && response.dataRevision &&
          current.dataRevision === response.dataRevision ? current : response)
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
  }, [strategy, lossesOnly, refreshKey])

  useEffect(() => {
    const refresh = () => setRefreshKey((value) => value + 1)
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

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
      (data?.strategyVersion === strategy ? data.records : []).filter(
        (record) =>
          (allowedDateSet === null || allowedDateSet.has(record.date)) &&
          (selectedYear === 'ALL' ||
            record.date.slice(0, 4) === selectedYear) &&
          (tradeFilter === 'all' ||
            (tradeFilter === 'loss' ? record.pnl < 0 : record.pnl > 0)),
      ),
    [allowedDateSet, data, selectedYear, tradeFilter, strategy],
  )
  const displayedSummary = summaryOverride ?? data?.summary

  const handleDownloadCsv = useCallback(async () => {
    if (visibleRecords.length === 0 || csvControllerRef.current) return
    const controller = new AbortController()
    csvControllerRef.current = controller
    setCsvDownloading(true)
    setCsvError('')
    setCsvProgress({ done: 0, total: 0 })
    const filterTag =
      tradeFilter === 'loss'
        ? '손실'
        : tradeFilter === 'profit'
          ? '수익'
          : '전체'
    const yearTag = selectedYear === 'ALL' ? '전체기간' : `${selectedYear}년`
    const filename = `${strategy}_진입청산_${yearTag}_${filterTag}.csv`
    try {
      // A backtest may have been regenerated while this screen was open.
      const latest = await fetchStrategyTradeRecords(strategy, lossesOnly, controller.signal)
      const records = latest.records.filter((record) =>
        (allowedDateSet === null || allowedDateSet.has(record.date)) &&
        (selectedYear === 'ALL' || record.date.startsWith(selectedYear)) &&
        (tradeFilter === 'all' || (tradeFilter === 'loss' ? record.pnl < 0 : record.pnl > 0)))
      if (/^(?:S[89]-v0\.[234]|S1[01]-v0\.[2345])$/.test(strategy) && records.some((record) => record.trades.some(
        (trade) => trade.side === 'SELL' && (trade.realizedPnl == null || !trade.executionId),
      ))) throw new Error('거래별 실현손익을 받지 못했습니다. 백엔드 재시작 후 다시 내려받으세요.')
      setData((current) => latest.dataRevision && current?.dataRevision === latest.dataRevision &&
        current.strategyVersion === latest.strategyVersion && current.lossesOnly === latest.lossesOnly &&
        current.executionProfitAvailable === latest.executionProfitAvailable ? current : latest)
      if (records.length === 0) throw new Error('최신 결과에는 현재 조건에 맞는 거래가 없습니다.')
      const contexts = await loadP0ExportContexts(records, controller.signal, (done, total) => {
        if (!controller.signal.aborted) setCsvProgress({ done, total })
      })
      controller.signal.throwIfAborted()
      const confirmed = await fetchStrategyTradeRecords(strategy, lossesOnly, controller.signal)
      if (latest.dataRevision && confirmed.dataRevision !== latest.dataRevision) {
        setData(confirmed)
        throw new Error('다운로드 준비 중 백테스트 결과가 갱신됐습니다. 최신 차트를 확인한 뒤 다시 내려받으세요.')
      }
      const revisionTag = latest.dataRevision?.slice(0, 8) ?? new Date().toISOString().replace(/[:.]/g, '-')
      triggerCsvDownload(filename.replace(/\.csv$/, `_${revisionTag}.csv`), buildTradesCsv(records, strategy, contexts, latest))
    } catch (reason) {
      if (!controller.signal.aborted) {
        setCsvError(reason instanceof Error ? reason.message : 'P0 선정 근거를 조회하지 못했습니다.')
      }
      controller.abort()
    } finally {
      if (csvControllerRef.current === controller) {
        csvControllerRef.current = null
        setCsvDownloading(false)
      }
    }
  }, [selectedYear, strategy, tradeFilter, visibleRecords, lossesOnly, allowedDateSet])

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
      setChartContract(null)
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
    setChartContract(null)
    // oxlint-disable-next-line react/set-state-in-effect
    setPriorBars([])
    setPriorBarsLoading(true)
    setPriorBarsError('')
    fetchBars(
      selectedRecord.date,
      selectedRecord.code,
      'day',
      controller.signal,
      true,
    )
      .then((response) => {
        if (!active) return
        if (/^S1-v0\.[23456]$/.test(strategy)) response.bars = mainSourceBars(response.bars)
        setBars(response.bars)
        setChartContract(response.contract)
        setSelectedMarkerId('')
        // 전일(이전 거래일)이 있으면 갭보정해 붙인다(야간 제외 day series).
        const currentFirstOpen =
          response.bars.find(
            (bar) => !bar.synthetic && bar.sortKey >= DAY_OPEN_MINUTE,
          )?.open ?? 0
        loadAdjustedPrior(selectedRecord, selectedRecord.code, currentFirstOpen, controller.signal)
          .then((adjusted) => {
            if (!active) return
            setPriorBars(adjusted)
          })
          .catch((reason: unknown) => {
            if (
              active &&
              !(reason instanceof DOMException && reason.name === 'AbortError')
            ) {
              setPriorBars([])
              setPriorBarsError('전일 분봉을 불러오지 못해 갭보정 MA120을 대조할 수 없습니다. 거래 갱신 후 다시 확인해 주세요.')
            }
          })
          .finally(() => { if (active) setPriorBarsLoading(false) })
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
          setChartContract(null)
          setPriorBars([])
          setPriorBarsLoading(false)
        }
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [selectedRecord, strategy])

  // Use the exact recorded main-strategy signal.
  // Opposite charts keep the saved pair.
  useEffect(() => {
    if (!selectedRecord || !isHalfCutReverse || !showOpposite) {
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
        const boughtContract = resp.contracts.find(
          (contract) => contract.code === selectedRecord.code,
        )
        if (!boughtContract) {
          throw new Error('매수 종목의 만기·주차 정보를 확인할 수 없습니다')
        }
        let best: {
          contract: typeof boughtContract
          bars: OptionBar[]
          p0: number
        } | null = null
        const savedSignal = selectedRecord.pairSignal
        if (usesFixedP0Pair(strategy)) {
          // Use the exact recorded main-strategy signal.
          if (!savedSignal) {
            throw new Error('이 거래에 저장된 반대 짝 정보가 없습니다. 최신 main 결과와 백엔드를 갱신해 주세요.')
          }
          const signalContract = resp.contracts.find(
            (contract) => contract.code === savedSignal.code,
          )
          if (
            !signalContract || signalContract.callPut !== oppCp ||
            signalContract.callPut !== savedSignal.callPut ||
            signalContract.series !== boughtContract.series ||
            signalContract.productKind !== boughtContract.productKind ||
            signalContract.series !== savedSignal.series ||
            signalContract.productKind !== savedSignal.productKind
          ) {
            throw new Error('저장된 신호 종목의 만기·주차·콜풋이 매수 종목과 맞지 않습니다')
          }
          const response = await fetchBars(date, savedSignal.code, 'day', controller.signal, true)
          if (/^S1-v0\.[23456]$/.test(strategy)) response.bars = mainSourceBars(response.bars)
          const actualP0 = computeP0(response.bars)
          const signalBar = response.bars.find(
            (bar) => !bar.synthetic && bar.sortKey === savedSignal.minute,
          )
          if (
            actualP0 == null || Math.abs(actualP0 - savedSignal.p0) > 1e-9 ||
            computeHalfMinute(response.bars, actualP0) !== savedSignal.minute ||
            !signalBar || Math.abs(signalBar.close - savedSignal.close) > 1e-9
          ) {
            throw new Error('저장된 반토막 신호와 원본 분봉이 일치하지 않습니다')
          }
          best = { contract: signalContract, bars: response.bars, p0: actualP0 }
        }
        if (!best) throw new Error('반대편 P0를 산출할 수 없습니다')
        // 갭보정용 전일(바로 전 거래일) 분봉도 함께 받아둔다(토글 시 사용).
        let priorBars: OptionBar[] = []
        try {
          const firstOpen =
            best.bars.find(
              (bar) => !bar.synthetic && bar.sortKey >= DAY_OPEN_MINUTE,
            )?.open ?? 0
          priorBars = await loadAdjustedPrior(selectedRecord, best.contract.code, firstOpen, controller.signal, true)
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
  }, [selectedRecord, isHalfCutReverse, showOpposite, strategy])

  // 반대편 차트 표시용 bars(09:00~, 갭보정 토글 반영) + P0·반토막 가격선/마커
  const oppositeChartBars = useMemo(() => {
    if (!oppositeRep) return []
    const current = daySessionGrid(oppositeRep.bars, !/^S1-v0\.[23456]$/.test(strategy))
    return gapAdjust && oppositeRep.priorBars.length > 0
      ? [...oppositeRep.priorBars, ...current]
      : current
  }, [gapAdjust, oppositeRep, strategy])
  const oppositeMaBars = useMemo(() => usesFixedP0Pair(strategy) && oppositeRep
    ? [...oppositeRep.priorBars, ...daySessionGrid(oppositeRep.bars, !/^S1-v0\.[23456]$/.test(strategy))]
    : undefined, [strategy, oppositeRep])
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
        title: `0.5×P0 ${(0.5 * oppositeRep.p0).toFixed(3)}`,
      },
    ]
  }, [oppositeRep])
  const oppositeMarkers = useMemo<OptionChartMarker[]>(() => {
    if (!oppositeRep || oppositeRep.halfMinute == null) return []
    const half = oppositeRep.halfMinute
    // 정확히 그 분봉이 있으면 거기에, 없으면(합성봉 등) 그 분 이후 가장 가까운
    // 실제봉에 붙여 '반토막' 마커가 항상 보이게 한다.
    const currentBars = oppositeRep.bars.filter(
      (item) => !item.synthetic && item.sortKey >= DAY_OPEN_MINUTE,
    )
    const exact = currentBars.find((item) => item.sortKey === half)
    const bar =
      exact ??
      currentBars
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
  }, [oppositeRep])

  const markerDetails = useMemo(() => selectedRecord
    ? buildTradeMarkerDetails(selectedRecord, bars) : [], [bars, selectedRecord])

  const fillMarkers = useMemo(() => markerDetails.map((item) => item.marker), [markerDetails])
  const markers = useMemo(
    () => {
      const cross = selectedRecord ? buildMA120SignalMarker(selectedRecord, bars) : null
      return [...markerDetails.map((item) => item.marker), ...(cross ? [cross] : [])]
        .sort((left, right) => left.time - right.time)
    },
    [markerDetails, selectedRecord, bars],
  )
  const tradeTimeRange = useMemo<ChartTimeRange | null>(() => {
    if (!selectedRecord) return null
    const from = Date.parse(`${dateLabel(selectedRecord.date)}T09:00:00+09:00`) / 1000
    const end = selectedRecord.lastMinute
    const last = Math.floor(end / 100) * 60 + end % 100
    const to = from + (Math.min(15 * 60 + 19, Math.max(last + 15, 10 * 60)) - 9 * 60) * 60
    return { from: from as ChartTimeRange['from'], to: to as ChartTimeRange['to'] }
  }, [selectedRecord])
  // 차트 표시용: 당일(09:00~)만 보이는 게 기본. 갭보정 토글을 켜고 전일 데이터가
  // 있으면 전일(갭보정)을 앞에 이어붙인다. 마커·P0 등은 당일 bars로 계산하므로
  // 전일을 붙여도 체결가·판단가는 그대로다. 09:00 이전(장전)·야간은 화면에서 제외.
  const chartBars = useMemo(() => {
    const current = daySessionGrid(bars, !/^S1-v0\.[23456]$/.test(strategy))
    return gapAdjust && priorBars.length > 0
      ? [...priorBars, ...current]
      : current
  }, [bars, priorBars, gapAdjust, strategy])
  const strategyMaBars = useMemo(() => usesFixedP0Pair(strategy)
    ? [...priorBars, ...daySessionGrid(bars, !/^S1-v0\.[23456]$/.test(strategy))]
    : undefined, [strategy, priorBars, bars])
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
  const currentP0 = selectedRecord?.pairSignal?.ownP0 ?? computeP0(bars)
  const currentMaCross = useMemo(() => {
    if (!usesFixedP0Pair(strategy) || !firstBuy ||
        !['PAIR_ENTRY_MA120_CROSS', 'PAIR_ENTRY_MA5_MA120_CROSS'].includes(firstBuy.reason) || !selectedRecord?.pairSignal) return null
    const saved = selectedRecord.pairSignal
    const ma5Cross = firstBuy.reason === 'PAIR_ENTRY_MA5_MA120_CROSS'
    return saved.ma120CrossMinute != null && saved.ma120CrossClose != null && saved.ma120CrossValue != null &&
        (!ma5Cross || saved.ma120CrossMa5 != null)
      ? { minute: saved.ma120CrossMinute, close: saved.ma120CrossClose, value: saved.ma120CrossValue, ma5: ma5Cross ? saved.ma120CrossMa5 : null }
      : ma5Cross ? findMA5MA120Cross(bars, priorBars, saved.minute) : findMA120Cross(bars, priorBars, saved.minute, firstBuy?.stopPolicy ? 1e-9 : 0)
  }, [strategy, firstBuy, selectedRecord, bars, priorBars])
  const chartAuditError = useMemo(() => {
    if (!selectedRecord || bars.length === 0 || priorBarsLoading || priorBarsError) return ''
    const fills = selectedRecord.trades.filter((trade) => trade.side === 'BUY' || trade.side === 'SELL')
    if (markerDetails.length !== fills.length) return '체결 시각과 일치하는 실제 분봉이 없어 일부 마커를 표시하지 못했습니다.'
    if (!usesFixedP0Pair(strategy) || !firstBuy || !selectedRecord.pairSignal ||
        !['PAIR_ENTRY_MA120_CROSS', 'PAIR_ENTRY_MA5_MA120_CROSS'].includes(firstBuy.reason)) return ''
    const actual = /^S1-v0\.[23456]$/.test(strategy) ? verifiedMainCross(selectedRecord, bars, priorBars)
      : firstBuy.reason === 'PAIR_ENTRY_MA5_MA120_CROSS'
      ? findMA5MA120Cross(bars, priorBars, selectedRecord.pairSignal.minute)
      : findMA120Cross(bars, priorBars, selectedRecord.pairSignal.minute, firstBuy?.stopPolicy ? 1e-9 : 0)
    if (!actual || !currentMaCross || actual.minute !== currentMaCross.minute ||
        Math.abs(actual.close - currentMaCross.close) > 1e-9 ||
        Math.abs(actual.value - currentMaCross.value) > 1e-9) {
      return '저장된 돌파 기록과 차트의 갭보정 MA120이 일치하지 않습니다. 거래 갱신 후 확인해 주세요.'
    }
    return ''
  }, [selectedRecord, bars, priorBarsLoading, priorBarsError, markerDetails, strategy, firstBuy, priorBars, currentMaCross])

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
    if (selectedRecord?.pairSignal) {
      const p0 = selectedRecord.pairSignal.ownP0
      const conditionalStops = selectedRecord.trades.filter((trade) => trade.side === 'BUY' && trade.stopPolicy)
      result.unshift(
        { price: p0, color: '#334155', title: `매수 종목 P0 ${p0.toFixed(2)}` },
        { price: p0 * 0.5, color: '#dc2626', title: `${conditionalStops.length ? '매수제외선 ' : ''}0.5×P0 ${(p0 * 0.5).toFixed(3)}` },
      )
      for (const price of new Set(conditionalStops.flatMap((trade) => trade.stopPrice != null ? [trade.stopPrice] : []))) {
        result.push({ price, color: '#b91c1c', title: `가격 손절선 ${priceLabel(price)} · P0×9.91%` })
      }
    }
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
            거래를 선택하면 실제 매수·매도 분봉을 표시합니다. 주황 원은 120분선 돌파 확인,
            B1 120은 돌파 확인 이후 실제 매수이며, B1 P0는 P0 아래 분기 매수입니다.
          </p>
        </div>
        <div className="strategy-trade-controls">
          <label>
            <span>전략</span>
            <select
              value={strategy}
              disabled={csvDownloading}
              onChange={(event) =>
                handleStrategyChange(event.target.value)
              }
            >
              {(data?.strategies ?? [
                {
                  version: 'S1-v0.2',
                  label: 'S1-v0.2 main',
                },
              ]).filter((item) => !allowedStrategies || allowedStrategies.includes(item.version)).map((item) => (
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
              disabled={csvDownloading}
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
              disabled={csvDownloading}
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
          <button type="button" className="trade-csv-download"
            onClick={() => setRefreshKey((value) => value + 1)} disabled={loading || csvDownloading}>
            거래 갱신
          </button>
          <button
            type="button"
            className="trade-csv-download"
            onClick={handleDownloadCsv}
            disabled={loading || csvDownloading || visibleRecords.length === 0}
            title="현재 화면에 보이는 거래의 진입·청산 시점과 P0 선정 근거를 엑셀(CSV)로 내려받습니다"
          >
            {csvDownloading
              ? `최신 거래·이평 확인 중 ${csvProgress.done}/${csvProgress.total}`
              : '진입·청산 CSV 내려받기'}
          </button>
          {csvError && <span role="alert">CSV 다운로드 실패: {csvError}</span>}
        </div>
      </div>

      {data?.dataRevision && (
        <p className="strategy-trade-data-version">
          거래 결과 {resultUpdatedLabel(data.dataUpdatedAt)}
          {' · '}결과 ID {data.dataRevision} · CSV에도 같은 결과 ID가 기록됩니다.
        </p>
      )}
      {data?.executionProfitAvailable && (
        <p className="strategy-trade-data-version">
          CSV의 실현손익은 청산 행에만 기록하며 매수·매도 수수료를 모두 포함합니다.
          실현손익 열을 합산하세요. 캠페인순손익은 같은 종목의 합계가 각 행에 반복됩니다.
        </p>
      )}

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
            {data.strategies.filter((item) => !allowedStrategies || allowedStrategies.includes(item.version)).map((item) => (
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
                    {strategy} · {dateLabel(selectedRecord.date)} {selectedRecord.callPut}
                  </strong>
                  <span>{selectedRecord.code}</span>
                </div>
                <div>
                  <small>캠페인 손익</small>
                  <strong>{money(selectedRecord.pnl, true)}</strong>
                </div>
              </div>
              <div className="opposite-chart-meta">
                <span>현재 매매 옵션 · {selectedRecord.callPut}</span>
                <span>{selectedRecord.code}</span>
                {chartContract?.code === selectedRecord.code && (
                  <>
                    <span>행사가 {chartContract.strike}</span>
                    <span>주차 {chartContract.series}</span>
                  </>
                )}
                {currentP0 != null && (
                  <>
                    <span>P0 {priceLabel(currentP0)}</span>
                    {selectedRecord.pairSignal && (
                      <span>P0 확정 {minuteLabel(selectedRecord.pairSignal.ownP0Minute)}</span>
                    )}
                    <span>{firstBuy?.stopPolicy ? '매수 제외선 ' : ''}0.5×P0 {priceLabel(currentP0 * 0.5)}</span>
                  </>
                )}
              </div>
              {isHalfCutReverse && firstBuy && (
                <div className="strategy-chart-branch">
                  <strong>이 거래의 진입 사유: {reasonShort(firstBuy.reason)}</strong>
                  {firstBuy.stopPolicy && <span>첫 체결: {stopPolicyLabel(firstBuy)}</span>}
                  {selectedRecord.pairSignal && (
                    <span>
                      {minuteLabel(selectedRecord.pairSignal.minute)} 반대편 신호 확인 ·{' '}
                      매수 대상 당시 종가 {priceLabel(selectedRecord.pairSignal.decisionClose)}{' '}
                      {selectedRecord.pairSignal.decisionClose < selectedRecord.pairSignal.ownP0 ? '<' : '≥'}{' '}
                      자신의 P0 {priceLabel(selectedRecord.pairSignal.ownP0)}
                    </span>
                  )}
                  <span>
                    {minuteLabel(firstBuy.minute)} 매수 · 체결가 {priceLabel(firstBuy.price)}
                    {firstBuy.reason === 'PAIR_ENTRY_MA5_MA120_CROSS'
                      ? ' · 갭보정 MA5가 MA120을 상향돌파한 완성 봉 확인 후 주문'
                      : firstBuy.reason === 'PAIR_ENTRY_MA120_CROSS'
                      ? ' · 가격의 갭보정 120분선 상향돌파 확인 후 주문'
                      : firstBuy.reason === 'PAIR_ENTRY_BELOW_P0'
                        ? ' · P0 아래 분기: 120분선 돌파를 기다리지 않음'
                        : ''}
                  </span>
                  {currentMaCross && (
                    <span>
                      {firstBuy.reason === 'PAIR_ENTRY_MA5_MA120_CROSS' ? '갭보정 MA5→MA120' : '가격→갭보정 MA120'} 돌파 확인 {minuteLabel(currentMaCross.minute)}
                      {currentMaCross.ma5 != null && <> · MA5 {priceLabel(currentMaCross.ma5)}</>}
                      {' · '}당시 MA120 {priceLabel(currentMaCross.value)}
                      {' · '}확인봉 종가(참고) {priceLabel(currentMaCross.close)}
                    </span>
                  )}
                  <span>주황 원: 돌파 확인 · B1 120: 돌파 분기 매수 · B1 P0: P0 아래 분기 매수 · S2: 매도</span>
                  <button type="button" onClick={() => setSyncRange(tradeTimeRange)}>매매 구간 보기</button>
                </div>
              )}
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
                  <span>갭보정(전일 접합, 야간 제외){usesFixedP0Pair(strategy) ? ' · 매매판정 이평은 항상 갭보정 기준' : ''}</span>
                </label>
              )}
              {priorBarsLoading && <div className="market-context-loading">전일 분봉으로 갭보정 MA120을 확인하고 있습니다.</div>}
              {(priorBarsError || chartAuditError) && <div className="analysis-error" role="alert">{priorBarsError || chartAuditError}</div>}
              <OptionChart
                key={`option:${selectedRecord.id}`}
                bars={chartBars}
                maBars={strategyMaBars}
                enabledMas={enabledMas}
                maLabelsPosition="top"
                markers={markers}
                priceLines={chartPriceLines}
                onMarkerClick={handleMarkerClick}
                syncRange={syncRange}
                onSyncRangeChange={setSyncRange}
                syncCrosshairTime={syncCrosshairTime}
                onSyncCrosshairTimeChange={setSyncCrosshairTime}
                showViewportControls
                initialRange={isHalfCutReverse ? tradeTimeRange : undefined}
              />
              {isHalfCutReverse && (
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
                          거래에 사용한 반대편 신호 종목을 확인하는 중입니다.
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
                            {selectedRecord.pairSignal && (
                              <span>
                                같은 만기·주차 {selectedRecord.pairSignal.series} · 매수 종목 P0{' '}
                                {selectedRecord.pairSignal.ownP0.toFixed(2)} →{' '}
                                {selectedRecord.pairSignal.pairRule === 'exact_p0'
                                  ? '동일 P0 짝' : '가장 가까운 P0 짝'}
                              </span>
                            )}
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
                            maBars={oppositeMaBars}
                            enabledMas={enabledMas}
                            maLabelsPosition="top"
                            markers={oppositeMarkers}
                            priceLines={oppositePriceLines}
                            syncRange={syncRange}
                            onSyncRangeChange={setSyncRange}
                            syncCrosshairTime={syncCrosshairTime}
                            onSyncCrosshairTimeChange={setSyncCrosshairTime}
                            showViewportControls
                            initialRange={tradeTimeRange}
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
                  tradeMarkers={fillMarkers}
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
                      <small>{reasonShort(trade.reason)}</small>
                      {trade.realizedPnl != null && <small>실현손익 {money(trade.realizedPnl, true)}</small>}
                    </button>
                  )
                })}
              </div>
              {selectedTrade && (
                <div className="selected-trade-detail">
                  <strong>{tradeLabel(selectedTrade)}</strong>
                  {selectedTrade.stopPolicy && <span>{stopPolicyLabel(selectedTrade)}</span>}
                  <span>
                    {minuteLabel(selectedTrade.minute)} ·{' '}
                    {reasonShort(selectedTrade.reason)} · 수수료{' '}
                    {money(selectedTrade.fee)}
                  </span>
                  {selectedTrade.realizedPnl != null && (
                    <span>실현손익 {money(selectedTrade.realizedPnl, true)} · 매수·매도 수수료 포함
                      {selectedTrade.entryMinute != null && ` · 대응 매수 ${minuteLabel(selectedTrade.entryMinute)}`}
                    </span>
                  )}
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
