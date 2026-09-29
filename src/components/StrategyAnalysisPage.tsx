import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchStrategyFiveAnalysis,
  fetchStrategyFourAnalysis,
  fetchStrategyOneAnalysis,
  fetchStrategyThreeAnalysis,
  fetchStrategyThreeV02Analysis,
  fetchStrategyThreeV03Analysis,
  fetchStrategyTwoAnalysis,
  fetchStrategyTwoV02Analysis,
  fetchStrategyTwoV03Analysis,
} from '../api'
import type {
  StrategyAnalysisResponse,
  StrategyFiveAnalysisResponse,
  StrategyFourAnalysisResponse,
  StrategyLossGroup,
  StrategyThreeAnalysisResponse,
  StrategyThreeV02AnalysisResponse,
  StrategyThreeV03AnalysisResponse,
  StrategyTwoAnalysisResponse,
} from '../types'
import { BacktestEquityChart } from './BacktestEquityChart'
import {
  StrategyTradeInspector,
  type StrategyTradeSelection,
} from './StrategyTradeInspector'

const EXIT_LABELS: Record<string, string> = {
  STOP_30_PERCENT: '-30% 손절',
  STOP_MA_REVERSAL: 'MA 역전',
  STOP_SETUP_LOW: '기준 저점 이탈',
  TARGET_2X_RECOVER: '2배 원금회수',
  TRAIL_OR_MA20: '추적·MA20',
  TARGET_2X_INITIAL: '최초가 2배',
  LATE_1_5_ALL: '미확인 1.5배 전량',
  TARGET_2X_ALL: '2배 전량',
  TARGET_5X_REMAINDER: '5배 잔량',
  DYNAMIC_TRAIL: '원금회수 후 추적',
  DYNAMIC_TRAIL_ALL: '2배 이후 전량 추적',
  NO_1_5X_30M: '30분 1.5배 미확인',
  TARGET_2X_HALF: '2배 절반',
  TARGET_5X_HALF_REMAINDER: '5배 잔량 절반',
  TARGET_10X_ALL: '10배 잔량 전량',
  UNFILLED_ZERO_VALUE: '미체결 잔량 0원',
  TIME: '시간청산',
}

const S3_EXIT_LABELS: Record<string, string> = {
  time_only: '시간청산만',
  two_x_all: '2배 전량',
  two_x_half_five_all: '2배 절반·5배 잔량',
  two_x_recover_five_all: '2배 원금회수·5배 잔량',
  ladder_2_5_10: '2·5·10배 분할',
  recover_trail: '원금회수·넓은 추적',
  recover_trail_balanced: '원금회수·중간 추적',
  recover_trail_tight: '원금회수·촘촘한 추적',
  trailing_only: '2배 이후 전량 추적',
}

const S4_DIRECTION_LABELS: Record<string, string> = {
  baseline: '선물 필터 없음',
  toward_gate: '논문 방향·기존 신호 게이트',
  toward_filter: '논문 방향·후보 선필터',
  away_filter: 'LSMA 추세 방향',
  slope_filter: 'LSMA 기울기 방향',
  consensus_filter: '평균회귀·기울기 합의',
}

