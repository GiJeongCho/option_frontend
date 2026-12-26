export type Session = 'day' | 'night'
export type CallPutFilter = 'ALL' | 'CALL' | 'PUT'

export interface OptionContract {
  code: string
  name: string
  series: string
  productKind: 'MONDAY' | 'THURSDAY'
  callPut: 'CALL' | 'PUT'
  strike: number
  barCount: number
  totalVolume: number
  minLow: number
  maxHigh: number
  firstOpen: number
  lastClose: number
  firstTime: string
  lastTime: string
  touchedPremium1To5: boolean
}

export interface OptionBar {
  time: number
  label: string
  sortKey: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  synthetic?: boolean
  tradingDate?: string
  indicatorReset?: boolean
}

export interface OptionSeriesBarsResponse {
  expiryDate: string
  code: string
  series: string
  name: string
  callPut: string
  strike: number | null
  tradingDates: string[]
  bars: OptionBar[]
}

export interface PairVariantSummary {
  pnl: number
  win_days: number
  loss_days: number
  trade_days: number
  win_rate_pct: number
  return_pct: number
}

export interface PairPosition {
  code: string
  call_put: string
  p0: number
  fill_minute: number
  fill_price: number
  qty: number
  buy_cost: number
  branch: string
  pnl_settle: number
}

export interface PairDaily {
  date: string
  product_kind: string
  series: string
  call_halved: boolean
  put_halved: boolean
  status: string
  invested: number
  pnl: Record<string, number>
  positions: PairPosition[]
}

export interface PairStrategyResponse {
  strategy: string
  year: string
  expiry_days: number
  total_positions: number
  status_count: Record<string, number>
  branch_count: Record<string, number>
  branch_pnl_settle: Record<string, number>
  initial_cash: number
  summary: Record<string, PairVariantSummary>
  by_year: Record<string, Record<string, PairVariantSummary>>
  daily: PairDaily[]
}

export interface S1ChartPair {
  code: string
  ownP0: number
  p0: number
  halfMinute: number | null
}

export interface MultipleChartContract {
  expiryDate: string
  year: string
  code: string
  name: string
  callPut: 'CALL' | 'PUT'
  strike: number | null
  productKind: 'MONDAY' | 'THURSDAY'
  series: string
  maxMultiple: number
  maxMultipleTime: number | null
  maxMultipleBase: number | null
  maxMultipleBaseTime: number | null
  firstEligibleLow: number | null
  firstEligibleTime: number | null
  base2xTime: number | null
  target2xTime: number | null
  totalVolume: number | null
  s1Pair?: S1ChartPair | null
}

export type MultipleTradeDays = 'all' | 'entry' | 'profit' | 'loss'
export type ExpiryPeriod = { from: string; to: string }

export interface MultipleChartsContractsResponse {
  band: string
  bandLabel: string
  mode: 'union' | 'exact'
  multipleMin: number
  multipleMax: number | null
  callPut: 'ALL' | 'CALL' | 'PUT'
  yearFrom: string | null
  yearTo: string | null
  contractCount: number
  expiryDayCount: number
  truncated: boolean
  tradeDays?: MultipleTradeDays
  expiryDate?: string | null
  expiryFrom?: string | null
  expiryTo?: string | null
  contracts: MultipleChartContract[]
}

export interface MultipleChartsRungStat {
  multiple: number
  upperExclusive: number | null
  unionContractCount: number
  unionExpiryDayCount: number
  exactContractCount: number
  exactExpiryDayCount: number
}

export interface MultipleChartsSummaryResponse {
  band: string
  bandLabel: string
  totalContracts: number
  totalExpiryDays: number
  expiryDates?: string[]
  years: string[]
  standardRungs: MultipleChartsRungStat[]
  bands: { key: string; label: string }[]
}

export interface VolatilityBar {
  date: string
  open: number
  high: number
  low: number
  close: number
}

export interface DatesResponse {
  dates: string[]
  count: number
  minDate: string | null
  maxDate: string | null
}

export interface ContractsResponse {
  date: string
  session: Session
  count: number
  contracts: OptionContract[]
}

export interface BarsResponse {
  date: string
  session: Session
  code: string
  contract: OptionContract | null
  bars: OptionBar[]
}

export interface VolatilityResponse {
  file: string
  count: number
  bars: VolatilityBar[]
}

export interface MarketIndexBar {
  time: number
  label: string
  sortKey: number
  open: number
  high: number
  low: number
  close: number
  normalizedClose: number
}

export interface MarketBasisPoint {
  time: number
  label: string
  value: number
}

export interface MarketVixBar extends VolatilityBar {
  ma5: number | null
  ma20: number | null
}

