import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  fetchStrategyComparison,
  fetchStrategyLogic,
  fetchStrategyPerformanceMetrics,
  fetchStrategySeedBacktest,
  fetchStrategyVersionCatalog,
  fetchStrategyVersionDetail,
} from '../api'
import type {
  StrategyComparisonResponse,
  StrategyLogicResponse,
  StrategyPerformanceMetricsResponse,
  StrategySeedBacktestResponse,
  StrategyVersionCatalogResponse,
  StrategyVersionDetailResponse,
} from '../types'
import { BacktestEquityChart } from './BacktestEquityChart'
import { StrategyPeriodReturnChart } from './StrategyPeriodReturnChart'
import { StrategyComparisonChart } from './StrategyComparisonChart'
import {
  StrategyTradeInspector,
  type StrategyTradeSelection,
} from './StrategyTradeInspector'
import { strategyComparisonColor } from './strategyComparisonColors'

const EXIT_LABELS: Record<string, string> = {
  TIME: '시간청산',
  TARGET_2X: '2배 절반청산',
  TARGET_10X: '10배 러너청산',
  RV60_SLOPE10_REJECT_2X_EXIT: '2배 후 RV60 조건 미통과 청산',
  TARGET_2X_ALL: '2배 전량청산',
  TARGET_3X_ALL: '3배 전량청산',
  TARGET_4X_ALL: '4배 전량청산',
  TARGET_10X_ALL: '10배 전량청산',
  EXPECTED_PEAK_3_9076X_ALL: '기대값 3.907583배',
  NO_1_5X_09_30_EXIT: '09:30 1.5배 미확인',
  NO_09_30_LIQUIDITY_ZERO: '09:30 무유동성 0원',
  UNFILLED_ZERO_VALUE: '미체결 잔량 0원',
  SECOND_DEATH_CROSS: '두 번째 데드크로스',
  DAILY_LOSS_STOP: '당일 손실 제한',
  P0_TARGET_2X: 'P0 기준 2배',
  RECOVER_THEN_TRAIL_25PCT: '원금회수 후 추적',
  STOP_HALF: 'P0 절반 손절',
  SETTLE: '만기결제',
  TIME_EXIT: '15:15 시간청산',
  PAIR_ENTRY_BELOW_P0: 'P0 하회 진입',
  PAIR_ENTRY_MA120_CROSS: '120선 돌파 진입',
  OPEN_OR_UNRESOLVED: '청산 기록 없음',
}

const STRATEGY_FAMILY_THEMES: Record<
  string,
  { label: string; summary: string }
> = {
  S1: {
    label: '고변동성 회복형',
    summary:
      '변동성이 높은 날 급락한 옵션의 가격 회복과 추세 신호를 확인해 나눠 매수합니다.',
  },
  S2: {
    label: '확인 후 증액형',
    summary:
      '소액으로 먼저 진입하고 일정 시간 안에 1.5배 상승이 확인될 때만 투자금을 늘립니다.',
  },
  S3: {
    label: '저점·패턴 분할매수형',
    summary:
      '저점 회복, 쌍바닥, 저점 갱신과 이동평균 교차를 이용한 진입 방식을 비교합니다.',
  },
  S4: {
    label: '선물 LSMA 방향 필터형',
    summary:
      '코스피200 선물의 LSMA 위치와 추세로 CALL·PUT 진입 방향을 제한합니다.',
  },
  S5: {
    label: '오전 저가 옵션 배수형',
    summary:
      '오전 저가 옵션의 1.5배 확인 여부와 기대값·2배·10배 청산 방식을 비교합니다.',
  },
  S6: {
    label: '시장·옵션 변동성 필터형',
    summary:
      'VIX 장기 기울기와 옵션 실현변동성으로 PUT을 선별해 2배 원금회수와 10배 꼬리수익을 결합합니다.',
  },
  S7: {
    label: '국면 듀얼 슬리브형',
    summary:
      '전일 변동성 국면에서 안정(사다리)과 복권(10배) 슬리브를 함께 운용하는 조합 전략입니다.',
  },
  S8: {
    label: '하프컷 리버스(Half-Cut Reverse)',
    summary:
      '한쪽이 먼저 반토막(half-cut) 나면 반대편(reverse)을 사다리로 매수하고 진입가 n배(v0.2=2·v0.3=3·v0.4=4)에 전량 익절합니다.',
  },
}

type SelectorSort = 'return' | 'winRate'

function money(value: number, withSign = false) {
  const sign = withSign && value > 0 ? '+' : ''
  return `${sign}${Math.round(value).toLocaleString('ko-KR')}원`
}

function percent(value: number, digits = 2) {
  return `${value.toLocaleString('ko-KR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`
}

function metricValue(
  value: number | null,
  digits = 3,
  suffix = '',
) {
  return value === null
    ? '계산 불가'
    : `${value.toLocaleString('ko-KR', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })}${suffix}`
}

