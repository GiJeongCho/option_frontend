import type {
  BarsResponse,
  ContractsResponse,
  MarketContextResponse,
  MultipleChartsContractsResponse,
  MultipleChartsSummaryResponse,
  MultipleTradeDays,
  OptionSeriesBarsResponse,
  Session,
  StrategyComparisonResponse,
  StrategyLogicResponse,
  StrategySeedBacktestResponse,
  StrategyTradeRecordsResponse,
  StrategyVersionCatalogResponse,
  StrategyVersionDetailResponse,
} from './types'

import { bundledStrategyLogicDocument } from './strategyLogicDocuments'
import { strategyNameOf } from './strategyVersions'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export type PaperProvider = 'kis' | 'db'
const paperPath = (provider: PaperProvider) => '/api/paper' + (provider === 'db' ? '/db' : '')

export interface PaperStrategyChoice {
  canChange: boolean; refusal: string | null
  versions: { version: string; base: string; name: string; multiple: number }[]
}

/** base3 (S1-v2.5): the independent reversal leg, armed by the day's first base3 initial fill; null for other strategies. */
export interface PaperReversalStatus {
  active: boolean; detail?: string; side?: 'CALL' | 'PUT'; start?: number; trigger?: string
  first?: { minute: number; code: string } | null; anchors?: number; watch?: number; subscribed?: number
  refilling?: number; budgetUsed?: number | null
}

/** base3 (S1-v2.5): today's same-code P0/2 re-cross adds (120만원) and each code's decision; null for other strategies. */
export interface PaperRecrossStatus {
  budget: number; budgetUsed: number
  decided: { code: string; minute: number; down: number; close: string; previous: string; volume: number; p0: string
    outcome: 'ORDERED' | 'MISSED' | 'EXIT_FIRST' | 'NO_NEXT_BAR' | 'LOW_VOLUME' | 'BUDGET' | string; quantity?: number; price?: string }[]
}

export type PaperLegKey = 'base' | 'base2' | 'initial' | 'recross' | 'reversal' | 'ladder'
/** One strategy (base, base2, base3 = initial + recross + reversal, base4 = ladder + the shared reversal) or leg in S1-CMP;
 * realized results only, from `since` on. */
export interface PaperComparisonRow {
  key: 'base' | 'base2' | 'base3' | 'base4' | PaperLegKey; name: string; parts: string[]; versions: string[]
  budget: number; budgetUsedToday: number; openQuantity: number; todayPnl: number; totalPnl: number
  buyQuantity: number; tradeDays: number; winDays: number; lossDays: number
}
/** S1-CMP (DB): base 500만원, base2 500만원, base3 1,000만원 (380 + 120 + 500) and base4 (500만원 + base3's reversal leg)
 * traded side by side in one account: 2,500만원 a day. */
export interface PaperComparison {
  since: string | null; date: string; budgetTotal: number
  strategies: PaperComparisonRow[]; legs: PaperComparisonRow[]
  daily: ({ date: string; base3: number; base4: number; traded: Record<PaperLegKey, boolean> } & Record<PaperLegKey, number>)[]
}

/** S1-CMP base4 (S1-v3.5): today's 15 tranches, each code's ladder stage and the day's switch. */
export interface PaperBase4Status {
  budget: number; budgetUsed: number; firstTrancheLeft: number; stages: Record<string, number>
  switch: { lock: number; owner: string; stochastic: boolean; macd: boolean; close: string; average: string; remaining: string
    outcome: 'DONE' | 'MISSED' | 'EXIT_FIRST' | null | string
    attempts: { attempt: number; minute: number; quantity: number; price: string }[] } | null
}