export interface MarketContextResponse {
  date: string
  decisionMinute: number
  spot: MarketIndexBar[]
  futures: MarketIndexBar[]
  basis: MarketBasisPoint[]
  vix: {
    knownThrough: string | null
    bars: MarketVixBar[]
    snapshot: {
      close: number | null
      ma5: number | null
      ma20: number | null
      slope5: number | null
      slope20: number | null
      slope120: number | null
    }
  }
  regime: {
    key: 'EXPANDING' | 'HIGH_STABLE' | 'CONTRACTING' | 'NORMAL'
    vixTrendPoints: number
    intradayExpansionPoints: number
    score: number
    spotRv5: number | null
    spotRv20: number | null
    spotRv60: number | null
    futuresRv5: number | null
    futuresRv20: number | null
    futuresRv60: number | null
  }
  indexData: {
    precedence: string
    spot: {
      start: string
      end: string
      rows: number
    }
    futures: {
      start: string
      end: string
      rows: number
    }
  }
  dataNotice: string
}

export type BacktestExitMode = 'time_only' | 'two_x_all' | 'runner'
export type BacktestLiquidityMode = 'next_bar' | 'volume_10pct'

export interface BacktestCombination {
  premiumRange: string
  exitMode: BacktestExitMode
  liquidityMode: BacktestLiquidityMode
}

export interface BacktestOptionsResponse {
  status: string
  initialCash: number
  availablePeriod: {
    start: string | null
    end: string | null
  }
  premiumRanges: string[]
  exitModes: BacktestExitMode[]
  liquidityModes: BacktestLiquidityMode[]
  combinations: BacktestCombination[]
  default: BacktestCombination
  rules: Record<string, unknown>
  execution: Record<string, unknown>
  audit: {
    passed?: boolean
    error_count?: number
  }
  generatedAt: string
}

export interface BacktestDailyResult {
  date: string
  startCash: number
  endCash: number
  pnl: number
  signalFound: boolean
  entryFilled: boolean
  code: string
  signalMinute: number | null
  entryMinute: number | null
  entryQuantity: number
  buyPrincipal: number
  fees: number
  grossSales: number
  expiredQuantity: number
}

export interface BacktestSummary {
  initialCash: number
  endingCash: number
  totalPnl: number
  expiryDays: number
  signalDays: number
  tradeDays: number
  profitableDays: number
  losingDays: number
  maximumDayPnl: number
  minimumDayPnl: number
  maxDrawdown: number
  pnlExcludingBest5Days: number
  latePeriodPnl: number
  daysAtLeast2_5mProfit: number
  totalBuyPrincipal: number
  totalFees: number
  expiredContracts: number
  expiryResidualDays: number
  maximumDailyPrincipal: number
}

export interface BacktestYearlyResult {
  year: string
  expiryDays: number
  tradeDays: number
  profitableDays: number
  losingDays: number
  totalPnl: number
  totalBuyPrincipal: number
}

export interface BacktestResultResponse {
  strategy: {
    key: string
    premiumRange: string
    entryMode: 'technical'
    exitMode: BacktestExitMode
    liquidityMode: BacktestLiquidityMode
  }
  summary: BacktestSummary
  yearly: BacktestYearlyResult[]
  daily: BacktestDailyResult[]
  source: {
    kind: string
    period: {
      start: string | null
      end: string | null
    }
    availablePeriod: {
      start: string
      end: string
    }
    requestedPeriod: {
      start: string
      end: string
    }
    limitations: string[]
  }
}

export interface StrategyLossGroup {
  group: string
  lossCount: number
  totalLoss: number
  averageLoss: number
  worstLoss: number
}

export interface StrategyAnalysisDaily {
  date: string
  previousVix: number
  highVolatility: boolean
  startCash: number
  endCash: number
  pnl: number
  signalFound: boolean
  tradeDay: boolean
  campaignCount: number
  buyPrincipal: number
  fees: number
  expiredQuantity: number
  firstEntryMinute: number | null
  callPut: string
  exitReasons: string[]
  mfePct: number
  maePct: number
}

