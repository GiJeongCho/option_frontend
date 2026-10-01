import type {
  BacktestExitMode,
  BacktestLiquidityMode,
  BacktestOptionsResponse,
  BacktestResultResponse,
  BarsResponse,
  ContractsResponse,
  DatesResponse,
  Session,
  StrategyAnalysisResponse,
  StrategyFiveAnalysisResponse,
  StrategyFiveV03AnalysisResponse,
  StrategyFiveV04AnalysisResponse,
  StrategyFiveV05AnalysisResponse,
  StrategyFiveV06AnalysisResponse,
  StrategyFourAnalysisResponse,
  StrategyThreeAnalysisResponse,
  StrategyThreeV02AnalysisResponse,
  StrategyThreeV03AnalysisResponse,
  StrategyThreeV04AnalysisResponse,
  StrategyTradeRecordsResponse,
  StrategyTwoAnalysisResponse,
  VolatilityResponse,
} from './types'

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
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

export function fetchVolatility(
  signal?: AbortSignal,
): Promise<VolatilityResponse> {
  return request<VolatilityResponse>('/api/volatility', signal)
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