export interface PaperStatus {
  mode: 'paper'; status: string; reason: string; strategy: string; targetMultiple: number
  strategyBase?: string; strategyName?: string; exitRule?: string; strategyChoice?: PaperStrategyChoice
  reversal?: PaperReversalStatus | null
  recross?: PaperRecrossStatus | null
  comparison?: PaperComparison | null
  base4?: PaperBase4Status | null
  authenticated: boolean; websocket: string; lastTickAt: string | null
  lastStreamError?: string | null; orderConnectionVerified?: boolean | null
  progress: { current: number; total: number }; autoStart: boolean
  accountConfigured: boolean; htsConfigured: boolean
  tradingDate?: string; actualExpiry?: string | null
  dataReady?: boolean
  recovery?: { phase: string; previousDate: string | null; missing: number; lastCompletedAt: string | null }
  entryDiagnostics?: PaperEntryReport
  marketData?: {
    priceSource: string; historySource: string; rest: PaperRestStats | null
    websocket?: PaperStreamStats; minuteCheck?: PaperMinuteCheck; prefetch?: PaperPrefetch
  }
  statistics: { orders: number; filledQuantity: number; openQuantity: number; realizedPnl: number }
  events: { time: string; code: string; message: string }[]
}
export interface PaperRestStats {
  scope: string; requestsLast60s: number; totalRequests: number; minimumIntervalSeconds: number
  rateLimitResponses: number; lastRateLimitAt: string | null; lastError: { code: string; httpStatus: number; at: string } | null
  waiting?: number; approvalRequests?: number
}
export interface PaperStreamStats {
  reconnects: number; idleReconnects?: number; lastDisconnectAt: string | null; lastConnectedAt: string | null
  subscribed: number; connections: number; verifying: number
}
export interface PaperMinuteCheck {
  method: string; repairPending: number; auditIntervalSeconds: number; checked: number; mismatches: number
  lastCheckedAt: string | null; lastMismatch: { code: string; count: number; minutes: number[]; at: string } | null
}
export interface PaperPrefetch {
  phase: string; previousDate: string | null; processed: number; total: number
  ready: number; empty: number; incomplete: number; errors: number
}
export interface PaperTradeRecord {
  id: number | string; date: string; code: string; optionType: string | null; side: 'BUY' | 'SELL'; quantity: number
  price: number; gross: number; fee: number; cashflow: number; realizedPnl: number | null; confirmedAt: string | null
  source: string; strategy: string; reason: string
  /** Leg of the trade (a sell or settlement takes its buy's); null for test orders. */
  leg?: PaperLegKey | null
  /** Strategy of the leg (base3 = initial + recross + reversal); null for test orders. */
  family?: PaperFamily | null
  weekday?: string; expiryKind?: string; reasonCode?: string
  /** The rule the trade followed, and the numbers it was judged on (docs/모의투자_거래원칙_기록.md). */
  principle?: string; evidence?: string
  /** recorded: saved with the order (from 2026-12-24); reconstructed: rebuilt from the ledger for older trades. */
  basisSource?: 'recorded' | 'reconstructed' | ''
}
export type PaperFamily = 'base' | 'base2' | 'base3' | 'base4'
export interface PaperTradeReport {
  date: string; availableDates: string[]; records: PaperTradeRecord[]; readError?: string; timeBasis: string
  summary: { buyQuantity: number; sellQuantity: number; buyAmount: number; sellAmount: number; fees: number; realizedPnl: number }
  /** Strategies with at least one confirmed buy in this account's ledger: one Excel file each. */
  exportStrategies?: PaperFamily[]
  /** Downloads open once the day's trading is over (expiry day: after the 15:40 settlement, nothing held or working). */
  export?: { ready: boolean; readyAfter: string | null; reason: string | null }
}
/** base (S1-v0.x), base2 (S1-v1.x), base3 (S1-v2.5) or, for DB, S1-CMP; the server refuses 08:50~15:30 and while anything is held or working. */
export async function selectPaperStrategy(provider: PaperProvider, version: string) {
  const response = await fetch(apiUrl(`${paperPath(provider)}/strategy?version=${encodeURIComponent(version)}`), { method: 'POST' })
  const body = await response.json().catch(() => ({})) as { detail?: string; strategy?: string }
  if (!response.ok) throw new Error(body.detail ?? `전략 변경 실패 (${response.status})`)
  return body
}

