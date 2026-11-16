import type {
  BacktestExitMode,
  BacktestLiquidityMode,
  BacktestOptionsResponse,
  BacktestResultResponse,
  BarsResponse,
  ContractsResponse,
  DatesResponse,
  MarketContextResponse,
  MultipleChartsContractsResponse,
  MultipleChartsSummaryResponse,
  OptionSeriesBarsResponse,
  PairStrategyResponse,
  Session,
  StrategyAnalysisResponse,
  StrategyComparisonResponse,
  StrategyFiveAnalysisResponse,
  StrategyFiveV03AnalysisResponse,
  StrategyFiveV04AnalysisResponse,
  StrategyFiveV05AnalysisResponse,
  StrategyFiveV06AnalysisResponse,
  StrategyFourAnalysisResponse,
  StrategyLogicResponse,
  StrategyPerformanceMetricsResponse,
  StrategySeedBacktestResponse,
  StrategyThreeAnalysisResponse,
  StrategyThreeV02AnalysisResponse,
  StrategyThreeV03AnalysisResponse,
  StrategyThreeV04AnalysisResponse,
  StrategyTradeRecordsResponse,
  StrategyTwoAnalysisResponse,
  StrategyVersionCatalogResponse,
  StrategyVersionDetailResponse,
  VolatilityResponse,
} from './types'
import { bundledStrategyLogicDocument } from './strategyLogicDocuments'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(apiUrl(path), { signal })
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