function money(value: number, withSign = false) {
  const sign = withSign && value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('ko-KR')}원`
}

function percent(value: number) {
  return `${value.toFixed(2)}%`
}

function winRate(profitableDays: number, tradeDays: number) {
  return percent(tradeDays > 0 ? (profitableDays / tradeDays) * 100 : 0)
}

function dateLabel(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function minuteLabel(value: number) {
  return `${String(Math.floor(value / 100)).padStart(2, '0')}:${String(value % 100).padStart(2, '0')}`
}

function labelForGroup(value: string) {
  return EXIT_LABELS[value] ?? value
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

interface LossBreakdownProps {
  title: string
  subtitle: string
  rows: StrategyLossGroup[]
}

function LossBreakdown({ title, subtitle, rows }: LossBreakdownProps) {
  const maximum = Math.max(...rows.map((row) => Math.abs(row.totalLoss)), 1)
  return (
    <article className="loss-breakdown">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
      <div className="loss-bars">
        {rows.map((row) => (
          <div className="loss-bar-row" key={row.group}>
            <div className="loss-bar-label">
              <span>{labelForGroup(row.group)}</span>
              <small>{row.lossCount}건</small>
            </div>
            <div className="loss-bar-track">
              <span
                style={{
                  width: `${Math.max(4, (Math.abs(row.totalLoss) / maximum) * 100)}%`,
                }}
              />
            </div>
            <strong>{money(row.totalLoss)}</strong>
          </div>
        ))}
      </div>
    </article>
  )
}

export function StrategyAnalysisPage() {
  const [data, setData] = useState<StrategyAnalysisResponse | null>(null)
  const [strategyTwo, setStrategyTwo] =
    useState<StrategyTwoAnalysisResponse | null>(null)
  const [strategyTwoImproved, setStrategyTwoImproved] =
    useState<StrategyTwoAnalysisResponse | null>(null)
  const [strategyTwoAdaptive, setStrategyTwoAdaptive] =
    useState<StrategyTwoAnalysisResponse | null>(null)
  const [strategyThree, setStrategyThree] =
    useState<StrategyThreeAnalysisResponse | null>(null)
  const [strategyThreeDouble, setStrategyThreeDouble] =
    useState<StrategyThreeV02AnalysisResponse | null>(null)
  const [strategyThreeImproved, setStrategyThreeImproved] =
    useState<StrategyThreeV03AnalysisResponse | null>(null)
  const [strategyFour, setStrategyFour] =
    useState<StrategyFourAnalysisResponse | null>(null)
  const [strategyFive, setStrategyFive] =
    useState<StrategyFiveAnalysisResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tradeSelection, setTradeSelection] =
    useState<StrategyTradeSelection | null>(null)

  const inspectLossDate = useCallback(
    (
      strategy: string,
      date: string,
      code?: string,
      campaign?: number,
    ) => {
      setTradeSelection({
        requestId: Date.now(),
        strategy,
        date,
        code,
        campaign,
      })
    },
    [],
  )
  const lossDayHandlers = useMemo(
    () => ({
      strategyOne: (date: string) => inspectLossDate('S1-v0.1', date),
      strategyTwo: (date: string) => inspectLossDate('S2-v0.2', date),
      strategyThree: (date: string) => inspectLossDate('S3-v0.1', date),
      strategyThreeDouble: (date: string) =>
        inspectLossDate('S3-v0.2', date),
      strategyThreeImproved: (date: string) =>
        inspectLossDate('S3-v0.3', date),
      strategyFour: (date: string) => inspectLossDate('S4-v0.2', date),
      strategyFive: (date: string) => inspectLossDate('S5-v0.2', date),
    }),
    [inspectLossDate],
  )

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    Promise.all([
      fetchStrategyOneAnalysis(controller.signal),
      fetchStrategyTwoAnalysis(controller.signal),
      fetchStrategyTwoV02Analysis(controller.signal),
      fetchStrategyTwoV03Analysis(controller.signal),
      fetchStrategyThreeAnalysis(controller.signal),
      fetchStrategyThreeV02Analysis(controller.signal),
      fetchStrategyThreeV03Analysis(controller.signal),
      fetchStrategyFourAnalysis(controller.signal),
      fetchStrategyFiveAnalysis(controller.signal),
    ])
      .then(
        ([
          strategyOneResponse,
          strategyTwoResponse,
          strategyTwoImprovedResponse,
          strategyTwoAdaptiveResponse,
          strategyThreeResponse,
          strategyThreeDoubleResponse,
          strategyThreeImprovedResponse,
          strategyFourResponse,
          strategyFiveResponse,
        ]) => {
          if (active) {
            setData(strategyOneResponse)
            setStrategyTwo(strategyTwoResponse)
            setStrategyTwoImproved(strategyTwoImprovedResponse)
            setStrategyTwoAdaptive(strategyTwoAdaptiveResponse)
            setStrategyThree(strategyThreeResponse)
            setStrategyThreeDouble(strategyThreeDoubleResponse)
            setStrategyThreeImproved(strategyThreeImprovedResponse)
            setStrategyFour(strategyFourResponse)
            setStrategyFive(strategyFiveResponse)
          }
        },
      )
      .catch((reason: unknown) => {
        if (active && !isAbortError(reason)) {
          setError(
            reason instanceof Error ? reason.message : '전략 분석 조회 실패',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const findings = useMemo(() => {
    if (!data) return []
    const exit = data.lossAnalysis.byExitReason[0]
    const staged = data.lossAnalysis.byTrancheCount.find(
      (row) => row.group === '3',
    )
    const opening = data.lossAnalysis.byEntryTime.find(
      (row) => row.group === '08:45-09:59',
    )
    return [
      exit && {
        title: `${labelForGroup(exit.group)} 손실 집중`,
        value: money(exit.totalLoss),
        detail: `${exit.lossCount}건 · 평균 ${money(exit.averageLoss)}`,
      },
      staged && {
        title: '3단계 전량 진입 손실',
        value: money(staged.totalLoss),
        detail: `${staged.lossCount}건 · 평균 ${money(staged.averageLoss)}`,
      },
      opening && {
        title: '오전 10시 이전 손실',
        value: money(opening.totalLoss),
        detail: `${opening.lossCount}건의 손실 캠페인`,
      },
    ].filter(Boolean) as {
      title: string
      value: string
      detail: string
    }[]
  }, [data])

  if (loading) {
    return <div className="analysis-loading">전략 손실을 집계하는 중입니다.</div>
  }
  if (
    error ||
    !data ||
    !strategyTwo ||
    !strategyTwoImproved ||
    !strategyTwoAdaptive ||
    !strategyThree ||
    !strategyThreeDouble ||
    !strategyThreeImproved ||
    !strategyFour ||
    !strategyFive
  ) {
    return (
      <div className="analysis-error">
        {error || '표시할 전략 분석 결과가 없습니다.'}
      </div>
    )
  }

  const { summary, lossAnalysis } = data
  const breakoutPattern = strategyThree.eventStudy.features.find(
    (row) => row.feature === 'r20_break5_ma20_up',
  )
  const volumeBreakoutPattern = strategyThree.eventStudy.features.find(
    (row) => row.feature === 'r20_break5_volume_ma20_up',
  )
  const selectedExit = strategyThree.exitCandidates.find(
    (row) => row.exitMode === strategyThree.rules.selected_exit,
  )
  const s3DoubleTwoStage = strategyThreeDouble.analysis.byEntryStages.find(
    (row) => row.group === '2',
  )
  const s3DoubleCrossExit = strategyThreeDouble.analysis.byExitReason.find(
    (row) => row.group === 'SECOND_DEATH_CROSS',
  )
  const s3ImprovedFailure =
    strategyThreeImproved.analysis.byExitReason.find(
      (row) => row.group === 'PATTERN_FAILURE_DEATH_CROSS',
    )
  const s3ImprovedTrail = strategyThreeImproved.analysis.byExitReason.find(
    (row) => row.group === 'RECOVER_THEN_TRAIL_25PCT',
  )
  const lsmaStudy = strategyFour.futuresStudy.indicators.find(
    (row) => row.name === 'LSMA',
  )
  const s5Confirmed = strategyFive.analysis.byConfirmation.find(
    (row) => row.group === 'True',
  )
  const s5Unconfirmed = strategyFive.analysis.byConfirmation.find(
    (row) => row.group === 'False',
  )
  return (
    <div className="strategy-analysis-page">
      <section className="analysis-hero">
        <div>
          <span className="card-kicker">STRATEGY RESEARCH LAB</span>
          <h2>S5 PPT 오전 모멘텀 경로 검증</h2>
          <p>
            LSMA·MA·VIX 없이 PPT의 30분 1.5배와 2·5·10배 경로만 검증
          </p>
        </div>
        <div className="analysis-audit">
          <span
            className={
              data.audit.passed &&
              strategyTwo.audit.passed &&
              strategyTwoImproved.audit.passed &&
              strategyTwoAdaptive.audit.passed &&
              strategyThree.audit.passed &&
              strategyThreeDouble.audit.passed &&
              strategyThreeImproved.audit.passed &&
              strategyFour.audit.passed &&
              strategyFive.audit.passed
                ? 'passed'
                : ''
            }
          />
          <div>
            <strong>
              {data.audit.passed &&
              strategyTwo.audit.passed &&
              strategyTwoImproved.audit.passed &&
              strategyTwoAdaptive.audit.passed &&
              strategyThree.audit.passed &&
              strategyThreeDouble.audit.passed &&
              strategyThreeImproved.audit.passed &&
              strategyFour.audit.passed &&
              strategyFive.audit.passed
                ? 'S1~S5 현금·수량 감사 통과'
                : '감사 확인 필요'}
            </strong>
            <small>전략 규칙은 stratgy.md에서만 변경</small>
          </div>
        </div>
      </section>

      <StrategyTradeInspector selection={tradeSelection} />

      <section className="strategy-comparison">
        <article className="strategy-result loss-card">
          <span>{data.strategyVersion}</span>
          <h3>기존 분할매수</h3>
          <strong>{money(summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>최대 낙폭</dt>
              <dd>{money(summary.maxDrawdown)}</dd>
            </div>
            <div>
              <dt>최고 5일 제외</dt>
              <dd>{money(summary.pnlExcludingBest5Days)}</dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>핵심 변경</strong>
          <span>1.00~1.49 → 2.50~5.00</span>
          <span>이른 분할매수 → 250만원 탐색</span>
          <span>20분 내 1.5배일 때만 증액</span>
          <span>-30% 손절 → 최초가 2배 청산</span>
        </div>
        <article className="strategy-result gain-card">
          <span>{strategyTwo.strategyVersion} · 실험 후보</span>
          <h3>탐색·확인 증액</h3>
          <strong>{money(strategyTwo.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>최대 낙폭</dt>
              <dd>{money(strategyTwo.summary.maxDrawdown)}</dd>
            </div>
            <div>
              <dt>최고 5일 제외</dt>
              <dd>{money(strategyTwo.summary.pnlExcludingBest5Days)}</dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="strategy-comparison">
        <article className="strategy-result gain-card">
          <span>{strategyTwo.strategyVersion} · 변경 전</span>
          <h3>기본 AND 신호</h3>
          <strong>{money(strategyTwo.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>후반 손익</dt>
              <dd>{money(strategyTwo.validation.totalPnl, true)}</dd>
            </div>
            <div>
              <dt>후반 최고 3일 제외</dt>
              <dd>{money(strategyTwo.validation.pnlExcludingBest3Days)}</dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>v0.2의 유일한 규칙 변경</strong>
          <span>MA10·40·60 포함 10개 진입 후보 비교</span>
          <span>현재 MA20 &gt; 5분 전 MA20 추가</span>
          <span>탐색·증액·2배 청산은 그대로 유지</span>
          <span>정배열 강제와 조기 실패청산은 미채택</span>
        </div>
        <article className="strategy-result gain-card">
          <span>{strategyTwoImproved.strategyVersion} · 현재 개선 후보</span>
          <h3>MA20 상승 확인</h3>
          <strong>{money(strategyTwoImproved.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>후반 손익</dt>
              <dd>
                {money(strategyTwoImproved.validation.totalPnl, true)}
              </dd>
            </div>
            <div>
              <dt>후반 최고 3일 제외</dt>
              <dd>
                {money(
                  strategyTwoImproved.validation.pnlExcludingBest3Days,
                  true,
                )}
              </dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="strategy-comparison">
        <article className="strategy-result gain-card">
          <span>{strategyTwoImproved.strategyVersion} · 비교 기준</span>
          <h3>미확인 거래도 2배 대기</h3>
          <strong>{money(strategyTwoImproved.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>수익/손실일 · 승률</dt>
              <dd>
                {strategyTwoImproved.summary.profitableDays}/
                {strategyTwoImproved.summary.losingDays} ·{' '}
                {winRate(
                  strategyTwoImproved.summary.profitableDays,
                  strategyTwoImproved.summary.tradeDays,
                )}
              </dd>
            </div>
            <div>
              <dt>후반 손익</dt>
              <dd>{money(strategyTwoImproved.validation.totalPnl, true)}</dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>S2-v0.3 확인 여부별 목표</strong>
          <span>20분 내 1.5배 확인 거래는 기존 2배 목표 유지</span>
          <span>미확인 거래는 이후 1.5배에서 전량청산</span>
          <span>승률은 올랐지만 개발·후반·전체 손익 모두 하락</span>
          <span>버전은 기록하되 v0.2를 대체하지 않음</span>
        </div>
        <article className="strategy-result loss-card">
          <span>{strategyTwoAdaptive.strategyVersion} · 미승격</span>
          <h3>미확인 1.5배 전량청산</h3>
          <strong>{money(strategyTwoAdaptive.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>v0.2 대비</dt>
              <dd>
                {money(
                  strategyTwoAdaptive.summary.totalPnl -
                    strategyTwoImproved.summary.totalPnl,
                  true,
                )}
              </dd>
            </div>
            <div>
              <dt>후반 손익</dt>
              <dd>{money(strategyTwoAdaptive.validation.totalPnl, true)}</dd>
            </div>
          </dl>
        </article>
      </section>

      <div className="analysis-divider">
        <span>{strategyThree.strategyVersion}</span>
        5배·10배 공통점에서 만든 진입·청산 분리 전략
      </div>

      <section className="finding-strip s3-finding-strip">
        <article>
          <small>분석 가능한 저점 사례</small>
          <strong>
            {strategyThree.eventStudy.scope.eligible_contracts.toLocaleString(
              'ko-KR',
            )}
            건
          </strong>
          <span>
            원본 1.00~5.00 저점 · 2025-10~2026-08
          </span>
        </article>
        <article>
          <small>1.2배 회복·5분 돌파·MA20 상승</small>
          <strong>
            5배 {breakoutPattern?.fiveXWithPattern ?? 0}/
            {breakoutPattern?.fiveXCount ?? 0}건
          </strong>
          <span>
            10배 {breakoutPattern?.tenXWithPattern ?? 0}/
            {breakoutPattern?.tenXCount ?? 0}건 · 비5배에도{' '}
            {breakoutPattern?.nonFiveXPatternPct ?? 0}%
          </span>
        </article>
        <article>
          <small>위 조건 + 직전 20분 평균 초과 거래량</small>
          <strong>
            5배 {volumeBreakoutPattern?.fiveXCommonalityPct ?? 0}%
          </strong>
          <span>
            10배 {volumeBreakoutPattern?.tenXCommonalityPct ?? 0}% · 패턴 후
            5배 확률 {volumeBreakoutPattern?.fiveXRateWhenPatternPct ?? 0}%
          </span>
        </article>
      </section>

      <section className="analysis-summary strategy-two-summary">
        <div className="positive">
          <small>S3 누적 순손익</small>
          <strong>{money(strategyThree.summary.totalPnl, true)}</strong>
          <span>
            승률{' '}
            {winRate(
              strategyThree.summary.profitableDays,
              strategyThree.summary.tradeDays,
            )}{' '}
            · 거래 {strategyThree.summary.tradeDays}일
          </span>
          <span>
            S2-v0.2 대비{' '}
            {money(
              strategyThree.summary.totalPnl -
                strategyTwoImproved.summary.totalPnl,
              true,
            )}
          </span>
        </div>
        <div>
          <small>개발 2025-10~2026-04</small>
          <strong>{money(strategyThree.development.totalPnl, true)}</strong>
          <span>
            최고 3일 제외{' '}
            {money(strategyThree.development.pnlExcludingBest3Days, true)}
          </span>
        </div>
        <div className={strategyThree.validation.totalPnl >= 0 ? 'positive' : 'negative'}>
          <small>후반 2026-05~08</small>
          <strong>{money(strategyThree.validation.totalPnl, true)}</strong>
          <span>
            최고 3일 제외{' '}
            {money(strategyThree.validation.pnlExcludingBest3Days, true)}
          </span>
        </div>
        <div>
          <small>진입 후 장중 도달</small>
          <strong>
            {strategyThree.summary.reached2xDays}/
            {strategyThree.summary.reached5xDays}/
            {strategyThree.summary.reached10xDays}일
          </strong>
          <span>2배 / 5배 / 10배</span>
        </div>
        <div>
          <small>선택 진입</small>
          <strong>{strategyThree.rules.selected_entry.name}</strong>
          <span>
            저점 {strategyThree.rules.selected_entry.low_lookback}분 ·{' '}
            {strategyThree.rules.selected_entry.rebound}배 회복
          </span>
        </div>
        <div>
          <small>선택 청산</small>
          <strong>
            {S3_EXIT_LABELS[strategyThree.rules.selected_exit] ??
              strategyThree.rules.selected_exit}
          </strong>
          <span>개발 구간 총손익으로만 선택</span>
        </div>
      </section>

      <section className="exit-overview">
        <div className="analysis-section-header">
          <div>
            <h3>같은 S3 진입 목록의 청산 규칙 비교</h3>
            <p>
              후반 성과는 선택에 쓰지 않았습니다. 굵은 행이 개발 구간에서
              선택된 고정 S3입니다.
            </p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="analysis-table">
            <thead>
              <tr>
                <th>청산 규칙</th>
                <th>개발 손익</th>
                <th>후반 손익</th>
                <th>전체 손익</th>
                <th>최대 낙폭</th>
                <th>개발 최고 3일 제외</th>
              </tr>
            </thead>
            <tbody>
              {strategyThree.exitCandidates.map((candidate) => (
                <tr
                  key={candidate.exitMode}
                  className={
                    candidate.exitMode === strategyThree.rules.selected_exit
                      ? 'selected-strategy-row'
                      : ''
                  }
                >
                  <td>
                    {S3_EXIT_LABELS[candidate.exitMode] ?? candidate.exitMode}
                  </td>
                  <td>{money(candidate.development.totalPnl, true)}</td>
                  <td>{money(candidate.validation.totalPnl, true)}</td>
                  <td>{money(candidate.all.totalPnl, true)}</td>
                  <td>{money(candidate.all.maxDrawdown)}</td>
                  <td>
                    {money(candidate.development.pnlExcludingBest3Days, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="analysis-equity strategy-two-equity">
        <div className="analysis-section-header">
          <div>
            <h3>S3 고정 선택 계좌곡선</h3>
            <p>
              {selectedExit
                ? `동일 진입 ${selectedExit.all.tradeDays}일 중 5배 잠재 ${selectedExit.all.reached5xDays}일·10배 잠재 ${selectedExit.all.reached10xDays}일`
                : '선택 청산 결과'}
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={strategyThree.daily}
          onLossDayClick={lossDayHandlers.strategyThree}
        />
      </section>

      <div className="analysis-divider">
        <span>{strategyThreeDouble.strategyVersion}</span>
        쌍바닥 3분할 진입·두 번째 데드크로스 청산
      </div>

      <section className="strategy-comparison">
        <article className="strategy-result gain-card">
          <span>{strategyThree.strategyVersion} · 이전 기준</span>
          <h3>단일진입·2배 전량청산</h3>
          <strong>{money(strategyThree.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>최대 낙폭</dt>
              <dd>{money(strategyThree.summary.maxDrawdown)}</dd>
            </div>
            <div>
              <dt>후반 손익</dt>
              <dd>{money(strategyThree.validation.totalPnl, true)}</dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>S3-v0.2 규칙 변경</strong>
          <span>첫 확정 골든크로스에 1차 매수</span>
          <span>기존 저점을 0.01 이상 하향 돌파하면 2차 매수</span>
          <span>8분 이상 뒤 두 번째 확정 골든크로스에 3차 매수</span>
          <span>두 번째 확정 데드크로스에서 전량청산</span>
        </div>
        <article className="strategy-result loss-card">
          <span>{strategyThreeDouble.strategyVersion} · 실험 결과</span>
          <h3>쌍바닥·쌍고점 MA 교차</h3>
          <strong>{money(strategyThreeDouble.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>v0.1 대비</dt>
              <dd>
                {money(
                  strategyThreeDouble.comparisonToParent
                    .total_pnl_difference,
                  true,
                )}
              </dd>
            </div>
            <div>
              <dt>후반 손익</dt>
              <dd>
                {money(strategyThreeDouble.validation.totalPnl, true)}
              </dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="analysis-summary">
        <div className="negative">
          <small>S3-v0.2 누적 순손익</small>
          <strong>{money(strategyThreeDouble.summary.totalPnl, true)}</strong>
          <span>종료 {money(strategyThreeDouble.summary.endingCash)}</span>
        </div>
        <div>
          <small>수익/손실일 · 승률</small>
          <strong>
            {strategyThreeDouble.summary.profitableDays}/
            {strategyThreeDouble.summary.losingDays} ·{' '}
            {winRate(
              strategyThreeDouble.summary.profitableDays,
              strategyThreeDouble.summary.tradeDays,
            )}
          </strong>
          <span>거래 {strategyThreeDouble.summary.tradeDays}일</span>
        </div>
        <div>
          <small>1·2·3단계 진입</small>
          <strong>
            {strategyThreeDouble.summary.oneStageDays}/
            {strategyThreeDouble.summary.twoStageDays}/
            {strategyThreeDouble.summary.threeStageDays}일
          </strong>
          <span>누적 신규매수 최대 500만원</span>
        </div>
        <div>
          <small>더 낮은 두 번째 저점</small>
          <strong>{strategyThreeDouble.summary.lowerLowDays}일</strong>
          <span>
            두 번째 골든크로스{' '}
            {strategyThreeDouble.summary.secondGoldenCrossDays}일
          </span>
        </div>
        <div>
          <small>두 번째 데드크로스 청산</small>
          <strong>
            {strategyThreeDouble.summary.secondDeathCrossExitDays}일
          </strong>
          <span>나머지는 15:15 또는 미체결 0원</span>
        </div>
        <div>
          <small>최대 낙폭</small>
          <strong>{money(strategyThreeDouble.summary.maxDrawdown)}</strong>
          <span>
            최고 3일 제외{' '}
            {money(strategyThreeDouble.summary.pnlExcludingBest3Days)}
          </span>
        </div>
      </section>

      <section className="finding-strip">
        <article>
          <small>상승 후 다시 손실</small>
          <strong>
            2배 도달 후 손실{' '}
            {strategyThreeDouble.analysis.losingDaysMfeAtLeast2x}일
          </strong>
          <span>
            1.5배 도달 후 손실{' '}
            {strategyThreeDouble.analysis.losingDaysMfeAtLeast1_5x}일
          </span>
        </article>
        <article>
          <small>2단계까지만 매수</small>
          <strong>{money(s3DoubleTwoStage?.totalPnl ?? 0, true)}</strong>
          <span>
            {s3DoubleTwoStage?.count ?? 0}일 중 손실{' '}
            {s3DoubleTwoStage?.losingCount ?? 0}일
          </span>
        </article>
        <article>
          <small>두 번째 데드크로스 청산</small>
          <strong>{money(s3DoubleCrossExit?.totalPnl ?? 0, true)}</strong>
          <span>
            {s3DoubleCrossExit?.count ?? 0}일 중 손실{' '}
            {s3DoubleCrossExit?.losingCount ?? 0}일
          </span>
        </article>
      </section>

      <section className="analysis-equity">
        <div className="analysis-section-header">
          <div>
            <h3>S3-v0.2 계좌곡선</h3>
            <p>
              개발 {money(strategyThreeDouble.development.totalPnl, true)} ·
              후반 {money(strategyThreeDouble.validation.totalPnl, true)}
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={strategyThreeDouble.daily}
          onLossDayClick={lossDayHandlers.strategyThreeDouble}
        />
      </section>

      <div className="analysis-divider">
        <span>{strategyThreeImproved.strategyVersion}</span>
        하락 중 매수 제거·확인 증액·2배 원금회수
      </div>

      <section className="strategy-comparison">
        <article className="strategy-result loss-card">
          <span>{strategyThreeDouble.strategyVersion} · 이전 실험</span>
          <h3>저점에서 바로 2차 매수</h3>
          <strong>{money(strategyThreeDouble.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>최대 낙폭</dt>
              <dd>{money(strategyThreeDouble.summary.maxDrawdown)}</dd>
            </div>
            <div>
              <dt>후반 손익</dt>
              <dd>
                {money(strategyThreeDouble.validation.totalPnl, true)}
              </dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>S3-v0.3 개선</strong>
          <span>100만원 탐색매수, 더 낮은 저점에서는 관찰만</span>
          <span>두 번째 골든크로스 200만원 증액</span>
          <span>3분 유지·MA20 상승 확인 후 200만원 증액</span>
          <span>2배에서 원금회수 후 25%·20%·15% 추적</span>
        </div>
        <article className="strategy-result gain-card">
          <span>{strategyThreeImproved.strategyVersion} · 개선 결과</span>
          <h3>확인 후 증액·원금 보호</h3>
          <strong>
            {money(strategyThreeImproved.summary.totalPnl, true)}
          </strong>
          <dl>
            <div>
              <dt>v0.2 대비</dt>
              <dd>
                {money(
                  strategyThreeImproved.comparison
                    .to_s3_v02_total_pnl,
                  true,
                )}
              </dd>
            </div>
            <div>
              <dt>후반 손익</dt>
              <dd>
                {money(strategyThreeImproved.validation.totalPnl, true)}
              </dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="analysis-summary">
        <div className="positive">
          <small>S3-v0.3 누적 순손익</small>
          <strong>
            {money(strategyThreeImproved.summary.totalPnl, true)}
          </strong>
          <span>종료 {money(strategyThreeImproved.summary.endingCash)}</span>
        </div>
        <div>
          <small>수익/손실일 · 승률</small>
          <strong>
            {strategyThreeImproved.summary.profitableDays}/
            {strategyThreeImproved.summary.losingDays} ·{' '}
            {winRate(
              strategyThreeImproved.summary.profitableDays,
              strategyThreeImproved.summary.tradeDays,
            )}
          </strong>
          <span>거래 {strategyThreeImproved.summary.tradeDays}일</span>
        </div>
        <div>
          <small>확정 쌍바닥</small>
          <strong>
            {strategyThreeImproved.summary.qualifiedPatternDays}일
          </strong>
          <span>
            3단계 진입 {strategyThreeImproved.summary.threeStageDays}일
          </span>
        </div>
        <div>
          <small>2배 도달·원금회수</small>
          <strong>
            {strategyThreeImproved.summary.reached2xDays}/
            {strategyThreeImproved.summary.principalRecoveredDays}일
          </strong>
          <span>잔량만 단계별 추적</span>
        </div>
        <div>
          <small>최대 낙폭</small>
          <strong>
            {money(strategyThreeImproved.summary.maxDrawdown)}
          </strong>
          <span>
            v0.2 {money(strategyThreeDouble.summary.maxDrawdown)}
          </span>
        </div>
        <div>
          <small>개발·후반</small>
          <strong>
            {money(strategyThreeImproved.development.totalPnl, true)} /{' '}
            {money(strategyThreeImproved.validation.totalPnl, true)}
          </strong>
          <span>후반 손실로 정식 승격 보류</span>
        </div>
      </section>

      <section className="finding-strip">
        <article>
          <small>패턴 실패 청산</small>
          <strong>
            {money(s3ImprovedFailure?.totalPnl ?? 0, true)}
          </strong>
          <span>
            {s3ImprovedFailure?.count ?? 0}일 중 손실{' '}
            {s3ImprovedFailure?.losingCount ?? 0}일
          </span>
        </article>
        <article>
          <small>원금회수 후 25% 추적</small>
          <strong>{money(s3ImprovedTrail?.totalPnl ?? 0, true)}</strong>
          <span>
            {s3ImprovedTrail?.count ?? 0}일 중 수익{' '}
            {s3ImprovedTrail?.profitableCount ?? 0}일
          </span>
        </article>
        <article>
          <small>최고 3일 제외</small>
          <strong>
            {money(strategyThreeImproved.summary.pnlExcludingBest3Days)}
          </strong>
          <span>극단 수익일 의존성은 아직 남음</span>
        </article>
      </section>

      <section className="exit-overview">
        <div className="analysis-section-header">
          <div>
            <h3>진입·청산 개선 분리 비교</h3>
            <p>
              진입만, 청산만, 두 규칙 결합 결과를 같은 기간에 비교
            </p>
          </div>
        </div>
        <div className="analysis-table-wrap">
          <table className="analysis-table">
            <thead>
              <tr>
                <th>후보</th>
                <th>전체</th>
                <th>개발</th>
                <th>후반</th>
                <th>최대 낙폭</th>
                <th>수익/손실일 · 승률</th>
              </tr>
            </thead>
            <tbody>
              {strategyThreeImproved.researchCandidates.map((candidate) => (
                <tr
                  key={candidate.strategy}
                  className={
                    candidate.strategy ===
                    strategyThreeImproved.strategyVersion
                      ? 'selected-strategy-row'
                      : ''
                  }
                >
                  <td>{candidate.strategy}</td>
                  <td>{money(candidate.all.totalPnl, true)}</td>
                  <td>{money(candidate.development.totalPnl, true)}</td>
                  <td>{money(candidate.validation.totalPnl, true)}</td>
                  <td>{money(candidate.all.maxDrawdown)}</td>
                  <td>
                    {candidate.all.profitableDays}/
                    {candidate.all.losingDays} ·{' '}
                    {winRate(
                      candidate.all.profitableDays,
                      candidate.all.tradeDays,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="analysis-equity">
        <div className="analysis-section-header">
          <div>
            <h3>S3-v0.3 계좌곡선</h3>
            <p>
              전체 {money(strategyThreeImproved.summary.totalPnl, true)} ·
              최대 낙폭{' '}
              {money(strategyThreeImproved.summary.maxDrawdown)}
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={strategyThreeImproved.daily}
          onLossDayClick={lossDayHandlers.strategyThreeImproved}
        />
      </section>

      <div className="analysis-divider">
        <span>{strategyFour.strategyVersion}</span>
        코스피200 선물 주봉 LSMA·옵션 방향 정렬
      </div>

      <section className="finding-strip s3-finding-strip">
        <article>
          <small>새 자료 LSMA 보정 적중</small>
          <strong>
            {percent((lsmaStudy?.shiftedTouchAccuracy ?? 0) * 100)}
          </strong>
          <span>기존 논문 자료 83.01%와 거의 동일</span>
        </article>
        <article>
          <small>고변동성 구간 LSMA 접촉</small>
          <strong>
            {percent((lsmaStudy?.highVolTouchAccuracy ?? 0) * 100)}
          </strong>
          <span>다음 주 범위가 LSMA 가격에 닿은 비율</span>
        </article>
        <article>
          <small>실제 종가 방향 정확도</small>
          <strong>
            {percent(
              (lsmaStudy?.highVolEndpointDirectionAccuracy ?? 0) * 100,
            )}
          </strong>
          <span>0.83은 방향 예측 정확도가 아님</span>
        </article>
      </section>

      <section className="strategy-comparison">
        <article className="strategy-result loss-card">
          <span>
            {strategyFour.paperHypothesisTest.strategyVersion} · 논문식 방향
          </span>
          <h3>LSMA를 향하는 평균회귀</h3>
          <strong>
            {money(strategyFour.paperHypothesisTest.all.totalPnl, true)}
          </strong>
          <dl>
            <div>
              <dt>개발</dt>
              <dd>
                {money(
                  strategyFour.paperHypothesisTest.development.totalPnl,
                  true,
                )}
              </dd>
            </div>
            <div>
              <dt>후반</dt>
              <dd>
                {money(
                  strategyFour.paperHypothesisTest.validation.totalPnl,
                  true,
                )}
              </dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>S4-v0.2 적용</strong>
          <span>당일 선물 시가 외 고가·저가·종가 사용 금지</span>
          <span>직전 완료 주까지의 shift(1) LSMA만 사용</span>
          <span>선물 시가&gt;LSMA면 CALL, 반대면 PUT</span>
          <span>같은 날짜 선물 자료가 없으면 거래하지 않음</span>
        </div>
        <article className="strategy-result gain-card">
          <span>{strategyFour.strategyVersion} · 개발 구간 선택</span>
          <h3>LSMA에서 멀어지는 추세 정렬</h3>
          <strong>{money(strategyFour.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>S3-v0.3 대비</dt>
              <dd>
                {money(
                  strategyFour.comparison.to_s3_v03_total_pnl,
                  true,
                )}
              </dd>
            </div>
            <div>
              <dt>후반</dt>
              <dd>{money(strategyFour.validation.totalPnl, true)}</dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="analysis-summary">
        <div className="positive">
          <small>S4-v0.2 누적 순손익</small>
          <strong>{money(strategyFour.summary.totalPnl, true)}</strong>
          <span>종료 {money(strategyFour.summary.endingCash)}</span>
        </div>
        <div>
          <small>수익/손실일 · 승률</small>
          <strong>
            {strategyFour.summary.profitableDays}/
            {strategyFour.summary.losingDays} ·{' '}
            {winRate(
              strategyFour.summary.profitableDays,
              strategyFour.summary.tradeDays,
            )}
          </strong>
          <span>거래 {strategyFour.summary.tradeDays}일</span>
        </div>
        <div>
          <small>개발·후반</small>
          <strong>
            {money(strategyFour.development.totalPnl, true)} /{' '}
            {money(strategyFour.validation.totalPnl, true)}
          </strong>
          <span>후반 결과는 후보 선택에 사용하지 않음</span>
        </div>
        <div>
          <small>최대 낙폭</small>
          <strong>{money(strategyFour.summary.maxDrawdown)}</strong>
          <span>
            최고 3일 제외{' '}
            {money(strategyFour.summary.pnlExcludingBest3Days, true)}
          </span>
        </div>
        <div>
          <small>선물 방향</small>
          <strong>
            CALL {strategyFour.directionCounts.CALL} / PUT{' '}
            {strategyFour.directionCounts.PUT}
          </strong>
          <span>정렬 가능 {strategyFour.scope.futures_aligned_days}일</span>
        </div>
        <div>
          <small>데이터 제외·누락</small>
          <strong>
            OHLC {strategyFour.futuresStudy.dataProfile.excluded_ohlc_rows.length}
            행 / 옵션일 {strategyFour.scope.futures_missing_dates.length}일
          </strong>
          <span>대체·보간하지 않고 보수적으로 제외</span>
        </div>
      </section>

      <section className="exit-overview">
        <div className="analysis-section-header">
          <div>
            <h3>S3-v0.3 + LSMA 방향 후보</h3>
            <p>
              개발 구간 총손익으로 추세 방향 후보를 고정하고 후반을
              별도 확인
            </p>
          </div>
        </div>
        <div className="analysis-table-wrap">
          <table className="analysis-table">
            <thead>
              <tr>
                <th>방향 규칙</th>
                <th>전체</th>
                <th>개발</th>
                <th>후반</th>
                <th>최대 낙폭</th>
                <th>거래일</th>
              </tr>
            </thead>
            <tbody>
              {strategyFour.candidates
                .filter((candidate) => candidate.baseStrategy === 'S3-v0.3')
                .map((candidate) => (
                  <tr
                    key={candidate.strategy}
                    className={
                      candidate.strategy === strategyFour.strategyVersion
                        ? 'selected-strategy-row'
                        : ''
                    }
                  >
                    <td>
                      {S4_DIRECTION_LABELS[candidate.directionMode] ??
                        candidate.directionMode}
                    </td>
                    <td>{money(candidate.all.totalPnl, true)}</td>
                    <td>
                      {money(candidate.development.totalPnl, true)}
                    </td>
                    <td>{money(candidate.validation.totalPnl, true)}</td>
                    <td>{money(candidate.all.maxDrawdown)}</td>
                    <td>{candidate.all.tradeDays}일</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="analysis-equity">
        <div className="analysis-section-header">
          <div>
            <h3>S4-v0.2 계좌곡선</h3>
            <p>
              선물 LSMA 입력 주차는 옵션 거래일보다 항상 이전이며 당일
              시가만 사용
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={strategyFour.daily}
          onLossDayClick={lossDayHandlers.strategyFour}
        />
      </section>

      <div className="analysis-divider">
        <span>{strategyFive.strategyVersion}</span>
        PPT만 사용한 오전 30분 1.5배 확인 후 매수 전략
      </div>

      <section className="finding-strip s3-finding-strip">
        <article>
          <small>PPT 미상승군 0.03 도달</small>
          <strong>94.03%</strong>
          <span>30분 안에 최초가격 1.5배 미도달 687건 기준</span>
        </article>
        <article>
          <small>S5 실제 1.5배 확인</small>
          <strong>
            {strategyFive.summary.signalDays}/
            {strategyFive.summary.days}일
          </strong>
          <span>
            {percent(
              strategyFive.summary.days > 0
                ? (strategyFive.summary.signalDays /
                    strategyFive.summary.days) *
                    100
                : 0,
            )}
          </span>
        </article>
        <article>
          <small>실제 2배·5배·10배 도달</small>
          <strong>
            {strategyFive.summary.reached2xDays}/
            {strategyFive.summary.reached5xDays}/
            {strategyFive.summary.reached10xDays}일
          </strong>
          <span>고가 터치 신호 다음 실제 거래봉에서 청산</span>
        </article>
      </section>

      <section className="strategy-comparison">
        <article className="strategy-result">
          <span>PPT 관측 경로 · 전략 손익 아님</span>
          <h3>오전 최초가격 0.40~1.20</h3>
          <strong>1,320건</strong>
          <dl>
            <div>
              <dt>관측 시간</dt>
              <dd>09:00~09:10</dd>
            </div>
            <div>
              <dt>1.5배 판정</dt>
              <dd>다음 봉부터 30분</dd>
            </div>
          </dl>
        </article>
        <div className="strategy-change">
          <strong>S5-v0.2 실행 규칙</strong>
          <span>09:00~09:10에 0.40~1.20을 관측한 계약 추적</span>
          <span>30분 안에 가장 먼저 1.5배 확인된 한 계약만 선택</span>
          <span>확인 완료 봉 다음 실제 거래봉에 최대 500만원 매수</span>
          <span>미확인 계약은 매수하지 않음</span>
          <span>확인 시 2배 절반·5배 잔량 절반·10배 전량</span>
        </div>
        <article
          className={`strategy-result ${
            strategyFive.summary.totalPnl >= 0
              ? 'gain-card'
              : 'loss-card'
          }`}
        >
          <span>{strategyFive.strategyVersion} · 고정 규칙</span>
          <h3>PPT 오전 모멘텀</h3>
          <strong>{money(strategyFive.summary.totalPnl, true)}</strong>
          <dl>
            <div>
              <dt>승률</dt>
              <dd>
                {winRate(
                  strategyFive.summary.profitableDays,
                  strategyFive.summary.tradeDays,
                )}
              </dd>
            </div>
            <div>
              <dt>최대 낙폭</dt>
              <dd>{money(strategyFive.summary.maxDrawdown)}</dd>
            </div>
          </dl>
        </article>
      </section>

      <section className="analysis-summary">
        <div
          className={
            strategyFive.summary.totalPnl >= 0 ? 'positive' : 'negative'
          }
        >
          <small>S5-v0.2 누적 순손익</small>
          <strong>{money(strategyFive.summary.totalPnl, true)}</strong>
          <span>종료 {money(strategyFive.summary.endingCash)}</span>
        </div>
        <div>
          <small>수익/손실/보합 · 승률</small>
          <strong>
            {strategyFive.summary.profitableDays}/
            {strategyFive.summary.losingDays}/
            {strategyFive.summary.breakEvenDays} ·{' '}
            {winRate(
              strategyFive.summary.profitableDays,
              strategyFive.summary.tradeDays,
            )}
          </strong>
          <span>거래 {strategyFive.summary.tradeDays}일</span>
        </div>
        <div>
          <small>1.5배 확인·미확인</small>
          <strong>
            {strategyFive.summary.signalDays}/
            {strategyFive.summary.days - strategyFive.summary.signalDays}
            일
          </strong>
          <span>확인 후 실제 체결 {strategyFive.summary.tradeDays}일</span>
        </div>
        <div>
          <small>1~4월·5~8월</small>
          <strong>
            {money(strategyFive.development.totalPnl, true)} /{' '}
            {money(strategyFive.validation.totalPnl, true)}
          </strong>
          <span>PPT가 전체 기간을 사용해 독립 검증은 아님</span>
        </div>
        <div>
          <small>최대 낙폭</small>
          <strong>{money(strategyFive.summary.maxDrawdown)}</strong>
          <span>
            최고 3일 제외{' '}
            {money(strategyFive.summary.pnlExcludingBest3Days, true)}
          </span>
        </div>
        <div>
          <small>신호·체결</small>
          <strong>
            {strategyFive.summary.signalDays}/
            {strategyFive.summary.tradeDays}일
          </strong>
          <span>슬리피지·수수료·거래량 10% 반영</span>
        </div>
      </section>

      <section className="finding-strip">
        <article>
          <small>1.5배 확인 거래 손익</small>
          <strong>{money(s5Confirmed?.totalPnl ?? 0, true)}</strong>
          <span>
            {s5Confirmed?.count ?? 0}일 · 수익{' '}
            {s5Confirmed?.profitableCount ?? 0}일
          </span>
        </article>
        <article>
          <small>30분 미확인 신규매수</small>
          <strong>{s5Unconfirmed?.count ?? 0}일</strong>
          <span>
            PPT의 높은 소멸 빈도를 진입 회피 규칙으로 사용
          </span>
        </article>
        <article>
          <small>최고 5일 제외</small>
          <strong>
            {money(strategyFive.summary.pnlExcludingBest5Days, true)}
          </strong>
          <span>극단 상승일 의존성 확인</span>
        </article>
      </section>

      <section className="analysis-equity">
        <div className="analysis-section-header">
          <div>
            <h3>S5-v0.2 계좌곡선</h3>
            <p>
              LSMA·MA·VIX·선물 방향을 사용하지 않은 PPT 단독 규칙입니다.
              파란 손실 막대를 클릭하면 실제 BUY·SELL 체결을 확인합니다.
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={strategyFive.daily}
          onLossDayClick={lossDayHandlers.strategyFive}
        />
      </section>

      <section className="analysis-summary strategy-two-summary">
        <div className="positive">
          <small>S2-v0.2 누적 순손익</small>
          <strong>{money(strategyTwoImproved.summary.totalPnl, true)}</strong>
          <span>종료 {money(strategyTwoImproved.summary.endingCash)}</span>
        </div>
        <div>
          <small>수익/손실일 · 승률</small>
          <strong>
            {strategyTwoImproved.summary.profitableDays} /{' '}
            {strategyTwoImproved.summary.losingDays} ·{' '}
            {winRate(
              strategyTwoImproved.summary.profitableDays,
              strategyTwoImproved.summary.tradeDays,
            )}
          </strong>
          <span>거래 {strategyTwoImproved.summary.tradeDays}일</span>
        </div>
        <div>
          <small>개발 2025-10~2026-04</small>
          <strong>
            {money(strategyTwoImproved.development.totalPnl, true)}
          </strong>
          <span>
            최고 5일 제외{' '}
            {money(strategyTwoImproved.development.pnlExcludingBest5Days)}
          </span>
        </div>
        <div className="positive">
          <small>후반 2026-05~08</small>
          <strong>
            {money(strategyTwoImproved.validation.totalPnl, true)}
          </strong>
          <span>
            최고 3일 제외{' '}
            {money(
              strategyTwoImproved.validation.pnlExcludingBest3Days,
              true,
            )}
          </span>
        </div>
        <div>
          <small>탐색/최대 원금</small>
          <strong>
            {money(strategyTwoImproved.rules.probe_budget)} /{' '}
            {money(strategyTwoImproved.rules.daily_principal_limit)}
          </strong>
          <span>확인된 날만 증액</span>
        </div>
        <div>
          <small>미청산 잔량</small>
          <strong>{strategyTwoImproved.summary.expiryResidualDays}일</strong>
          <span>
            {strategyTwoImproved.summary.expiredContracts}계약 0원 평가
          </span>
        </div>
      </section>

      <section className="analysis-equity strategy-two-equity">
        <div className="analysis-section-header">
          <div>
            <h3>S2-v0.2 계좌곡선</h3>
            <p>
              후반 구간{' '}
              {money(strategyTwoImproved.validation.totalPnl, true)}, 최고
              수익 3일 제외 후에도{' '}
              {money(
                strategyTwoImproved.validation.pnlExcludingBest3Days,
                true,
              )}
              입니다. 다만 독립 신규 만기일 전진검증 전이라 최종 전략은
              아닙니다.
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={strategyTwoImproved.daily}
          onLossDayClick={lossDayHandlers.strategyTwo}
        />
      </section>

      <div className="analysis-divider">
        <span>{data.strategyVersion}</span>
        기존 전략의 손실 구조
      </div>

      <section className="analysis-summary">
        <div className={summary.totalPnl >= 0 ? 'positive' : 'negative'}>
          <small>누적 순손익</small>
          <strong>{money(summary.totalPnl, true)}</strong>
          <span>종료 {money(summary.endingCash)}</span>
        </div>
        <div>
          <small>수익/손실일 · 승률</small>
          <strong>
            {summary.profitableDays} / {summary.losingDays} ·{' '}
            {winRate(summary.profitableDays, summary.tradeDays)}
          </strong>
          <span>거래 {summary.tradeDays}일</span>
        </div>
        <div>
          <small>최대 낙폭</small>
          <strong>{money(summary.maxDrawdown)}</strong>
          <span>최악 하루 {money(summary.minimumDayPnl)}</span>
        </div>
        <div>
          <small>최고 5일 제외</small>
          <strong>{money(summary.pnlExcludingBest5Days)}</strong>
          <span>극단 수익일 의존 확인</span>
        </div>
        <div>
          <small>고변동성 거래</small>
          <strong>
            {summary.highVolatilityDays}/{summary.expiryDays}일
          </strong>
          <span>VIX 직전 종가 30 이상</span>
        </div>
        <div>
          <small>캠페인</small>
          <strong>{summary.totalCampaigns}회</strong>
          <span>수수료 {money(summary.totalFees)}</span>
        </div>
      </section>

      <section className="finding-strip">
        {findings.map((finding) => (
          <article key={finding.title}>
            <small>{finding.title}</small>
            <strong>{finding.value}</strong>
            <span>{finding.detail}</span>
          </article>
        ))}
      </section>

      <section className="analysis-equity">
        <div className="analysis-section-header">
          <div>
            <h3>전략 1 계좌곡선과 만기일 손익</h3>
            <p>
              손실 {summary.losingDays}일 · 무거래 {summary.noTradeDays}일 ·
              미청산 잔량 {summary.expiredContracts}계약
            </p>
          </div>
        </div>
        <BacktestEquityChart
          daily={data.daily}
          onLossDayClick={lossDayHandlers.strategyOne}
        />
      </section>

      <section className="loss-grid">
        <LossBreakdown
          title="손실 청산 사유"
          subtitle="손실 캠페인의 청산 사유별 합계"
          rows={lossAnalysis.byExitReason}
        />
        <LossBreakdown
          title="분할진입 단계"
          subtitle="최종 진입 단계별 손실 규모"
          rows={lossAnalysis.byTrancheCount}
        />
        <LossBreakdown
          title="진입 시각"
          subtitle="첫 체결 시각별 손실 규모"
          rows={lossAnalysis.byEntryTime}
        />
        <LossBreakdown
          title="변동성 구간"
          subtitle="직전 변동성지수 종가 구간"
          rows={lossAnalysis.byVix}
        />
        <LossBreakdown
          title="콜·풋 방향"
          subtitle="손실 캠페인의 방향별 합계"
          rows={lossAnalysis.byCallPut}
        />
        <LossBreakdown
          title="월별 손실"
          subtitle="손실 캠페인만 합산한 월별 분포"
          rows={lossAnalysis.byMonth}
        />
      </section>

      <section className="exit-overview">
        <div className="analysis-section-header">
          <div>
            <h3>전체 청산 사유</h3>
            <p>수익 캠페인을 포함해 어떤 조건이 자주 포지션을 끝냈는지 확인</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="analysis-table">
            <thead>
              <tr>
                <th>청산 사유</th>
                <th>횟수</th>
                <th>수익/손실</th>
                <th>합계손익</th>
                <th>평균손익</th>
              </tr>
            </thead>
            <tbody>
              {data.exitReasonOverview.map((row) => (
                <tr key={row.reason}>
                  <td>{labelForGroup(row.reason)}</td>
                  <td>{row.count}</td>
                  <td>
                    {row.profitableCount}/{row.losingCount}
                  </td>
                  <td className={row.totalPnl >= 0 ? 'gain' : 'loss'}>
                    {money(row.totalPnl, true)}
                  </td>
                  <td>{money(row.averagePnl, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="worst-campaigns">
        <div className="analysis-section-header">
          <div>
            <h3>최악 손실 캠페인</h3>
            <p>손실이 큰 순서 15건 · MFE는 진입 후 최대 유리폭</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="analysis-table wide">
            <thead>
              <tr>
                <th>날짜</th>
                <th>방향</th>
                <th>진입/청산</th>
                <th>단계</th>
                <th>매수원금</th>
                <th>MFE/MAE</th>
                <th>청산</th>
                <th>손익</th>
              </tr>
            </thead>
            <tbody>
              {data.worstCampaigns.map((row) => (
                <tr key={`${row.date}-${row.campaign}`}>
                  <td>
                    <button
                      type="button"
                      className="loss-date-link"
                      onClick={() =>
                        inspectLossDate(
                          'S1-v0.1',
                          row.date,
                          row.code,
                          row.campaign,
                        )
                      }
                    >
                      {dateLabel(row.date)}
                    </button>
                  </td>
                  <td>{row.callPut}</td>
                  <td>
                    {minuteLabel(row.entryMinute)} /{' '}
                    {minuteLabel(row.exitMinute)}
                  </td>
                  <td>{row.trancheCount}</td>
                  <td>{money(row.buyPrincipal)}</td>
                  <td>
                    {row.mfePct.toFixed(1)}% / {row.maePct.toFixed(1)}%
                  </td>
                  <td>{labelForGroup(row.exitReason)}</td>
                  <td className="loss">{money(row.pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="next-strategies">
        <div className="analysis-section-header">
          <div>
            <h3>다음 비교 전략</h3>
            <p>전략 1의 손실 원인을 한 요소씩 분리해서 확인</p>
          </div>
        </div>
        <div>
          {data.nextStrategies.map((strategy) => (
            <article key={strategy.id}>
              <span>{strategy.id}</span>
              <h4>{strategy.name}</h4>
              <p>{strategy.purpose}</p>
            </article>
          ))}
        </div>
        <small>{data.limitations.join(' ')}</small>
      </section>
    </div>
  )
}