/** Every confirmed fill of one strategy in this account, with its trading rule and basis, as an Excel file. */
export async function downloadPaperTradesExcel(provider: PaperProvider, family: PaperFamily) {
  const response = await fetch(apiUrl(`${paperPath(provider)}/trades/export?strategy=${family}`), { cache: 'no-store' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { detail?: string }
    throw new Error(response.status === 404 ? '엑셀 다운로드를 적용하려면 백엔드를 재시작해 주세요.' : body.detail ?? `엑셀 생성 실패 (${response.status})`)
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = `${provider === 'db' ? 'DB증권' : '한국투자증권'}_모의투자_하프컷 리버스_${family}_거래내역.xlsx`
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function fetchPaperTrades(date: string, signal?: AbortSignal, provider: PaperProvider = 'kis') {
  return request<PaperTradeReport>(`${paperPath(provider)}/trades?date=${encodeURIComponent(date)}`, signal, 'no-store')
}

export interface PaperEntryReason { reason: string; title: string; detail: string; category: string; facts: Record<string, unknown> }
export interface PaperEntryRecord extends PaperEntryReason {
  day: string; strategy: string; code: string; first_seen: string; last_seen: string; observations: number
}
export interface PaperEntryReport {
  date: string; availableDates: string[]; records: PaperEntryRecord[]; recordingAvailable: boolean; readError?: string
  currentReasons: PaperEntryReason[]
  summary: { orderRequests: number; filledQuantity: number; pendingOrders: number; rejectedOrders: number; cancelledOrders: number }
}
export function fetchPaperEntryReport(date: string, signal?: AbortSignal, provider: PaperProvider = 'kis') {
  return request<PaperEntryReport>(`${paperPath(provider)}/entry-decisions?date=${encodeURIComponent(date)}`, signal, 'no-store')
}

export function fetchPaperStatus(signal?: AbortSignal, provider: PaperProvider = 'kis') {
  return request<PaperStatus>(paperPath(provider) + '/status', signal, 'no-store')
}

export function paperStatusSocketUrl(provider: PaperProvider = 'kis') {
  const url = new URL(apiUrl(paperPath(provider) + '/stream'), window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`
}

async function request<T>(path: string, signal?: AbortSignal, cache?: RequestCache): Promise<T> {
  const response = await fetch(apiUrl(path), { signal, cache })
  if (!response.ok) {
    let message = `요청 실패 (${response.status})`
    try {
      const payload = (await response.json()) as { detail?: string }
      if (payload.detail) message = payload.detail
    } catch {
      // JSON 오류 본문이 아니면 기본 메시지를 사용한다.
    }
    throw new Error(message)
  }
  return (await response.json()) as T
}

export function fetchContracts(
  date: string,
  session: Session,
  signal?: AbortSignal,
): Promise<ContractsResponse> {
  const query = new URLSearchParams({ date, session })
  return request<ContractsResponse>(`/api/options/contracts?${query}`, signal)
}

export function fetchBars(
  date: string,
  code: string,
  session: Session,
  signal?: AbortSignal,
  minuteGrid = false,
): Promise<BarsResponse> {
  const query = new URLSearchParams({
    date,
    code,
    session,
    minute_grid: String(minuteGrid),
  })
  return request<BarsResponse>(`/api/options/bars?${query}`, signal)
}

export function fetchOptionSeriesBars(
  date: string,
  code: string,
  signal?: AbortSignal,
): Promise<OptionSeriesBarsResponse> {
  const query = new URLSearchParams({ date, code })
  return request<OptionSeriesBarsResponse>(
    `/api/options/series-bars?${query}`,
    signal,
  )
}

export function fetchMarketContext(
  date: string,
  minute: number,
  signal?: AbortSignal,
): Promise<MarketContextResponse> {
  const query = new URLSearchParams({
    date,
    minute: String(minute),
  })
  return request<MarketContextResponse>(
    `/api/market-context?${query}`,
    signal,
  )
}

export function fetchMultipleChartsSummary(
  band: 'low' | 'premium',
  signal?: AbortSignal,
): Promise<MultipleChartsSummaryResponse> {
  const query = new URLSearchParams({ band })
  return request<MultipleChartsSummaryResponse>(
    `/api/multiple-charts/summary?${query}`,
    signal,
  )
}

export const MULTIPLE_CHART_MAX = 1000

export function fetchMultipleChartsContracts(
  params: {
    multipleMin: number
    multipleMax?: number | null
    multipleMaxInclusive?: number
    callPut?: 'ALL' | 'CALL' | 'PUT'
    band?: 'low' | 'premium'
    yearFrom?: string | null
    yearTo?: string | null
    limit?: number
    tradeDays?: MultipleTradeDays
    expiryDate?: string
    expiryFrom?: string
    expiryTo?: string
  },
  signal?: AbortSignal,
): Promise<MultipleChartsContractsResponse> {
  const query = new URLSearchParams({
    multipleMin: String(params.multipleMin),
    callPut: params.callPut ?? 'ALL',
    band: params.band ?? 'low',
  })
  if (params.multipleMaxInclusive !== undefined) {
    const upper = params.multipleMaxInclusive
    query.set('multipleMaxInclusive', String(upper))
    // Older running servers accept an exclusive maximum with a 1e-9 tolerance.
    if (upper < MULTIPLE_CHART_MAX) {
      query.set('multipleMax', String(Math.min(upper + 2e-9, MULTIPLE_CHART_MAX)))
    }
  } else if (params.multipleMax != null) {
    query.set('multipleMax', String(params.multipleMax))
  }
  if (params.yearFrom) query.set('yearFrom', params.yearFrom)
  if (params.yearTo) query.set('yearTo', params.yearTo)
  if (params.limit) query.set('limit', String(params.limit))
  if (params.tradeDays) query.set('tradeDays', params.tradeDays)
  if (params.expiryDate) query.set('expiryDate', params.expiryDate)
  if (params.expiryFrom) query.set('expiryFrom', params.expiryFrom)
  if (params.expiryTo) query.set('expiryTo', params.expiryTo)
  return request<MultipleChartsContractsResponse>(
    `/api/multiple-charts/contracts?${query}`,
    signal,
  )
}

export function fetchStrategyVersionCatalog(
  signal?: AbortSignal,
): Promise<StrategyVersionCatalogResponse> {
  return request<StrategyVersionCatalogResponse>(
    '/api/strategy-analysis/catalog',
    signal,
  )
}

export async function fetchStrategyComparison(
  strategies: string[],
  signal?: AbortSignal,
  year?: string,
): Promise<StrategyComparisonResponse> {
  const query = new URLSearchParams({
    strategies: strategies.join(','),
  })
  if (year && year !== 'ALL') query.set('year', year)
  const response = await fetch(
    apiUrl(`/api/strategy-analysis/comparison?${query}`),
    { signal },
  )
  if (response.ok) {
    return (await response.json()) as StrategyComparisonResponse
  }
  if (response.status !== 404) {
    let message = `요청 실패 (${response.status})`
    try {
      const payload = (await response.json()) as { detail?: string }
      if (payload.detail) message = payload.detail
    } catch {
      // JSON 오류 본문이 아니면 기본 메시지를 사용한다.
    }
    throw new Error(message)
  }

  // 이전 백엔드 프로세스에도 비교 차트가 보이도록 기존 상세 API를
  // 조합한다. 백엔드 재시작 후에는 위 전용 API가 우선 사용된다.
  const details = await Promise.all(
    strategies.map((strategy) =>
      fetchStrategyVersionDetail(strategy, signal),
    ),
  )
  const allDates = details.flatMap((detail) =>
    detail.daily.map((row) => row.date),
  )
  if (allDates.length === 0) {
    throw new Error('비교할 전략의 일별 결과가 없습니다.')
  }
  return {
    period: {
      start: allDates.reduce((minimum, date) =>
        date < minimum ? date : minimum,
      ),
      end: allDates.reduce((maximum, date) =>
        date > maximum ? date : maximum,
      ),
    },
    valueBasis:
      '각 전략의 자체 시작자금을 0%로 놓고 일별 종료자산의 누적 변화율을 계산했습니다.',
    selectedCount: details.length,
    series: details.map((detail) => ({
      version: detail.strategyVersion,
      label: detail.strategyLabel,
      family: detail.metadata.family,
      title: detail.metadata.title,
      period: detail.summary.period,
      initialCash: detail.summary.initialCash,
      endingCash: detail.summary.endingCash,
      totalPnl: detail.summary.totalPnl,
      totalReturnPct: detail.summary.totalReturnPct,
      winRatePct: detail.summary.winRatePct,
      points: detail.daily.map((row) => ({
        date: row.date,
        endCash: row.endCash,
        pnl: row.pnl,
        returnPct:
          ((row.endCash - detail.summary.initialCash) /
            detail.summary.initialCash) *
          100,
      })),
    })),
  }
}

export async function fetchStrategyLogic(
  strategy: string,
  signal?: AbortSignal,
): Promise<StrategyLogicResponse> {
  const query = new URLSearchParams({ strategy })
  const response = await fetch(
    apiUrl(`/api/strategy-analysis/logic?${query}`),
    { signal },
  )
  if (response.ok) {
    return (await response.json()) as StrategyLogicResponse
  }

  const bundled = bundledStrategyLogicDocument(strategy)
  if (response.status === 404 && bundled) {
    const detail = await fetchStrategyVersionDetail(strategy, signal)
    return {
      strategyVersion: detail.strategyVersion,
      strategyLabel: detail.strategyLabel,
      metadata: detail.metadata,
      summary: detail.summary,
      document: {
        available: true,
        name: bundled.name,
        content: bundled.content,
        note: '앱에 포함된 상세 Markdown 문서를 표시합니다.',
      },
    }
  }

  let message = `요청 실패 (${response.status})`
  try {
    const payload = (await response.json()) as { detail?: string }
    if (payload.detail) message = payload.detail
  } catch {
    // JSON 오류 본문이 아니면 기본 메시지를 사용한다.
  }
  throw new Error(message)
}

export function fetchStrategyVersionDetail(
  strategy: string,
  signal?: AbortSignal,
  year?: string | null,
  range?: { start?: string; end?: string },
): Promise<StrategyVersionDetailResponse> {
  const query = new URLSearchParams({ strategy })
  if (year) {
    query.set('year', year)
  }
  if (range?.start) query.set('start_date', range.start.replaceAll('-', ''))
  if (range?.end) query.set('end_date', range.end.replaceAll('-', ''))
  return request<StrategyVersionDetailResponse>(
    `/api/strategy-analysis/version-detail?${query}`,
    signal,
  )
}

export async function downloadStrategyExcel(strategies: string[], start?: string, end?: string, year?: string) {
  const query = new URLSearchParams({ strategies: strategies.join(',') })
  if (start) query.set('start_date', start.replaceAll('-', ''))
  if (end) query.set('end_date', end.replaceAll('-', ''))
  if (year && year !== 'ALL') query.set('year', year)
  const response = await fetch(apiUrl(`/api/strategy-analysis/export?${query}`))
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { detail?: string }
    throw new Error(body.detail ?? `엑셀 생성 실패 (${response.status})`)
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  const names = [...new Set(strategies.map(strategyNameOf))]
  link.download = `${names.length === 1 ? names[0] : '하프컷 리버스_비교'}_${year && year !== 'ALL' ? year : '선택기간'}.xlsx`
  document.body.appendChild(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function fetchStrategySeedBacktest(
  strategy: string,
  initialCash: number,
  signal?: AbortSignal,
): Promise<StrategySeedBacktestResponse> {
  const query = new URLSearchParams({
    strategy,
    initialCash: String(initialCash),
  })
  return request<StrategySeedBacktestResponse>(
    `/api/strategy-analysis/seed-backtest?${query}`,
    signal,
  )
}

export function fetchStrategyTradeRecords(
  strategy: string,
  lossesOnly = true,
  signal?: AbortSignal,
): Promise<StrategyTradeRecordsResponse> {
  const query = new URLSearchParams({
    strategy,
    losses_only: String(lossesOnly),
  })
  return request<StrategyTradeRecordsResponse>(
    `/api/strategy-analysis/trade-records?${query}`,
    signal,
    'no-store',
  )
}