export function fetchDates(signal?: AbortSignal): Promise<DatesResponse> {
  return request<DatesResponse>('/api/options/dates', signal)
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

export function fetchPairStrategy(
  signal?: AbortSignal,
): Promise<PairStrategyResponse> {
  return request<PairStrategyResponse>('/api/strategy-pair/summary', signal)
}

export function fetchVolatility(
  signal?: AbortSignal,
): Promise<VolatilityResponse> {
  return request<VolatilityResponse>('/api/volatility', signal)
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

export function fetchBacktestOptions(
  signal?: AbortSignal,
): Promise<BacktestOptionsResponse> {
  return request<BacktestOptionsResponse>('/api/backtest/options', signal)
}

export function fetchBacktestResult(
  premiumRange: string,
  exitMode: BacktestExitMode,
  liquidityMode: BacktestLiquidityMode,
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal,
): Promise<BacktestResultResponse> {
  const query = new URLSearchParams({
    premiumRange,
    exitMode,
    liquidityMode,
  })
  if (startDate) query.set('startDate', startDate)
  if (endDate) query.set('endDate', endDate)
  return request<BacktestResultResponse>(
    `/api/backtest/result?${query}`,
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

export function fetchMultipleChartsContracts(
  params: {
    multipleMin: number
    multipleMax?: number | null
    callPut?: 'ALL' | 'CALL' | 'PUT'
    band?: 'low' | 'premium'
    yearFrom?: string | null
    yearTo?: string | null
    limit?: number
  },
  signal?: AbortSignal,
): Promise<MultipleChartsContractsResponse> {
  const query = new URLSearchParams({
    multipleMin: String(params.multipleMin),
    callPut: params.callPut ?? 'ALL',
    band: params.band ?? 'low',
  })
  if (params.multipleMax != null) {
    query.set('multipleMax', String(params.multipleMax))
  }
  if (params.yearFrom) query.set('yearFrom', params.yearFrom)
  if (params.yearTo) query.set('yearTo', params.yearTo)
  if (params.limit) query.set('limit', String(params.limit))
  return request<MultipleChartsContractsResponse>(
    `/api/multiple-charts/contracts?${query}`,
    signal,
  )
}

export function fetchStrategyOneAnalysis(
  signal?: AbortSignal,
): Promise<StrategyAnalysisResponse> {
  return request<StrategyAnalysisResponse>(
    '/api/strategy-analysis/strategy-1',
    signal,
  )
}

export function fetchStrategyTwoAnalysis(
  signal?: AbortSignal,
): Promise<StrategyTwoAnalysisResponse> {
  return request<StrategyTwoAnalysisResponse>(
    '/api/strategy-analysis/strategy-2',
    signal,
  )
}

export function fetchStrategyTwoV02Analysis(
  signal?: AbortSignal,
): Promise<StrategyTwoAnalysisResponse> {
  return request<StrategyTwoAnalysisResponse>(
    '/api/strategy-analysis/strategy-2-v02',
    signal,
  )
}

export function fetchStrategyTwoV03Analysis(
  signal?: AbortSignal,
): Promise<StrategyTwoAnalysisResponse> {
  return request<StrategyTwoAnalysisResponse>(
    '/api/strategy-analysis/strategy-2-v03',
    signal,
  )
}

export function fetchStrategyThreeAnalysis(
  signal?: AbortSignal,
): Promise<StrategyThreeAnalysisResponse> {
  return request<StrategyThreeAnalysisResponse>(
    '/api/strategy-analysis/strategy-3',
    signal,
  )
}

export function fetchStrategyThreeV02Analysis(
  signal?: AbortSignal,
): Promise<StrategyThreeV02AnalysisResponse> {
  return request<StrategyThreeV02AnalysisResponse>(
    '/api/strategy-analysis/strategy-3-v02',
    signal,
  )
}

export function fetchStrategyThreeV03Analysis(
  signal?: AbortSignal,
): Promise<StrategyThreeV03AnalysisResponse> {
  return request<StrategyThreeV03AnalysisResponse>(
    '/api/strategy-analysis/strategy-3-v03',
    signal,
  )
}

export function fetchStrategyThreeV04Analysis(
  signal?: AbortSignal,
): Promise<StrategyThreeV04AnalysisResponse> {
  return request<StrategyThreeV04AnalysisResponse>(
    '/api/strategy-analysis/strategy-3-v04',
    signal,
  )
}

export function fetchStrategyFourAnalysis(
  signal?: AbortSignal,
): Promise<StrategyFourAnalysisResponse> {
  return request<StrategyFourAnalysisResponse>(
    '/api/strategy-analysis/strategy-4',
    signal,
  )
}

export function fetchStrategyFiveAnalysis(
  signal?: AbortSignal,
): Promise<StrategyFiveAnalysisResponse> {
  return request<StrategyFiveAnalysisResponse>(
    '/api/strategy-analysis/strategy-5',
    signal,
  )
}

export function fetchStrategyFiveV03Analysis(
  signal?: AbortSignal,
): Promise<StrategyFiveV03AnalysisResponse> {
  return request<StrategyFiveV03AnalysisResponse>(
    '/api/strategy-analysis/strategy-5-v03',
    signal,
  )
}

export function fetchStrategyFiveV04Analysis(
  signal?: AbortSignal,
): Promise<StrategyFiveV04AnalysisResponse> {
  return request<StrategyFiveV04AnalysisResponse>(
    '/api/strategy-analysis/strategy-5-v04',
    signal,
  )
}

export function fetchStrategyFiveV05Analysis(
  signal?: AbortSignal,
): Promise<StrategyFiveV05AnalysisResponse> {
  return request<StrategyFiveV05AnalysisResponse>(
    '/api/strategy-analysis/strategy-5-v05',
    signal,
  )
}

export function fetchStrategyFiveV06Analysis(
  signal?: AbortSignal,
): Promise<StrategyFiveV06AnalysisResponse> {
  return request<StrategyFiveV06AnalysisResponse>(
    '/api/strategy-analysis/strategy-5-v06',
    signal,
  )
}

export function fetchStrategyPerformanceMetrics(
  strategy: string,
  signal?: AbortSignal,
  riskFreeAnnualPct = 0,
  targetAnnualPct = 0,
): Promise<StrategyPerformanceMetricsResponse> {
  const query = new URLSearchParams({
    strategy,
    riskFreeAnnualPct: String(riskFreeAnnualPct),
    targetAnnualPct: String(targetAnnualPct),
  })
  return request<StrategyPerformanceMetricsResponse>(
    `/api/strategy-analysis/performance-metrics?${query}`,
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
): Promise<StrategyComparisonResponse> {
  const query = new URLSearchParams({
    strategies: strategies.join(','),
  })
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
): Promise<StrategyVersionDetailResponse> {
  const query = new URLSearchParams({ strategy })
  if (year) {
    query.set('year', year)
  }
  return request<StrategyVersionDetailResponse>(
    `/api/strategy-analysis/version-detail?${query}`,
    signal,
  )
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
  )
}