function dateLabel(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function exitLabel(value: string) {
  return EXIT_LABELS[value] ?? value.replaceAll('_', ' ')
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

// `**굵게**` 와 `` `코드` `` 인라인 마크다운을 React 노드로 변환
function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const regex = /\*\*([^*]+)\*\*|`([^`]+)`/g
  let lastIndex = 0
  let key = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    if (match[1] !== undefined) {
      nodes.push(<strong key={key++}>{match[1]}</strong>)
    } else if (match[2] !== undefined) {
      nodes.push(<code key={key++}>{match[2]}</code>)
    }
    lastIndex = regex.lastIndex
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

const isTableRow = (line: string): boolean =>
  line.startsWith('|') && line.endsWith('|') && line.length > 1

const isTableSeparator = (line: string): boolean =>
  isTableRow(line) &&
  line.includes('-') &&
  line.replace(/[|\-:\s]/g, '') === ''

const splitTableCells = (line: string): string[] =>
  line
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())

function StrategyLogicDocument({ content }: { content: string }) {
  const lines = content.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let index = 0
  let key = 0

  while (index < lines.length) {
    const line = lines[index].trim()

    // 표: 헤더 행 + 구분행(---) 이 이어지면 블록으로 묶어 렌더
    if (
      isTableRow(line) &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1].trim())
    ) {
      const header = splitTableCells(line)
      const alignments = splitTableCells(lines[index + 1].trim()).map(
        (cell) => {
          const right = cell.endsWith(':')
          const left = cell.startsWith(':')
          if (right && !left) return 'right'
          if (left && right) return 'center'
          return 'left'
        },
      )
      index += 2
      const rows: string[][] = []
      while (index < lines.length && isTableRow(lines[index].trim())) {
        rows.push(splitTableCells(lines[index].trim()))
        index += 1
      }
      blocks.push(
        <div className="logic-document-table-wrap" key={key++}>
          <table className="logic-document-table">
            <thead>
              <tr>
                {header.map((cell, cellIndex) => (
                  <th
                    key={cellIndex}
                    style={{ textAlign: alignments[cellIndex] ?? 'left' }}
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, rowIndex) => (
                <tr key={rowIndex}>
                  {cells.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      style={{ textAlign: alignments[cellIndex] ?? 'left' }}
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    if (!line) {
      blocks.push(<div className="logic-document-space" key={key++} />)
      index += 1
      continue
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      const headingNodes = renderInline(heading[2])
      blocks.push(
        heading[1].length <= 2 ? (
          <h3 key={key++}>{headingNodes}</h3>
        ) : (
          <h4 key={key++}>{headingNodes}</h4>
        ),
      )
      index += 1
      continue
    }

    if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={key++}>{renderInline(line.slice(2))}</blockquote>,
      )
      index += 1
      continue
    }

    const ordered = line.match(/^(\d+)\.\s+(.+)$/)
    if (ordered) {
      blocks.push(
        <p className="logic-document-list-item" key={key++}>
          <b>{ordered[1]}.</b>
          <span>{renderInline(ordered[2])}</span>
        </p>,
      )
      index += 1
      continue
    }

    if (line.startsWith('- ')) {
      blocks.push(
        <p className="logic-document-list-item" key={key++}>
          <b>•</b>
          <span>{renderInline(line.slice(2))}</span>
        </p>,
      )
      index += 1
      continue
    }

    blocks.push(<p key={key++}>{renderInline(line)}</p>)
    index += 1
  }

  return <div className="strategy-logic-document">{blocks}</div>
}

export function StrategyVersionPage() {
  const [catalog, setCatalog] =
    useState<StrategyVersionCatalogResponse | null>(null)
  const [selectedVersion, setSelectedVersion] = useState('')
  const [selectorSort, setSelectorSort] =
    useState<SelectorSort>('return')
  const [logicVersion, setLogicVersion] = useState('')
  const [logicDetail, setLogicDetail] =
    useState<StrategyLogicResponse | null>(null)
  const [logicLoading, setLogicLoading] = useState(false)
  const [logicError, setLogicError] = useState('')
  const [comparedVersions, setComparedVersions] = useState<string[]>([])
  const [comparison, setComparison] =
    useState<StrategyComparisonResponse | null>(null)
  const [comparisonError, setComparisonError] = useState('')
  const [comparisonSearch, setComparisonSearch] = useState('')
  const [comparisonFamily, setComparisonFamily] = useState('ALL')
  const [comparisonSort, setComparisonSort] = useState<
    'return' | 'pnl' | 'winRate' | 'version'
  >('return')
  const [detail, setDetail] =
    useState<StrategyVersionDetailResponse | null>(null)
  const [selectedYear, setSelectedYear] = useState<string>('ALL')
  const [performance, setPerformance] =
    useState<StrategyPerformanceMetricsResponse | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [seedManwon, setSeedManwon] = useState(2000)
  const [seedBacktest, setSeedBacktest] =
    useState<StrategySeedBacktestResponse | null>(null)
  const [seedBacktestLoading, setSeedBacktestLoading] = useState(false)
  const [seedBacktestError, setSeedBacktestError] = useState('')
  const [tradeSelection, setTradeSelection] =
    useState<StrategyTradeSelection | null>(null)
  const seedControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchStrategyVersionCatalog(controller.signal)
      .then((response) => {
        setCatalog(response)
        setSelectedVersion(response.defaultStrategyVersion)
        setComparedVersions(
          [...response.strategies]
            .sort((left, right) => left.returnRank - right.returnRank)
            .slice(0, 5)
            .map((strategy) => strategy.version),
        )
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setCatalogError(
            reason instanceof Error
              ? reason.message
              : '전략 버전 목록 조회 실패',
          )
        }
      })
    return () => controller.abort()
  }, [])

  // 전략을 바꾸면 기간(연도) 선택을 전체로 초기화
  useEffect(() => {
    setSelectedYear('ALL')
  }, [selectedVersion])

  useEffect(() => {
    if (!selectedVersion) return
    const controller = new AbortController()
    Promise.all([
      fetchStrategyVersionDetail(
        selectedVersion,
        controller.signal,
        selectedYear === 'ALL' ? null : selectedYear,
      ),
      fetchStrategyPerformanceMetrics(selectedVersion, controller.signal),
    ])
      .then(([detailResponse, performanceResponse]) => {
        setDetail(detailResponse)
        setPerformance(performanceResponse)
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setDetailError(
            reason instanceof Error
              ? reason.message
              : '선택 전략 조회 실패',
          )
        }
      })
    return () => controller.abort()
  }, [selectedVersion, selectedYear])

  const comparisonKey = comparedVersions.join(',')
  useEffect(() => {
    if (!comparisonKey) return
    const controller = new AbortController()
    fetchStrategyComparison(
      comparisonKey.split(','),
      controller.signal,
    )
      .then((response) => {
        setComparison(response)
        setComparisonError('')
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setComparisonError(
            reason instanceof Error
              ? reason.message
              : '전략 비교 차트 조회 실패',
          )
        }
      })
    return () => controller.abort()
  }, [comparisonKey])

  useEffect(() => {
    if (!logicVersion) return
    const controller = new AbortController()
    let active = true
    // 새 로직 문서를 조회하는 동안 이전 문서를 감춘다.
    // oxlint-disable-next-line react/set-state-in-effect
    setLogicDetail(null)
    setLogicError('')
    setLogicLoading(true)
    fetchStrategyLogic(logicVersion, controller.signal)
      .then((response) => {
        if (active) setLogicDetail(response)
      })
      .catch((reason: unknown) => {
        if (active && !isAbortError(reason)) {
          setLogicError(
            reason instanceof Error
              ? reason.message
              : '상세 로직 문서 조회 실패',
          )
        }
      })
      .finally(() => {
        if (active) setLogicLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [logicVersion])

  useEffect(() => {
    if (!logicVersion) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLogicVersion('')
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [logicVersion])

  useEffect(
    () => () => {
      seedControllerRef.current?.abort()
    },
    [],
  )

  const groupedStrategies = useMemo(() => {
    const groups = new Map<
      string,
      NonNullable<typeof catalog>['strategies']
    >()
    for (const strategy of catalog?.strategies ?? []) {
      const group = groups.get(strategy.metadata.familyLabel) ?? []
      group.push(strategy)
      groups.set(strategy.metadata.familyLabel, group)
    }
    return [...groups.entries()].map(([family, strategies]) => [
      family,
      [...strategies].sort((left, right) =>
        selectorSort === 'return'
          ? right.summary.totalReturnPct - left.summary.totalReturnPct
          : right.summary.winRatePct - left.summary.winRatePct,
      ),
    ] as const)
  }, [catalog, selectorSort])

  const ranking = useMemo(
    () =>
      [...(catalog?.strategies ?? [])].sort(
        (left, right) => left.returnRank - right.returnRank,
      ),
    [catalog],
  )

  const selectorRanking = useMemo(
    () =>
      [...(catalog?.strategies ?? [])].sort((left, right) =>
        selectorSort === 'return'
          ? right.summary.totalReturnPct - left.summary.totalReturnPct
          : right.summary.winRatePct - left.summary.winRatePct,
      ),
    [catalog, selectorSort],
  )

  const comparisonCandidates = useMemo(() => {
    const normalizedSearch = comparisonSearch.trim().toLocaleLowerCase()
    const candidates = (catalog?.strategies ?? []).filter((strategy) => {
      if (
        comparisonFamily !== 'ALL' &&
        strategy.metadata.family !== comparisonFamily
      ) {
        return false
      }
      if (!normalizedSearch) return true
      return [
        strategy.version,
        strategy.metadata.title,
        strategy.metadata.summary,
      ]
        .join(' ')
        .toLocaleLowerCase()
        .includes(normalizedSearch)
    })
    return [...candidates].sort((left, right) => {
      if (comparisonSort === 'return') {
        return right.summary.totalReturnPct - left.summary.totalReturnPct
      }
      if (comparisonSort === 'pnl') {
        return right.summary.totalPnl - left.summary.totalPnl
      }
      if (comparisonSort === 'winRate') {
        return right.summary.winRatePct - left.summary.winRatePct
      }
      return left.version.localeCompare(right.version, 'ko-KR', {
        numeric: true,
      })
    })
  }, [
    catalog,
    comparisonFamily,
    comparisonSearch,
    comparisonSort,
  ])

  const changeVersion = useCallback(
    (version: string) => {
      if (!version || version === selectedVersion) return
      setSelectedVersion(version)
      setDetail(null)
      setPerformance(null)
      setDetailError('')
      seedControllerRef.current?.abort()
      setSeedBacktest(null)
      setSeedBacktestError('')
      setSeedBacktestLoading(false)
      setTradeSelection(null)
    },
    [selectedVersion],
  )

  const toggleComparedVersion = useCallback(
    (version: string) => {
      if (comparedVersions.includes(version)) {
        const next = comparedVersions.filter((item) => item !== version)
        setComparedVersions(next)
        if (next.length === 0) setComparison(null)
        return
      }
      if (comparedVersions.length >= 50) {
        setComparisonError('비교 전략은 한 번에 최대 50개까지 선택할 수 있습니다.')
        return
      }
      setComparedVersions([...comparedVersions, version])
    },
    [comparedVersions],
  )

  const inspectDate = useCallback(
    (date: string) => {
      if (!selectedVersion) return
      setTradeSelection({
        requestId: Date.now(),
        strategy: selectedVersion,
        date,
      })
    },
    [selectedVersion],
  )

  const runSeedBacktest = useCallback(() => {
    const initialCash = Math.round(seedManwon * 10_000)
    if (!selectedVersion || initialCash < 100_000) {
      setSeedBacktestError('시작 시드는 10만원 이상 입력하세요.')
      return
    }
    seedControllerRef.current?.abort()
    const controller = new AbortController()
    seedControllerRef.current = controller
    setSeedBacktestLoading(true)
    setSeedBacktestError('')
    fetchStrategySeedBacktest(
      selectedVersion,
      initialCash,
      controller.signal,
    )
      .then((response) => {
        if (seedControllerRef.current === controller) {
          setSeedBacktest(response)
          setTradeSelection(null)
        }
      })
      .catch((reason: unknown) => {
        if (
          seedControllerRef.current === controller &&
          !isAbortError(reason)
        ) {
          setSeedBacktestError(
            reason instanceof Error
              ? reason.message
              : '시드 백테스트 실행 실패',
          )
        }
      })
      .finally(() => {
        if (seedControllerRef.current === controller) {
          setSeedBacktestLoading(false)
        }
      })
  }, [seedManwon, selectedVersion])

  if (catalogError) {
    return <div className="analysis-error">{catalogError}</div>
  }
  if (!catalog) {
    return <div className="analysis-loading">전략 버전을 집계하는 중입니다.</div>
  }

  const selectedCatalog = catalog.strategies.find(
    (item) => item.version === selectedVersion,
  )
  const selectedSelectorRank =
    selectorRanking.findIndex(
      (strategy) => strategy.version === selectedVersion,
    ) + 1
  const logicCatalog = catalog.strategies.find(
    (item) => item.version === logicVersion,
  )
  const logicMetadata = logicDetail?.metadata ?? logicCatalog?.metadata
  const logicSummary = logicDetail?.summary ?? logicCatalog?.summary
  const selectedFamilyGroup = groupedStrategies.find(([, strategies]) =>
    strategies.some((strategy) => strategy.version === selectedVersion),
  )
  const selectedFamilyRank =
    (selectedFamilyGroup?.[1].findIndex(
      (strategy) => strategy.version === selectedVersion,
    ) ?? -1) + 1
  const activeSummary = seedBacktest?.summary ?? detail?.summary
  const activeDaily = seedBacktest?.daily ?? detail?.daily ?? []
  const periodLabel =
    seedBacktest || selectedYear === 'ALL'
      ? '전체기간'
      : `${selectedYear}년`
  const activePerformance =
    seedBacktest?.performanceMetrics ?? performance
  const activeMonthlyLosses =
    seedBacktest?.monthlyLosses ?? detail?.monthlyLosses ?? []
  const activeExitReasons =
    seedBacktest?.exitReasons ?? detail?.exitReasons ?? []
  const activeWorstDays =
    seedBacktest?.worstDays ?? detail?.worstDays ?? []
  const maximumMonthlyLoss = Math.max(
    1,
    ...activeMonthlyLosses.map((row) => Math.abs(row.totalLoss)),
  )

  return (
    <div className="strategy-analysis-page strategy-version-page">
      <section className="analysis-hero strategy-version-hero">
        <div>
          <span className="card-kicker">STRATEGY VERSION LAB</span>
          <h2>전략별 성과·손실 분석</h2>
          <p>
            S1~S5의 모든 저장 버전을 하나씩 선택해 동일한 기준으로
            비교합니다.
          </p>
        </div>
        <div className="strategy-version-hero-rank">
          <small>기본 표시 · 누적수익률 1위</small>
          <strong>{catalog.defaultStrategyVersion}</strong>
          <span>
            {percent(ranking[0]?.summary.totalReturnPct ?? 0)}
          </span>
        </div>
      </section>

      <section className="strategy-version-selector">
        <div className="strategy-version-select-row">
          <div className="strategy-selector-control">
            <div className="strategy-selector-toolbar">
              <label htmlFor="strategy-version-select">
                전략·버전 선택
              </label>
              <div aria-label="전략 정렬 기준">
                <button
                  type="button"
                  className={selectorSort === 'return' ? 'active' : ''}
                  onClick={() => setSelectorSort('return')}
                >
                  수익률 순으로 보기
                </button>
                <button
                  type="button"
                  className={selectorSort === 'winRate' ? 'active' : ''}
                  onClick={() => setSelectorSort('winRate')}
                >
                  승률 순으로 보기
                </button>
              </div>
            </div>
            <select
              id="strategy-version-select"
              value={selectedVersion}
              onChange={(event) => changeVersion(event.target.value)}
            >
              {groupedStrategies.map(([family, strategies]) => (
                <optgroup
                  label={`${family} · ${
                    STRATEGY_FAMILY_THEMES[
                      strategies[0]?.metadata.family
                    ]?.label ?? '전략 계열'
                  }`}
                  key={family}
                >
                  {strategies.map((strategy, index) => (
                    <option value={strategy.version} key={strategy.version}>
                      {index + 1}위 · {strategy.version} ·{' '}
                      {strategy.metadata.title} ·{' '}
                      {selectorSort === 'return'
                        ? `수익률 ${percent(
                            strategy.summary.totalReturnPct,
                          )}`
                        : `승률 ${percent(strategy.summary.winRatePct)}`}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          {selectedCatalog && (
            <div className="strategy-selector-current">
              <span>{selectedCatalog.metadata.status}</span>
              <strong>
                {selectedCatalog.metadata.familyLabel} 내{' '}
                {selectorSort === 'return' ? '수익률' : '승률'}{' '}
                {selectedFamilyRank}/{selectedFamilyGroup?.[1].length ?? 0}위
              </strong>
              <small>
                전체 {selectorSort === 'return' ? '수익률' : '승률'}{' '}
                {selectedSelectorRank}/{catalog.count}위
              </small>
            </div>
          )}
        </div>

        <div className="strategy-family-groups">
          {groupedStrategies.map(([family, strategies]) => {
            const familyCode = strategies[0]?.metadata.family ?? ''
            const theme = STRATEGY_FAMILY_THEMES[familyCode]
            const selectedFamily =
              selectedCatalog?.metadata.family === familyCode
            return (
              <section
                className={selectedFamily ? 'active' : ''}
                key={family}
              >
                <div className="strategy-family-heading">
                  <div>
                    <span>{familyCode}</span>
                    <strong>
                      {family} · {theme?.label ?? '전략 계열'}
                    </strong>
                  </div>
                  <p>{theme?.summary ?? '같은 성격의 전략 버전 묶음입니다.'}</p>
                </div>
                <div className="strategy-family-version-list">
                  {strategies.map((strategy, index) => (
                    <article
                      className={
                        strategy.version === selectedVersion
                          ? 'selected'
                          : ''
                      }
                      key={strategy.version}
                    >
                      <button
                        type="button"
                        className="strategy-family-version-main"
                        onClick={() => changeVersion(strategy.version)}
                      >
                        <small>{index + 1}위</small>
                        <span>
                          <strong>{strategy.version}</strong>
                          <em>{strategy.metadata.title}</em>
                        </span>
                        <b
                          className={
                            (selectorSort === 'return'
                              ? strategy.summary.totalReturnPct
                              : strategy.summary.winRatePct) >= 0
                              ? 'positive'
                              : 'negative'
                          }
                        >
                          {selectorSort === 'return'
                            ? percent(strategy.summary.totalReturnPct)
                            : `승률 ${percent(
                                strategy.summary.winRatePct,
                              )}`}
                        </b>
                      </button>
                      <button
                        type="button"
                        className="strategy-logic-open"
                        onClick={() => {
                          changeVersion(strategy.version)
                          setLogicVersion(strategy.version)
                        }}
                      >
                        로직 자세히
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
        <p className="strategy-ranking-warning">
          같은 S 번호는 유사한 가설과 진입 구조를 가진 전략 계열입니다.
          각 계열 안의 순위는 현재 선택한{' '}
          {selectorSort === 'return' ? '누적수익률' : '거래일 승률'} 기준입니다.
          {' · '}
          {catalog.comparisonWarning}
        </p>
      </section>

      {detailError && <div className="analysis-error">{detailError}</div>}
      {!detail && !detailError && (
        <div className="analysis-loading">
          {selectedVersion} 결과를 불러오는 중입니다.
        </div>
      )}

      {detail && (
        <section className="strategy-version-description">
          <div className="strategy-version-description-heading">
            <div>
              <span>
                {detail.metadata.familyLabel} · {detail.strategyVersion}
              </span>
              <h3>{detail.metadata.title}</h3>
              <div className="strategy-selected-family-theme">
                <strong>
                  {detail.metadata.familyLabel} ·{' '}
                  {STRATEGY_FAMILY_THEMES[detail.metadata.family]?.label}
                </strong>
                <span>
                  {STRATEGY_FAMILY_THEMES[detail.metadata.family]?.summary}
                </span>
              </div>
              <strong className="strategy-purpose-label">
                이 전략이 노리는 상황
              </strong>
              <p>{detail.metadata.summary}</p>
            </div>
            <strong>{detail.metadata.status}</strong>
          </div>

          <div className="strategy-description-snapshot">
            <article>
              <small>백테스트 전체 기간</small>
              <strong>
                {dateLabel(detail.summary.period.start)} ~{' '}
                {dateLabel(detail.summary.period.end)}
              </strong>
              <span>총 {detail.summary.expiryDays}개 만기일</span>
            </article>
            <article>
              <small>실제 거래 빈도</small>
              <strong>
                {detail.summary.tradeDays}일 / {detail.summary.expiryDays}일
              </strong>
              <span>
                수익 {detail.summary.profitableDays} · 손실{' '}
                {detail.summary.losingDays} · 보합{' '}
                {detail.summary.breakEvenDays}일
              </span>
            </article>
            <article>
              <small>자본 변화</small>
              <strong>{percent(detail.summary.totalReturnPct)}</strong>
              <span>
                {money(detail.summary.initialCash)} →{' '}
                {money(detail.summary.endingCash)}
              </span>
            </article>
            <article>
              <small>큰 수익일 제외 점검</small>
              <strong>
                {money(detail.summary.pnlExcludingBest3Days, true)}
              </strong>
              <span>최고 수익 3일 제외 누적손익</span>
            </article>
          </div>

          <div className="strategy-guide-columns">
            <section>
              <h4>1. 언제·무엇을 매수하나</h4>
              <ol>
                {detail.metadata.entry.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </section>
            <section>
              <h4>2. 언제·어떻게 매도하나</h4>
              <ol>
                {detail.metadata.exit.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </section>
            <section>
              <h4>3. 자금관리와 해석 시 주의점</h4>
              <ul>
                {detail.metadata.risk.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          </div>

          <p className="strategy-result-interpretation">
            <strong>결과 해석</strong>
            전체 {detail.summary.expiryDays}개 만기일 중{' '}
            {detail.summary.tradeDays}일에 거래했고, 거래일 기준 승률은{' '}
            {percent(detail.summary.winRatePct)}입니다. 누적수익률은{' '}
            {percent(detail.summary.totalReturnPct)}, 최대 낙폭은{' '}
            {percent(detail.summary.maxDrawdownPct)}입니다.
            {detail.summary.totalPnl > 0 &&
            detail.summary.pnlExcludingBest3Days < 0
              ? ' 다만 최고 수익 3일을 제외하면 손실이므로 소수의 급등일에 의존하는 전략입니다.'
              : ' 최고 수익일 제외 결과도 함께 보고 반복 가능성을 판단해야 합니다.'}
          </p>
        </section>
      )}

      {detail && activeSummary && (
        <StrategyTradeInspector
          selection={tradeSelection}
          strategyVersion={selectedVersion}
          onStrategyChange={changeVersion}
          allowedDates={
            seedBacktest
              ? seedBacktest.daily
                  .filter((row) => row.tradeDay)
                  .map((row) => row.date)
              : undefined
          }
          summaryOverride={
            seedBacktest
              ? {
                  tradeDays: seedBacktest.summary.tradeDays,
                  profitableDays: seedBacktest.summary.profitableDays,
                  losingDays: seedBacktest.summary.losingDays,
                  breakEvenDays: seedBacktest.summary.breakEvenDays,
                  winRatePct: seedBacktest.summary.winRatePct,
                  totalPnl: seedBacktest.summary.totalPnl,
                }
              : undefined
          }
        />
      )}

      <section className="strategy-comparison-panel">
        <div className="analysis-section-header">
          <div>
            <span className="card-kicker">MULTI-STRATEGY EQUITY</span>
            <h3>전략별 전 기간 자본 변화율 비교</h3>
            <p>
              전략마다 자체 시작자금을 0%로 맞춘 뒤, 보유한 모든
              백테스트 기간의 누적 자본 변화율을 한 차트에 겹쳐
              표시합니다. 0% 아래 구간은 시작자금보다 자본이 줄어든
              시점입니다.
            </p>
          </div>
          <strong className="strategy-comparison-count">
            {comparedVersions.length}개 선택
          </strong>
        </div>

        <div className="strategy-comparison-filters">
          <label>
            <span>전략 검색</span>
            <input
              type="search"
              value={comparisonSearch}
              placeholder="버전·전략 이름·설명 검색"
              onChange={(event) => setComparisonSearch(event.target.value)}
            />
          </label>
          <label>
            <span>전략 묶음</span>
            <select
              value={comparisonFamily}
              onChange={(event) => setComparisonFamily(event.target.value)}
            >
              <option value="ALL">전체 전략</option>
              {[...new Set(
                catalog.strategies.map((strategy) => strategy.metadata.family),
              )].map((family) => (
                <option value={family} key={family}>
                  {family.replace('S', '전략 ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>정렬 기준</span>
            <select
              value={comparisonSort}
              onChange={(event) =>
                setComparisonSort(
                  event.target.value as typeof comparisonSort,
                )
              }
            >
              <option value="return">누적수익률 높은 순</option>
              <option value="pnl">누적 순손익 높은 순</option>
              <option value="winRate">승률 높은 순</option>
              <option value="version">전략 버전 순</option>
            </select>
          </label>
        </div>

        <div className="strategy-comparison-sortbar">
          <strong>비교 후보 정렬</strong>
          <div>
            {[
              ['return', '수익률 높은 순'],
              ['winRate', '승률 높은 순'],
              ['pnl', '순손익 높은 순'],
              ['version', '전략 버전 순'],
            ].map(([value, label]) => (
              <button
                type="button"
                className={comparisonSort === value ? 'active' : ''}
                key={value}
                onClick={() =>
                  setComparisonSort(value as typeof comparisonSort)
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="strategy-comparison-actions">
          <button
            type="button"
            onClick={() => {
              if (
                selectedVersion &&
                !comparedVersions.includes(selectedVersion)
              ) {
                setComparedVersions([
                  ...comparedVersions.slice(0, 49),
                  selectedVersion,
                ])
              }
            }}
          >
            현재 전략 추가
          </button>
          <button
            type="button"
            onClick={() =>
              setComparedVersions(
                ranking.slice(0, 5).map((strategy) => strategy.version),
              )
            }
          >
            수익률 상위 5개
          </button>
          <button
            type="button"
            onClick={() =>
              setComparedVersions(
                comparisonCandidates
                  .slice(0, 50)
                  .map((strategy) => strategy.version),
              )
            }
          >
            현재 목록 전체 선택
          </button>
          <button
            type="button"
            onClick={() => {
              setComparedVersions([])
              setComparison(null)
            }}
          >
            선택 해제
          </button>
        </div>

        <div className="strategy-comparison-picker">
          {comparisonCandidates.map((strategy) => {
            const checked = comparedVersions.includes(strategy.version)
            return (
              <label className={checked ? 'selected' : ''} key={strategy.version}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleComparedVersion(strategy.version)}
                />
                <i
                  style={{
                    backgroundColor: strategyComparisonColor(strategy.version),
                  }}
                />
                <span>
                  <strong>{strategy.version}</strong>
                  <small>{strategy.metadata.title}</small>
                </span>
                <b
                  className={
                    strategy.summary.totalReturnPct >= 0
                      ? 'positive'
                      : 'negative'
                  }
                >
                  {percent(strategy.summary.totalReturnPct)}
                </b>
              </label>
            )
          })}
          {comparisonCandidates.length === 0 && (
            <p>검색 조건에 맞는 전략이 없습니다.</p>
          )}
        </div>

        {comparisonError && (
          <p className="strategy-comparison-error">{comparisonError}</p>
        )}
        {comparedVersions.length === 0 ? (
          <div className="strategy-comparison-empty">
            비교할 전략을 체크하면 전 기간 자본 변화율이 표시됩니다.
          </div>
        ) : comparison ? (
          <>
            <div className="strategy-comparison-chart-heading">
              <p>
                비교 기간 {dateLabel(comparison.period.start)} ~{' '}
                {dateLabel(comparison.period.end)}
              </p>
              <span>{comparison.valueBasis}</span>
            </div>
            <StrategyComparisonChart comparison={comparison} />
            <div className="strategy-comparison-legend">
              {[...comparison.series]
                .sort(
                  (left, right) =>
                    right.totalReturnPct - left.totalReturnPct,
                )
                .map((series) => (
                  <button
                    type="button"
                    key={series.version}
                    onClick={() => changeVersion(series.version)}
                  >
                    <i
                      style={{
                        backgroundColor: strategyComparisonColor(
                          series.version,
                        ),
                      }}
                    />
                    <span>
                      <strong>{series.version}</strong>
                      <small>
                        {dateLabel(series.period.start)}~
                        {dateLabel(series.period.end)}
                      </small>
                    </span>
                    <b
                      className={
                        series.totalReturnPct >= 0 ? 'positive' : 'negative'
                      }
                    >
                      {percent(series.totalReturnPct)}
                    </b>
                  </button>
                ))}
            </div>
          </>
        ) : (
          <div className="strategy-comparison-empty">
            비교 차트를 불러오는 중입니다.
          </div>
        )}
      </section>

      <section className="strategy-seed-backtest">
        <div className="analysis-section-header">
          <div>
            <span className="card-kicker">FIXED SEED BACKTEST</span>
            <h3>시작 시드 변경 백테스트</h3>
            <p>
              진입·청산·계약 수량은 고정하고 시작자금만 바꿉니다. 현금이
              부족한 날은 레버리지 없이 신규진입을 건너뜁니다.
            </p>
          </div>
          {seedBacktest && (
            <button
              type="button"
              className="seed-backtest-reset"
              onClick={() => {
                setSeedBacktest(null)
                setSeedBacktestError('')
              }}
            >
              원본 결과로 보기
            </button>
          )}
        </div>
        <div className="seed-backtest-controls">
          <div className="seed-preset-buttons">
            {[2000, 4000, 8000].map((value) => (
              <button
                type="button"
                key={value}
                className={seedManwon === value ? 'active' : ''}
                onClick={() => setSeedManwon(value)}
              >
                {value.toLocaleString('ko-KR')}만원
              </button>
            ))}
          </div>
          <label>
            <span>시작 시드</span>
            <div>
              <input
                type="number"
                min={10}
                max={1_000_000}
                step={100}
                value={seedManwon}
                onChange={(event) =>
                  setSeedManwon(Number(event.target.value))
                }
              />
              <strong>만원</strong>
            </div>
          </label>
          <button
            type="button"
            className="seed-backtest-run"
            disabled={seedBacktestLoading || !selectedVersion}
            onClick={runSeedBacktest}
          >
            {seedBacktestLoading
              ? '계산 중...'
              : `${seedManwon.toLocaleString('ko-KR')}만원으로 실행`}
          </button>
        </div>
        {seedBacktestError && (
          <p className="seed-backtest-error">{seedBacktestError}</p>
        )}
        {seedBacktest && (
          <div className="seed-backtest-result">
            <div>
              <small>적용 시작 시드</small>
              <strong>{money(seedBacktest.initialCash)}</strong>
            </div>
            <div>
              <small>종료자산</small>
              <strong>{money(seedBacktest.summary.endingCash)}</strong>
            </div>
            <div>
              <small>누적수익률</small>
              <strong>
                {percent(seedBacktest.summary.totalReturnPct)}
              </strong>
            </div>
            <div>
              <small>현금부족 미진입</small>
              <strong>{seedBacktest.execution.skippedTradeDays}일</strong>
            </div>
          </div>
        )}
      </section>

      {detail && activeSummary && (
        <>
          {detail.availableYears && detail.availableYears.length > 0 && (
            <section className="strategy-version-period-filter">
              <label htmlFor="strategy-version-year">기간(연도)</label>
              <select
                id="strategy-version-year"
                value={selectedYear}
                disabled={Boolean(seedBacktest)}
                onChange={(event) => setSelectedYear(event.target.value)}
              >
                <option value="ALL">전체기간</option>
                {detail.availableYears.map((yearOption) => (
                  <option key={yearOption} value={yearOption}>
                    {yearOption}년
                  </option>
                ))}
              </select>
              <span>
                {seedBacktest
                  ? '사용자 시드 재실행은 전체기간 기준입니다.'
                  : selectedYear === 'ALL'
                    ? '전체기간 기준으로 모든 지표·차트를 계산합니다.'
                    : `${selectedYear}년만 시드 대비로 재기준화하여 계산합니다.`}
              </span>
            </section>
          )}
          <section className="strategy-version-summary">
            <article
              className={
                activeSummary.totalPnl >= 0 ? 'positive' : 'negative'
              }
            >
              <small>누적 순손익</small>
              <strong>{money(activeSummary.totalPnl, true)}</strong>
              <span>종료 {money(activeSummary.endingCash)}</span>
            </article>
            <article
              className={
                activeSummary.totalReturnPct >= 0
                  ? 'positive'
                  : 'negative'
              }
            >
              <small>누적 수익률</small>
              <strong>{percent(activeSummary.totalReturnPct)}</strong>
              <span>
                시작 {money(activeSummary.initialCash)}
                {seedBacktest
                  ? ' · 사용자 시드'
                  : ` · 전체 ${detail.ranking.returnRank}위`}
              </span>
            </article>
            <article>
              <small>거래일 승률</small>
              <strong>{percent(activeSummary.winRatePct)}</strong>
              <span>
                수익 {activeSummary.profitableDays} · 손실{' '}
                {activeSummary.losingDays} · 보합{' '}
                {activeSummary.breakEvenDays}일
              </span>
            </article>
            <article className="negative">
              <small>최대 낙폭</small>
              <strong>{money(activeSummary.maxDrawdown)}</strong>
              <span>{percent(activeSummary.maxDrawdownPct)}</span>
            </article>
            <article>
              <small>Profit Factor</small>
              <strong>
                {activeSummary.profitFactor?.toFixed(3) ?? '계산 불가'}
              </strong>
              <span>
                {dateLabel(activeSummary.period.start)}~
                {dateLabel(activeSummary.period.end)}
              </span>
            </article>
            <article>
              <small>총 매수원금·수수료</small>
              <strong>{money(activeSummary.totalBuyPrincipal)}</strong>
              <span>수수료 {money(activeSummary.totalFees)}</span>
            </article>
          </section>

          <section className="analysis-equity strategy-selected-equity">
            <div className="analysis-section-header">
              <div>
                <h3>
                  {detail.strategyVersion} {periodLabel} 누적수익률·계좌곡선
                </h3>
                <p>
                  {seedBacktest
                    ? `${(seedBacktest.initialCash / 10_000).toLocaleString('ko-KR')}만원 시드 재실행 결과입니다. `
                    : '원본 시드 결과입니다. '}
                  {periodLabel}을 누적으로 측정합니다. 초록 영역은 계좌 잔고,
                  하단 막대는 만기일별 손익입니다. 파란 손실 막대를 누르면 해당
                  날짜 체결 차트로 이동합니다.
                </p>
              </div>
              {seedBacktest ? (
                <span className="highest-return-badge">
                  {(seedBacktest.initialCash / 10_000).toLocaleString(
                    'ko-KR',
                  )}
                  만원 시드
                </span>
              ) : detail.ranking.isHighestReturn ? (
                <span className="highest-return-badge">
                  누적수익률 1위
                </span>
              ) : null}
            </div>
            <BacktestEquityChart
              daily={activeDaily}
              onLossDayClick={inspectDate}
            />
          </section>

          <section className="analysis-equity strategy-selected-period">
            <div className="analysis-section-header">
              <div>
                <h3>{detail.strategyVersion} 단일기간(연도별) 수익률</h3>
                <p>
                  각 연도를 독립적으로 측정해 시드(
                  {(activeSummary.initialCash / 10_000).toLocaleString('ko-KR')}
                  만원) 대비 수익률(%)을 표시합니다. 전체기간 누적으로는
                  가려지는 국면(연도)별 편차·손실 구간을 확인합니다.
                </p>
              </div>
            </div>
            <StrategyPeriodReturnChart
              daily={activeDaily}
              initialCash={activeSummary.initialCash}
            />
          </section>

          <section className="strategy-tail-analysis">
            <div className="analysis-section-header">
              <div>
                <h3>최고 수익일 의존도</h3>
                <p>
                  누적수익만 보지 않고 큰 수익일을 제외해 전략의 반복성을
                  확인합니다.
                </p>
              </div>
            </div>
            <div className="strategy-tail-cards">
              <article>
                <small>최고 3일 제외</small>
                <strong
                  className={
                    activeSummary.pnlExcludingBest3Days >= 0
                      ? 'pnl-positive'
                      : 'pnl-negative'
                  }
                >
                  {money(activeSummary.pnlExcludingBest3Days, true)}
                </strong>
              </article>
              <article>
                <small>최고 5일 제외</small>
                <strong
                  className={
                    activeSummary.pnlExcludingBest5Days >= 0
                      ? 'pnl-positive'
                      : 'pnl-negative'
                  }
                >
                  {money(activeSummary.pnlExcludingBest5Days, true)}
                </strong>
              </article>
              <article>
                <small>최고 일손익</small>
                <strong className="pnl-positive">
                  {money(activeSummary.maximumDayPnl, true)}
                </strong>
              </article>
              <article>
                <small>최악 일손익</small>
                <strong className="pnl-negative">
                  {money(activeSummary.minimumDayPnl)}
                </strong>
              </article>
            </div>
            {activeSummary.totalPnl > 0 &&
              activeSummary.pnlExcludingBest3Days < 0 && (
                <p className="strategy-tail-warning">
                  최고 3일을 제외하면 누적손실입니다. 현재 수익은 소수의
                  극단 상승일에 의존합니다.
                </p>
              )}
          </section>

          {activePerformance && (
            <section className="strategy-paper-metrics">
              <div className="strategy-paper-metrics-heading">
                <div>
                  <span>논문 31쪽 이후 성과분석 기준</span>
                  <h3>{detail.strategyVersion} 위험조정 성과</h3>
                  <p>
                    선택 버전이 바뀌면 아래 10개 지표도 같은 계좌곡선으로
                    다시 계산됩니다.
                  </p>
                </div>
                <strong>
                  거래일 {activePerformance.coverage.observations}일
                </strong>
              </div>
              <div className="strategy-paper-metrics-grid">
                {[
                  {
                    label: '연평균 수익률',
                    value: metricValue(
                      activePerformance.metrics.annualizedReturnPct,
                      2,
                      '%',
                    ),
                    formula: '실제 보유기간 기준 CAGR',
                  },
                  {
                    label: '일별 수익률 편차',
                    value: metricValue(
                      activePerformance.metrics.dailyReturnDeviationPct,
                      3,
                      '%',
                    ),
                    formula: '모집단 표준편차',
                  },
                  {
                    label: '연환산 변동성',
                    value: metricValue(
                      activePerformance.metrics.annualizedVolatilityPct,
                      2,
                      '%',
                    ),
                    formula: '일별 편차 × √252',
                  },
                  {
                    label: '샤프 비율',
                    value: metricValue(
                      activePerformance.metrics.sharpeRatio,
                    ),
                    formula: '(연수익률 − Rf) ÷ 연변동성',
                  },
                  {
                    label: 'LPM1',
                    value: metricValue(activePerformance.metrics.lpm1, 6),
                    formula: '평균 max(0, τ − r)',
                  },
                  {
                    label: 'LPM2',
                    value: metricValue(activePerformance.metrics.lpm2, 8),
                    formula: '평균 max(0, τ − r)²',
                  },
                  {
                    label: '오메가 비율',
                    value: metricValue(
                      activePerformance.metrics.omegaRatio,
                    ),
                    formula: '목표 초과합 ÷ 목표 미달합',
                  },
                  {
                    label: '소르티노 비율',
                    value: metricValue(
                      activePerformance.metrics.sortinoRatio,
                    ),
                    formula: '초과수익 ÷ 하방편차',
                  },
                  {
                    label: '베타',
                    value: metricValue(activePerformance.metrics.beta),
                    formula: '코스피200 선물 대용치',
                  },
                  {
                    label: '최대 낙폭',
                    value: metricValue(
                      activePerformance.metrics.maximumDrawdownPct,
                      2,
                      '%',
                    ),
                    formula: '(저점 − 고점) ÷ 고점',
                  },
                ].map((metric) => (
                  <article key={metric.label}>
                    <span>{metric.label}</span>
                    <strong>{metric.value}</strong>
                    <small>{metric.formula}</small>
                  </article>
                ))}
              </div>
              <div className="strategy-paper-metrics-notes">
                <p>
                  <strong>계산 기준</strong>
                  {' · '}
                  무위험 연{' '}
                  {activePerformance.assumptions.riskFreeAnnualPct}%
                  {' · '}
                  목표 연{' '}
                  {activePerformance.assumptions.targetAnnualPct}%
                  {' · '}
                  {activePerformance.assumptions.returnCalendar}
                </p>
                {activePerformance.warnings.map((warning) => (
                  <p className="warning" key={warning}>
                    {warning}
                  </p>
                ))}
              </div>
            </section>
          )}

          <section className="strategy-loss-dashboard">
            <article className="strategy-monthly-losses">
              <div className="analysis-section-header">
                <div>
                  <h3>월별 손실 집중도</h3>
                  <p>손실 거래일만 월별로 합산했습니다.</p>
                </div>
              </div>
              <div className="strategy-monthly-loss-bars">
                {activeMonthlyLosses.map((row) => (
                  <div key={row.month}>
                    <span>
                      {row.month} · {row.lossDays}일
                    </span>
                    <i>
                      <b
                        style={{
                          width: `${Math.max(
                            3,
                            (Math.abs(row.totalLoss) /
                              maximumMonthlyLoss) *
                              100,
                          )}%`,
                        }}
                      />
                    </i>
                    <strong>{money(row.totalLoss)}</strong>
                  </div>
                ))}
                {activeMonthlyLosses.length === 0 && (
                  <p>손실 거래일이 없습니다.</p>
                )}
              </div>
            </article>

            <article className="strategy-exit-analysis">
              <div className="analysis-section-header">
                <div>
                  <h3>최종 청산 사유별 손익</h3>
                  <p>캠페인의 마지막 청산 사유 기준입니다.</p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="analysis-table">
                  <thead>
                    <tr>
                      <th>청산 사유</th>
                      <th>건수</th>
                      <th>수익/손실</th>
                      <th>누적손익</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeExitReasons.map((row) => (
                      <tr key={row.reason}>
                        <td>{exitLabel(row.reason)}</td>
                        <td>{row.count}</td>
                        <td>
                          {row.profitableCount}/{row.losingCount}
                        </td>
                        <td
                          className={
                            row.totalPnl >= 0
                              ? 'pnl-positive'
                              : 'pnl-negative'
                          }
                        >
                          {money(row.totalPnl, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </section>

          <section className="strategy-version-worst-days">
            <div className="analysis-section-header">
              <div>
                <h3>{detail.strategyVersion} 최악 손실일</h3>
                <p>
                  날짜를 클릭하면 아래 실제 BUY·SELL 차트로 이동합니다.
                </p>
              </div>
            </div>
            <div className="table-scroll">
              <table className="analysis-table wide">
                <thead>
                  <tr>
                    <th>날짜</th>
                    <th>시작자산</th>
                    <th>종료자산</th>
                    <th>일손익</th>
                  </tr>
                </thead>
                <tbody>
                  {activeWorstDays.map((row) => (
                    <tr key={row.date}>
                      <td>
                        <button
                          type="button"
                          className="loss-date-link"
                          onClick={() => inspectDate(row.date)}
                        >
                          {dateLabel(row.date)}
                        </button>
                      </td>
                      <td>{money(row.startCash)}</td>
                      <td>{money(row.endCash)}</td>
                      <td className="pnl-negative">{money(row.pnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

        </>
      )}

      {logicVersion && logicMetadata && logicSummary && (
        <div
          className="strategy-logic-overlay"
          role="presentation"
          onMouseDown={() => setLogicVersion('')}
        >
          <section
            aria-label={`${logicVersion} 상세 로직`}
            aria-modal="true"
            className="strategy-logic-dialog"
            role="dialog"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <span>
                  {logicMetadata.familyLabel} · {logicVersion}
                </span>
                <h2>{logicMetadata.title}</h2>
                <p>{logicMetadata.summary}</p>
              </div>
              <button
                type="button"
                aria-label="상세 로직 닫기"
                onClick={() => setLogicVersion('')}
              >
                닫기
              </button>
            </header>

            <div className="strategy-logic-family">
              <strong>
                {STRATEGY_FAMILY_THEMES[logicMetadata.family]?.label}
              </strong>
              <span>
                {STRATEGY_FAMILY_THEMES[logicMetadata.family]?.summary}
              </span>
            </div>

            <div className="strategy-logic-stats">
              <article>
                <small>검증 기간</small>
                <strong>
                  {dateLabel(logicSummary.period.start)} ~{' '}
                  {dateLabel(logicSummary.period.end)}
                </strong>
              </article>
              <article>
                <small>누적수익률</small>
                <strong>{percent(logicSummary.totalReturnPct)}</strong>
              </article>
              <article>
                <small>거래일 승률</small>
                <strong>{percent(logicSummary.winRatePct)}</strong>
              </article>
              <article>
                <small>최대 낙폭</small>
                <strong>{percent(logicSummary.maxDrawdownPct)}</strong>
              </article>
            </div>

            <div className="strategy-logic-rules">
              <section>
                <h3>진입 로직</h3>
                <ol>
                  {logicMetadata.entry.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              </section>
              <section>
                <h3>청산 로직</h3>
                <ol>
                  {logicMetadata.exit.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              </section>
              <section>
                <h3>자금·위험관리</h3>
                <ul>
                  {logicMetadata.risk.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="strategy-logic-source">
              <div>
                <span>상세 연구 문서</span>
                <h3>
                  {logicDetail?.document.name ??
                    `${logicVersion} 구조화 로직`}
                </h3>
                <p>
                  {logicDetail?.document.note ??
                    '전용 문서가 없어 현재 백테스트 메타데이터를 기준으로 표시합니다.'}
                </p>
              </div>
              {logicLoading && (
                <div className="strategy-logic-loading">
                  상세 로직 문서를 불러오는 중입니다.
                </div>
              )}
              {logicError && (
                <p className="strategy-logic-error">
                  문서 API를 불러오지 못했지만 위 구조화 로직은 확인할 수
                  있습니다. ({logicError})
                </p>
              )}
              {logicDetail?.document.content && (
                <StrategyLogicDocument
                  content={logicDetail.document.content}
                />
              )}
            </section>
          </section>
        </div>
      )}
    </div>
  )
}