export interface StrategyAnalysisResponse {
  status: string
  strategyVersion: string
  summary: {
    expiryDays: number
    highVolatilityDays: number
    signalDays: number
    tradeDays: number
    profitableDays: number
    losingDays: number
    noTradeDays: number
    initialCash: number
    endingCash: number
    totalPnl: number
    maximumDayPnl: number
    minimumDayPnl: number
    maxDrawdown: number
    pnlExcludingBest5Days: number
    totalCampaigns: number
    totalBuyPrincipal: number
    totalFees: number
    expiredContracts: number
  }
  lossAnalysis: {
    losingDayCount: number
    losingCampaignCount: number
    totalLosingDayLoss: number
    byExitReason: StrategyLossGroup[]
    byCallPut: StrategyLossGroup[]
    byEntryTime: StrategyLossGroup[]
    byVix: StrategyLossGroup[]
    byTrancheCount: StrategyLossGroup[]
    byMonth: StrategyLossGroup[]
  }
  exitReasonOverview: {
    reason: string
    count: number
    profitableCount: number
    losingCount: number
    totalPnl: number
    averagePnl: number
  }[]
  worstCampaigns: {
    date: string
    campaign: number
    code: string
    callPut: string
    entryMinute: number
    exitMinute: number
    trancheCount: number
    buyPrincipal: number
    pnl: number
    mfePct: number
    maePct: number
    exitReason: string
  }[]
  daily: StrategyAnalysisDaily[]
  nextStrategies: {
    id: string
    name: string
    purpose: string
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyTwoPeriod {
  days: number
  tradeDays: number
  profitableDays: number
  losingDays: number
  totalPnl: number
  profitFactor: number
  minimumDayPnl: number
  maximumDayPnl: number
  maxDrawdown: number
  pnlExcludingBest3Days: number
  pnlExcludingBest5Days: number
  expiredContracts: number
  confirmedDays: number
  addedDays: number
  totalBuyPrincipal: number
}

export interface StrategyTwoAnalysisResponse {
  status: string
  strategyVersion: string
  rules: {
    previous_vix_min: number
    premium_range: string
    probe_budget: number
    confirmation_multiple: number
    confirmation_window_minutes: number
    daily_principal_limit: number
    target_multiple_of_initial_price: number
    fixed_price_stop: null
    maximum_campaigns_per_day: number
  }
  summary: StrategyTwoPeriod & {
    initialCash: number
    endingCash: number
    expiryResidualDays: number
  }
  development: StrategyTwoPeriod
  validation: StrategyTwoPeriod
  exitReasonOverview: {
    reason: string
    count: number
    profitableCount: number
    losingCount: number
    totalPnl: number
    averagePnl: number
  }[]
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    entryFilled: boolean
    code: string
    callPut: string
    entryMinute: number | null
    buyPrincipal: number
    confirmed: boolean
    addedQuantity: number
    exitReason: string
    expiredQuantity: number
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyThreePeriod {
  days: number
  signalDays: number
  tradeDays: number
  profitableDays: number
  losingDays: number
  totalPnl: number
  profitFactor: number
  minimumDayPnl: number
  maximumDayPnl: number
  maxDrawdown: number
  pnlExcludingBest3Days: number
  pnlExcludingBest5Days: number
  totalBuyPrincipal: number
  expiredContracts: number
  reached2xDays: number
  reached5xDays: number
  reached10xDays: number
  oneStageDays: number
  twoStageDays: number
  threeStageDays: number
  lowerLowDays: number
  secondGoldenCrossDays: number
  secondDeathCrossExitDays: number
  qualifiedPatternDays: number
  principalRecoveredDays: number
}

export interface StrategyThreeCandidate {
  strategy: string
  entry: {
    name: string
    low_lookback: number
    rebound: number
    breakout_lookback: number
    minimum_volume_ratio: number
    require_ma20_rising: boolean
    previous_vix_min: number | null
  }
  exitMode: string
  all: StrategyThreePeriod
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
}

export interface StrategyThreeAnalysisResponse {
  status: string
  strategyVersion: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_used_for_selection: boolean
  }
  rules: {
    selected_entry: StrategyThreeCandidate['entry']
    selected_exit: string
    entry_price_range: number[]
    maximum_signal_rebound: number
    daily_principal_limit: number
  }
  summary: StrategyThreePeriod & {
    initialCash: number
    endingCash: number
  }
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
  eventStudy: {
    scope: {
      source_eligible_contracts?: number
      source_five_x_contracts?: number
      source_ten_x_contracts?: number
      eligible_contracts: number
    }
    method: Record<string, string>
    features: {
      feature: string
      patternCount: number
      fiveXCount: number
      fiveXWithPattern: number
      fiveXCommonalityPct: number
      tenXCount: number
      tenXWithPattern: number
      tenXCommonalityPct: number
      nonFiveXPatternPct: number
      fiveXRateWhenPatternPct: number
      tenXRateWhenPatternPct: number
    }[]
  }
  entryCandidates: StrategyThreeCandidate[]
  exitCandidates: StrategyThreeCandidate[]
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    entryFilled: boolean
    code: string
    callPut: string
    entryMinute: number | null
    entryPrice: number
    buyPrincipal: number
    exitReason: string
    expiredQuantity: number
    mfeMultiple: number
    reached2x: boolean
    reached5x: boolean
    reached10x: boolean
  }[]
  audit: {
    passed: boolean
    errorCount: number
    sameEntriesPassed: boolean
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyThreeV02AnalysisResponse {
  status: string
  strategyVersion: string
  parentStrategy: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
  }
  rules: {
    first_entry: string
    second_entry: string
    third_entry: string
    minimum_cross_gap_minutes: number
    tranche_budgets: number[]
    daily_principal_limit: number
    exit: string
  }
  summary: StrategyThreePeriod & {
    initialCash: number
    endingCash: number
  }
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
  comparisonToParent: {
    total_pnl_difference: number
    development_pnl_difference: number
    validation_pnl_difference: number
  }
  analysis: {
    byEntryStages: {
      group: string
      count: number
      profitableCount: number
      losingCount: number
      totalPnl: number
      averagePnl: number
    }[]
    byExitReason: {
      group: string
      count: number
      profitableCount: number
      losingCount: number
      totalPnl: number
      averagePnl: number
    }[]
    byCallPut: {
      group: string
      count: number
      profitableCount: number
      losingCount: number
      totalPnl: number
      averagePnl: number
    }[]
    losingDaysMfeAtLeast1_5x: number
    losingDaysMfeAtLeast2x: number
  }
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    entryFilled: boolean
    code: string
    callPut: string
    buyPrincipal: number
    entryStages: number
    averageEntryPrice: number
    exitReason: string
    expiredQuantity: number
    mfeMultiple: number
    firstGoldenCrossMinute: number | null
    lowerLowMinute: number | null
    secondGoldenCrossMinute: number | null
    secondDeathCrossMinute: number | null
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyThreeV03Candidate {
  strategy: string
  entryMode: string
  exitMode: string
  all: StrategyThreePeriod
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
}

export interface StrategyThreeV03AnalysisResponse {
  status: string
  strategyVersion: string
  parentStrategy: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
  }
  rules: {
    probe_budget: number
    lower_low_action: string
    second_low_ratio: number[]
    first_cross_to_lower_low_min_minutes: number
    lower_low_to_second_cross_max_minutes: number
    second_cross_budget: number
    strength_confirmation: string
    strength_budget: number
    daily_principal_limit: number
    target: string
    runner_trailing_drawdown: Record<string, number>
    failure_exit: string
  }
  summary: StrategyThreePeriod & {
    initialCash: number
    endingCash: number
  }
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
  researchCandidates: StrategyThreeV03Candidate[]
  comparison: {
    to_s3_v02_total_pnl: number
    to_s3_v02_development_pnl: number
    to_s3_v02_validation_pnl: number
    to_s3_v01_total_pnl: number
  }
  analysis: {
    byEntryStages: {
      group: string
      count: number
      profitableCount: number
      losingCount: number
      totalPnl: number
      averagePnl: number
    }[]
    byExitReason: {
      group: string
      count: number
      profitableCount: number
      losingCount: number
      totalPnl: number
      averagePnl: number
    }[]
    byPatternRejection: {
      group: string
      count: number
      profitableCount: number
      losingCount: number
      totalPnl: number
      averagePnl: number
    }[]
  }
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    entryFilled: boolean
    code: string
    callPut: string
    buyPrincipal: number
    entryStages: number
    averageEntryPrice: number
    patternQualified: boolean
    patternRejectionReason: string
    reached2x: boolean
    principalRecovered: boolean
    runnerInitialQuantity: number
    exitReason: string
    expiredQuantity: number
    mfeMultiple: number
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyThreeV04Period extends StrategyThreePeriod {
  breakEvenDays: number
  averageTradeDayPnl: number
  averageBuyPrincipal: number
  averageDeploymentPct: number
  fullyDeployedDays: number
  stopExitDays: number
  targetExitDays: number
  fourStageDays: number
}

export interface StrategyThreeV04AnalysisResponse {
  status: string
  strategyVersion: string
  parentStrategy: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_used_for_selection: boolean
  }
  selection: {
    candidate_count: number
    selected_key: string
    criterion: string
    inputs: Record<string, unknown>
  }
  rules: {
    initial_entry: string
    planned_daily_principal: number
    tranche_budgets: number[]
    maximum_entry_stages: number
    lower_low_entry: string
    entry_cutoff: number
    entry_priority: string
    stop: {
      mode: string
      amount: number
      mark: string
      execution: string
    }
    target: string
    time_exit: string
  }
  summary: StrategyThreeV04Period & {
    initialCash: number
    endingCash: number
  }
  development: StrategyThreeV04Period
  validation: StrategyThreeV04Period
  comparisonToParent: {
    total_pnl_difference: number
    development_pnl_difference: number
    validation_pnl_difference: number
    max_drawdown_difference: number
  }
  analysis: {
    byEntryStages: StrategyGroupedResult[]
    byExitReason: StrategyGroupedResult[]
    byCallPut: StrategyGroupedResult[]
  }
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    entryFilled: boolean
    code: string
    callPut: string
    signalMinute: number | null
    initialEntryMinute: number | null
    buyPrincipal: number
    entryStages: number
    lowerLowEntries: number
    averageEntryPrice: number
    deploymentPct: number
    stopTriggered: boolean
    reached2x: boolean
    exitReason: string
    exitSignalReason: string
    expiredQuantity: number
    mfeMultiple: number
    maePct: number
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyFourCandidate {
  strategy: string
  baseStrategy: string
  directionMode: string
  unfilteredSignalDays: number
  directionRejectedDays: number
  all: StrategyThreePeriod
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
}

export interface StrategyFourAnalysisResponse {
  status: string
  strategyVersion: string
  baseStrategy: string
  scope: {
    start: string
    end: string
    expiry_days: number
    futures_aligned_days: number
    futures_missing_dates: string[]
    development_end: string
  }
  hypothesis: {
    source: string
    rule: string
    application: string
    selection: string
    missing_same_day_futures_action: string
    current_day_futures_fields: string[]
    latest_input_strictly_before_option_date: boolean
  }
  directionCounts: {
    CALL: number
    PUT: number
  }
  summary: StrategyThreePeriod & {
    initialCash: number
    endingCash: number
  }
  development: StrategyThreePeriod
  validation: StrategyThreePeriod
  paperHypothesisTest: {
    strategyVersion: string
    baseStrategy: string
    rule: string
    all: StrategyThreePeriod
    development: StrategyThreePeriod
    validation: StrategyThreePeriod
  }
  candidates: StrategyFourCandidate[]
  comparison: {
    to_s3_v03_total_pnl: number
    to_s3_v03_development_pnl: number
    to_s3_v03_validation_pnl: number
    to_s3_v01_total_pnl: number
  }
  futuresStudy: {
    dataProfile: {
      path: string
      rows: number
      start: string
      end: string
      descending_in_source: boolean
      duplicate_dates_in_source: number
      excluded_ohlc_rows: {
        date: string
        open: number
        high: number
        low: number
        close: number
      }[]
    }
    weeklyRows: number
    weeklyStart: string
    weeklyEnd: string
    indicators: {
      name: string
      biasedTouchAccuracy: number
      shiftedTouchAccuracy: number
      shiftedEndpointDirectionAccuracy: number
      highVolTouchAccuracy: number
      highVolEndpointDirectionAccuracy: number
      overstatement: number
    }[]
    interpretationBoundary: {
      reported_accuracy_is: string
      reported_accuracy_is_not: string
      lsma_formula: string
      safe_option_alignment: string
    }
  }
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    entryFilled: boolean
    code: string
    callPut: string
    buyPrincipal: number
    entryStages: number
    exitReason: string
    futuresOpen: number
    shiftedLsma: number
    lsmaDistancePct: number
    lsmaReferenceWeek: string
    lsmaLatestInputWeek: string
    lsmaTowardDirection: string
    lsmaSlopeDirection: string
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyGroupedResult {
  group: string
  count: number
  profitableCount: number
  losingCount: number
  totalPnl: number
  averagePnl: number
}

export interface StrategyFivePeriod extends StrategyThreePeriod {
  breakEvenDays: number
  confirmedDays: number
}

export interface StrategyFiveAnalysisResponse {
  status: string
  strategyVersion: string
  source: {
    document: string
    signal_inputs: string[]
    excluded_inputs: string[]
  }
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_is_independent: boolean
  }
  rules: {
    morning_observation_window: number[]
    premium_range: number[]
    contract_selection: string
    maximum_campaigns_per_day: number
    daily_principal_limit: number
    entry: string
    confirmation_multiple: number
    confirmation_window_minutes: number
    unconfirmed_action: string
    confirmed_exit: Record<string, string>
    execution: {
      slippage: number
      commission_per_contract: number
      entry_volume_participation: number
      exit_volume_participation: number
    }
  }
  summary: StrategyFivePeriod & {
    initialCash: number
    endingCash: number
  }
  development: StrategyFivePeriod
  validation: StrategyFivePeriod
  analysis: {
    byConfirmation: StrategyGroupedResult[]
    byCallPut: StrategyGroupedResult[]
    byExitReason: StrategyGroupedResult[]
  }
  daily: {
    date: string
    startCash: number
    endCash: number
    pnl: number
    signalFound: boolean
    entryFilled: boolean
    code: string
    callPut: string
    signalMinute: number | null
    observedPrice: number
    entryMinute: number | null
    initialPrice: number
    entryQuantity: number
    buyPrincipal: number
    confirmed: boolean
    confirmationMinute: number | null
    reached2x: boolean
    reached5x: boolean
    reached10x: boolean
    exitReason: string
    exitMinute: number | null
    expiredQuantity: number
    mfeMultiple: number
    maePct: number
  }[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyFiveV03Period extends StrategyThreePeriod {
  breakEvenDays: number
  averageTradeDayPnl: number
  averageBuyPrincipal: number
  earlyTradeDays: number
  lateTradeDays: number
  targetExitDays: number
  stopExitDays: number
  initialCash: number
  endingCash: number
}

export interface StrategyFiveV03Daily {
  strategy: string
  date: string
  startCash: number
  endCash: number
  pnl: number
  signalFound: boolean
  entryFilled: boolean
  code: string
  callPut: string
  confirmationBranch: string
  observationMinute: number | null
  observationPrice: number
  confirmationMinute: number | null
  entryMinute: number | null
  entryPrice: number
  entryQuantity: number
  buyPrincipal: number
  buyFee: number
  reached2x: boolean
  stopTriggered: boolean
  grossSales: number
  sellFee: number
  exitReason: string
  exitMinute: number | null
  expiredQuantity: number
  mfeMultiple: number
  maePct: number
}

export interface StrategyFiveV03Portfolio {
  strategyVersion: string
  summary: StrategyFiveV03Period
  development: StrategyFiveV03Period
  validation: StrategyFiveV03Period
  analysis: {
    byCallPut: StrategyGroupedResult[]
    byExitReason: StrategyGroupedResult[]
    entryExecution: {
      averageEntryToP0Multiple: number
      medianEntryToP0Multiple: number
      averagePremiumOver1_5xPct: number
      maximumPremiumOver1_5xPct: number
    }
    worstDays: StrategyFiveV03Daily[]
  }
  daily: StrategyFiveV03Daily[]
  audit: {
    passed: boolean
    errorCount: number
  }
}

export interface StrategyFiveV03AnalysisResponse {
  status: string
  strategyVersion: string
  parentStrategy: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_is_independent: boolean
  }
  sourceIntent: Record<string, string | boolean>
  rules: Record<string, unknown>
  eventStudy: {
    eligibleContracts: number
    ambiguousInitialBar: number
    orderedContracts: number
    early: {
      count: number
      reached2x: number
      reached2xPct: number
      reached5x: number
      reached10x: number
      reached10xPct: number
    }
    earlyUnconfirmed: {
      count: number
      reached003: number
      reached003Pct: number
      eventual10x: number
      eventual10xPct: number
    }
    late: {
      count: number
      reached2x: number
      reached2xPct: number
      reached5x: number
      reached10x: number
      reached10xPct: number
    }
    never: {
      count: number
      reached003: number
      reached003Pct: number
    }
  }
  portfolios: {
    early: StrategyFiveV03Portfolio
    late: StrategyFiveV03Portfolio
  }
  branchComparison: {
    lateMinusEarlyTotalPnl: number
    lateMinusEarlyMaxDrawdown: number
    lateMinusEarlyTradeDays: number
  }
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyFiveV04Period {
  days: number
  tradeDays: number
  profitableDays: number
  losingDays: number
  breakEvenDays: number
  winRatePct: number
  totalPnl: number
  profitFactor: number
  minimumDayPnl: number
  maximumDayPnl: number
  maxDrawdown: number
  pnlExcludingBest3Days: number
  pnlExcludingBest5Days: number
  initialBuyPrincipal: number
  averageInitialBuyPrincipal: number
  earlyConfirmedPositions: number
  earlyFailedPositions: number
  lateSignalDays: number
  lateReentryDays: number
  lateBuyPrincipal: number
  expiredQuantity: number
  initialCash: number
  endingCash: number
}

export interface StrategyFiveV04Daily {
  strategy: string
  date: string
  startCash: number
  endCash: number
  pnl: number
  eligibleContracts: number
  activePremiumBins: number
  initialPositions: number
  initialBuyPrincipal: number
  earlyConfirmedPositions: number
  earlyFailedPositions: number
  failedSaleProceeds: number
  lateSignalFound: boolean
  lateReentryFilled: boolean
  lateCode: string
  lateCallPut: string
  lateConfirmationMinute: number | null
  lateEntryMinute: number | null
  lateBuyPrincipal: number
  totalBuyPrincipal: number
  maximumDeployedPrincipal: number
  totalFees: number
  expiredQuantity: number
}

export interface StrategyFiveV04PositionExpectation {
  group: string
  count: number
  profitableCount: number
  losingCount: number
  totalBuyPrincipal: number
  totalPnl: number
  expectedNetReturnPct: number
  averagePnl: number
}

export interface StrategyFiveV04Portfolio {
  strategyVersion: string
  rules: Record<string, string>
  summary: StrategyFiveV04Period
  development: StrategyFiveV04Period
  validation: StrategyFiveV04Period
  positionExpectation: StrategyFiveV04PositionExpectation[]
  worstDays: StrategyFiveV04Daily[]
  daily: StrategyFiveV04Daily[]
  audit: {
    passed: boolean
    errorCount: number
  }
}

export interface StrategyFiveV04AnalysisResponse {
  status: string
  strategyVersion: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_is_independent: boolean
  }
  pptClaim: {
    eligible: number
    early1_5x: number
    sameBarAmbiguous: number
    failed1_5x: number
    earlyPeakBuckets: Record<string, number>
  }
  expectation: {
    warning: string
    conditionalEarlyPeakFloorMultiple: number
    all1320OracleFloorMultiple: number
    ordered1283OracleFloorMultiple: number
    allOrZeroTargets: {
      target1_5x: number
      target2x: number
      target5x: number
      target10x: number
    }
  }
  rawValidation: {
    definition: string
    eligible: number
    sameBarAmbiguous: number
    orderedConfirmed: number
    orderedFailed: number
    confirmedPeakBuckets: Record<string, number>
    confirmedPeakMedian: number
    maximumPeakMultiple: number
    matchesPptExactly: boolean
  }
  rules: Record<string, unknown>
  portfolios: {
    ev: StrategyFiveV04Portfolio
    staged: StrategyFiveV04Portfolio
  }
  audit: {
    passed: boolean
    errorCount: number
    rawMatchesPpt: boolean
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyFiveV05AnalysisResponse {
  status: string
  strategyVersion: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_is_independent: boolean
  }
  expectation: {
    source: string
    conditionalPeakFloorMultiple: number
    warning: string
  }
  rules: Record<string, unknown>
  forcedExit: {
    minute: number
    fullFillPositions: number
    fullFillQuantity: number
    noTradeZeroPositions: number
    noTradeZeroQuantity: number
  }
  summary: StrategyFiveV04Period
  development: StrategyFiveV04Period
  validation: StrategyFiveV04Period
  positionExpectation: StrategyFiveV04PositionExpectation[]
  worstDays: StrategyFiveV04Daily[]
  daily: StrategyFiveV04Daily[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyFiveV06AnalysisResponse {
  status: string
  strategyVersion: string
  scope: {
    start: string
    end: string
    expiry_days: number
    development_end: string
    validation_is_independent: boolean
  }
  pptClaim: {
    total: number
    confirmed30m: number
    sameBarAmbiguous: number
    strictUnconfirmed30m: number
    confirmedReached2x: number
    confirmedReached2xPct: number
    strictUnconfirmedReached003: number
    strictUnconfirmedReached003Pct: number
    combinedUnconfirmedIncludingAmbiguous: number
    combinedReached003: number
    combinedReached003Pct: number
    combinedNotReached003: number
    non003Reached10x: number
    non003Reached10xPct: number
    interpretation: string
  }
  rules: Record<string, unknown>
  confirmedOutcomes: {
    positions: number
    reached10xSignalPositions: number
    targetSaleFilledPositions: number
    timeExitSignalPositions: number
    timeSaleFilledPositions: number
    positionsWithExpiredQuantity: number
  }
  summary: StrategyFiveV04Period
  development: StrategyFiveV04Period
  validation: StrategyFiveV04Period
  positionExpectation: StrategyFiveV04PositionExpectation[]
  worstDays: StrategyFiveV04Daily[]
  daily: StrategyFiveV04Daily[]
  audit: {
    passed: boolean
    errorCount: number
  }
  limitations: string[]
  generatedAt: string
}

export interface StrategyTrade {
  minute: number
  side: 'BUY' | 'SELL' | 'EXPIRE'
  reason: string
  stage: number
  quantity: number
  price: number
  principal: number
  fee: number
  cashFlow: number
  executionId?: string
  entryMinute?: number
  entryPrice?: number
  entryCashCost?: number
  realizedPnl?: number | null
  realizedReturnPct?: number | null
  stopPolicy?: 'NO_PRICE_STOP' | 'P0_0991_FLOOR' | 'AVG_P0_0991' | 'REV_DAY_LOW'
  stopPrice?: number | null
  executionContext?: {
    mode: string
    targetMultiple: number
    activationMinute: number
    p0Field: string
    sourceBuyFile: string
    sourceBuyRow: number
    sourceSellFile: string
    sourceSellRow: number
    orderSequence: number
    budgetBefore: number
    budgetAfter: number
    quantityByBudget: number
    quantityByVolume: number
    targetPrice: number
  }
}

export interface StrategyChartLevel {
  key:
    | 'P0'
    | 'CONFIRM_1_5X'
    | 'DECAY_HALF'
    | 'DECAY_FINAL'
    | 'TARGET_EV'
    | 'TARGET_2X'
    | 'TARGET_5X'
    | 'TARGET_10X'
  label: string
  price: number
}

export interface StrategyTradeContext {
  branch: 'EARLY_CONFIRMED' | 'EARLY_FAILED' | 'LATE_REENTRY' | string
  observationMinute: number
  observationPrice: number
  confirmationMinute: number | null
  levels: StrategyChartLevel[]
}

export interface StrategyTradeRecord {
  id: string
  date: string
  code: string
  callPut: string
  campaign: number
  pnl: number
  buyPrincipal: number
  fees: number
  firstMinute: number
  lastMinute: number
  pairSignal?: {
    code: string
    callPut: string
    p0: number
    minute: number
    close: number
    ownP0: number
    ownP0Minute: number
    decisionClose: number
    pairRule: 'exact_p0' | 'nearest_p0'
    series: string
    productKind: string
    ma120CrossMinute?: number | null
    ma120CrossClose?: number | null
    ma120CrossValue?: number | null
    orderReadyMinute?: number | null
    ma120GapAnchor?: string
    ma120CrossMa5?: number | null
    ma120CrossType?: string
    ma120PriorDate?: string
    ma120PriorCode?: string
    signalPriorCode?: string
    ma120CrossPrevClose?: number | null
    ma120CrossPrevValue?: number | null
  } | null
  strategyContext: StrategyTradeContext | null
  trades: StrategyTrade[]
}

export interface StrategyTradeRecordsResponse {
  strategyVersion: string
  strategyLabel: string
  dataRevision?: string
  dataUpdatedAt?: string
  executionProfitAvailable?: boolean
  lossesOnly: boolean
  count: number
  summary: {
    tradeDays: number
    profitableDays: number
    losingDays: number
    breakEvenDays: number
    winRatePct: number
    totalPnl: number
  }
  records: StrategyTradeRecord[]
  strategies: {
    version: string
    label: string
    tradeDays: number
    profitableDays: number
    losingDays: number
    breakEvenDays: number
    winRatePct: number
    totalPnl: number
  }[]
}

export interface StrategyPerformanceMetricsResponse {
  strategyVersion: string
  strategyLabel: string
  period: {
    start: string
    end: string
    strategyEventDays: number
    weekdayObservations: number
    holdingYears: number
  }
  assumptions: {
    tradingDaysPerYear: number
    riskFreeAnnualPct: number
    riskFreeSource: string
    targetAnnualPct: number
    targetSource: string
    benchmark: string
    returnCalendar: string
    annualReturnBasis: string
  }
  metrics: {
    annualizedReturnPct: number | null
    dailyReturnDeviationPct: number
    annualizedVolatilityPct: number
    sharpeRatio: number | null
    lpm1: number
    lpm2: number
    omegaRatio: number | null
    sortinoRatio: number | null
    beta: number | null
    maximumDrawdownPct: number
  }
  coverage: {
    observations: number
    benchmarkObservations: number
    missingBenchmarkDates: string[]
  }
  warnings: string[]
}

export interface StrategyVersionMetadata {
  targetMultiple?: number
  /** 'base' (S1-v0.x), 'base2' (S1-v1.x), 'base3' (S1-v2.5) or 'base4' (S1-v3.5); groups strategies in menus and comparisons. */
  base?: string
  family: string
  familyLabel: string
  title: string
  summary: string
  status: string
  entry: string[]
  exit: string[]
  risk: string[]
}

export interface StrategyVersionSummary {
  period: {
    start: string
    end: string
  }
  expiryDays: number
  signalDays: number
  tradeDays: number
  profitableDays: number
  losingDays: number
  breakEvenDays: number
  noTradeDays: number
  winRatePct: number
  initialCash: number
  endingCash: number
  totalPnl: number
  totalReturnPct: number
  profitFactor: number | null
  averageTradeDayPnl: number
  minimumDayPnl: number
  maximumDayPnl: number
  maxDrawdown: number
  maxDrawdownPct: number
  pnlExcludingBest3Days: number
  pnlExcludingBest5Days: number
  totalBuyPrincipal: number
  totalFees: number
  expiredQuantity: number
}

export interface StrategyVersionCatalogItem {
  version: string
  label: string
  metadata: StrategyVersionMetadata
  summary: StrategyVersionSummary
  returnRank: number
}

export interface StrategyVersionCatalogResponse {
  count: number
  defaultStrategyVersion: string
  rankingBasis: string
  comparisonWarning: string
  strategies: StrategyVersionCatalogItem[]
}

export interface StrategyComparisonPoint {
  date: string
  endCash: number
  pnl: number
  returnPct: number
}

export interface StrategyComparisonSeries {
  version: string
  label: string
  family: string
  title: string
  period: {
    start: string
    end: string
  }
  initialCash: number
  endingCash: number
  totalPnl: number
  totalReturnPct: number
  winRatePct: number
  points: StrategyComparisonPoint[]
}

export interface StrategyComparisonResponse {
  period: {
    start: string
    end: string
  }
  valueBasis: string
  selectedCount: number
  series: StrategyComparisonSeries[]
}

export interface StrategyLogicResponse {
  strategyVersion: string
  strategyLabel: string
  metadata: StrategyVersionMetadata
  summary: StrategyVersionSummary
  document: {
    available: boolean
    name: string | null
    content: string | null
    note: string
  }
}

export interface StrategyVersionDaily {
  date: string
  startCash: number
  endCash: number
  pnl: number
  tradeDay: boolean
}

export interface StrategyVersionDetailResponse {
  dataAvailability?: {
    candidateDays: number
    computedDays: number
    excludedDays: number
    excluded: { date: string; reason: string }[]
    officialMappingVerified: boolean
  } | null
  strategyVersion: string
  strategyLabel: string
  metadata: StrategyVersionMetadata
  availableYears?: string[]
  selectedYear?: string | null
  summary: StrategyVersionSummary
  ranking: {
    returnRank: number
    strategyCount: number
    isHighestReturn: boolean
    basis: string
    warning: string
  }
  daily: StrategyVersionDaily[]
  worstDays: StrategyVersionDaily[]
  bestDays: StrategyVersionDaily[]
  monthlyLosses: {
    month: string
    lossDays: number
    totalLoss: number
    averageLoss: number
    worstLoss: number
  }[]
  exitReasons: {
    reason: string
    count: number
    profitableCount: number
    losingCount: number
    breakEvenCount: number
    totalPnl: number
    averagePnl: number
  }[]
}

export interface StrategySeedBacktestDaily extends StrategyVersionDaily {
  requiredCash: number
  skippedForCash: boolean
}

export interface StrategySeedBacktestResponse {
  strategyVersion: string
  strategyLabel: string
  initialCash: number
  originalInitialCash: number
  rules: {
    changedParameter: string
    entryExitRules: string
    positionQuantities: string
    leverage: string
    insufficientCashAction: string
  }
  summary: StrategyVersionSummary
  execution: {
    originalTradeDays: number
    executedTradeDays: number
    skippedTradeDays: number
    skippedDates: {
      date: string
      availableCash: number
      requiredCash: number
    }[]
  }
  daily: StrategySeedBacktestDaily[]
  worstDays: StrategySeedBacktestDaily[]
  bestDays: StrategySeedBacktestDaily[]
  monthlyLosses: StrategyVersionDetailResponse['monthlyLosses']
  exitReasons: StrategyVersionDetailResponse['exitReasons']
  performanceMetrics: StrategyPerformanceMetricsResponse
}
