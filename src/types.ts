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
  trades: StrategyTrade[]
}

export interface StrategyTradeRecordsResponse {
  strategyVersion: string
  strategyLabel: string
  lossesOnly: boolean
  count: number
  summary: {
    tradeDays: number
    profitableDays: number
    losingDays: number
    breakEvenDays: number
    winRatePct: number
  }
  records: StrategyTradeRecord[]
  strategies: {
    version: string
    label: string
  }[]
}
