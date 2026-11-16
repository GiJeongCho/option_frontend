import { useEffect, useMemo, useState } from 'react'
import './dashboard.css'
import { fetchBars, fetchContracts, fetchDates, fetchVolatility } from './api'
import { BacktestPanel } from './components/BacktestPanel'
import {
  OptionChainPicker,
  type ContractView,
} from './components/OptionChainPicker'
import { OptionChart, MA_PERIODS, type MaPeriod } from './components/OptionChart'
import { MultipleChartsPage } from './components/MultipleChartsPage'
import { PairStrategyPage } from './components/PairStrategyPage'
import { StrategyVersionPage } from './components/StrategyVersionPage'
import { VolatilityChart } from './components/VolatilityChart'
import type {
  CallPutFilter,
  OptionBar,
  OptionContract,
  Session,
  VolatilityBar,
} from './types'

function formatDate(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

function formatNumber(value: number, digits = 2) {
  return new Intl.NumberFormat('ko-KR', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value)
}

function maxTimeOrderedMultiple(
  bars: OptionBar[],
  acceptsBase: (low: number) => boolean,
) {
  let runningLow: number | null = null
  let maximum = 0

  for (const bar of bars) {
    if (runningLow !== null) maximum = Math.max(maximum, bar.high / runningLow)
    if (acceptsBase(bar.low)) {
      runningLow = runningLow === null ? bar.low : Math.min(runningLow, bar.low)
    }
  }
  return maximum
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

function App() {
  const [page, setPage] = useState<
    | 'dashboard'
    | 'strategy-analysis'
    | 'multiple-charts'
    | 'multiple-week-charts'
    | 'pair-strategy'
  >(() => {
    if (window.location.hash === '#strategy-analysis') return 'strategy-analysis'
    if (window.location.hash === '#pair-strategy') return 'pair-strategy'
    if (window.location.hash === '#multiple-week-charts')
      return 'multiple-week-charts'
    if (window.location.hash === '#multiple-charts') return 'multiple-charts'
    return 'dashboard'
  })
  const [dates, setDates] = useState<string[]>([])
  const [selectedDate, setSelectedDate] = useState('')
  const [session, setSession] = useState<Session>('day')
  const [contracts, setContracts] = useState<OptionContract[]>([])
  const [selectedCode, setSelectedCode] = useState('')
  const [bars, setBars] = useState<OptionBar[]>([])
  const [volatility, setVolatility] = useState<VolatilityBar[]>([])
  const [callPut, setCallPut] = useState<CallPutFilter>('ALL')
  const [premiumOnly, setPremiumOnly] = useState(true)
  const [contractView, setContractView] = useState<ContractView>('chain')
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(
    () => new Set([5, 20, 60]),
  )
  const [loadingContracts, setLoadingContracts] = useState(false)
  const [loadingBars, setLoadingBars] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#strategy-analysis') {
        setPage('strategy-analysis')
      } else if (window.location.hash === '#pair-strategy') {
        setPage('pair-strategy')
      } else if (window.location.hash === '#multiple-week-charts') {
        setPage('multiple-week-charts')
      } else if (window.location.hash === '#multiple-charts') {
        setPage('multiple-charts')
      } else {
        setPage('dashboard')
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchDates(controller.signal),
      fetchVolatility(controller.signal),
    ])
      .then(([dateResponse, volatilityResponse]) => {
        setDates(dateResponse.dates)
        setSelectedDate(dateResponse.maxDate ?? '')
        setVolatility(volatilityResponse.bars)
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '초기 데이터 조회 실패')
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!selectedDate) return
    const controller = new AbortController()
    // 네트워크 요청이 시작되는 즉시 이전 선택 상태를 비운다.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoadingContracts(true)
    setError('')
    setContracts([])
    setSelectedCode('')
    setBars([])

    fetchContracts(selectedDate, session, controller.signal)
      .then((response) => {
        setContracts(response.contracts)
        const candidates = response.contracts.filter(
          (contract) => contract.touchedPremium1To5,
        )
        const defaultContract = [...(candidates.length ? candidates : response.contracts)]
          .sort((a, b) => b.totalVolume - a.totalVolume)
          .at(0)
        setSelectedCode(defaultContract?.code ?? '')
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '종목 조회 실패')
        }
      })
      .finally(() => setLoadingContracts(false))

    return () => controller.abort()
  }, [selectedDate, session])

  const visibleContracts = useMemo(
    () =>
      contracts.filter((contract) => {
        if (premiumOnly && !contract.touchedPremium1To5) return false
        return callPut === 'ALL' || contract.callPut === callPut
      }),
    [contracts, premiumOnly, callPut],
  )

  useEffect(() => {
    if (visibleContracts.length === 0) {
      // 필터 결과와 선택값을 동기화한다.
      // oxlint-disable-next-line react/set-state-in-effect
      setSelectedCode('')
      setBars([])
      return
    }
    if (!visibleContracts.some((contract) => contract.code === selectedCode)) {
      const fallback =
        contractView === 'low-put'
          ? [...visibleContracts].sort(
              (left, right) =>
                Math.abs(left.firstOpen) - Math.abs(right.firstOpen) ||
                right.totalVolume - left.totalVolume,
            )[0]
          : visibleContracts[0]
      setSelectedCode(fallback.code)
    }
  }, [visibleContracts, selectedCode, contractView])

  useEffect(() => {
    if (!selectedDate || !selectedCode) return
    const controller = new AbortController()
    // 선택 종목 변경 직후 로딩 상태를 표시한다.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoadingBars(true)
    setError('')

    fetchBars(selectedDate, selectedCode, session, controller.signal)
      .then((response) => setBars(response.bars))
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) {
          setError(reason instanceof Error ? reason.message : '분봉 조회 실패')
          setBars([])
        }
      })
      .finally(() => setLoadingBars(false))

    return () => controller.abort()
  }, [selectedDate, selectedCode, session])

  const selectedContract =
    contracts.find((contract) => contract.code === selectedCode) ?? null

  const volatilityWindow = useMemo(() => {
    if (!selectedDate) return []
    const isoDate = formatDate(selectedDate)
    return volatility.filter((bar) => bar.date < isoDate).slice(-160)
  }, [selectedDate, volatility])
  const previousVolatility = volatilityWindow.at(-1) ?? null
  const rangeMultiple = maxTimeOrderedMultiple(
    bars,
    (low) => low >= 1 && low <= 5,
  )
  const allPriceMultiple = maxTimeOrderedMultiple(bars, (low) => low > 0)

  function toggleMa(period: MaPeriod) {
    setEnabledMas((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  function navigate(
    nextPage:
      | 'dashboard'
      | 'strategy-analysis'
      | 'multiple-charts'
      | 'multiple-week-charts'
      | 'pair-strategy',
  ) {
    window.location.hash =
      nextPage === 'dashboard' ? '' : nextPage
    setPage(nextPage)
  }

  function changeContractView(view: ContractView) {
    setContractView(view)
    if (view === 'low-put') {
      setCallPut('PUT')
      setPremiumOnly(false)
      const nearestPut = [...contracts]
        .filter((contract) => contract.callPut === 'PUT')
        .sort(
          (left, right) =>
            Math.abs(left.firstOpen) - Math.abs(right.firstOpen) ||
            right.totalVolume - left.totalVolume,
        )[0]
      if (nearestPut) setSelectedCode(nearestPut.code)
      return
    }
    setCallPut('ALL')
    setPremiumOnly(true)
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <span className="eyebrow">KOSPI 200 WEEKLY OPTION</span>
          <h1>Option Scope</h1>
          <p>로컬 1분봉 · 프리미엄 1.00~5.00 · 시간순 상승 탐색</p>
        </div>
        <div className="header-actions">
          <nav className="page-nav" aria-label="화면 선택">
            <button
              className={page === 'dashboard' ? 'active' : ''}
              onClick={() => navigate('dashboard')}
              type="button"
            >
              차트·백테스트
            </button>
            <button
              className={page === 'strategy-analysis' ? 'active' : ''}
              onClick={() => navigate('strategy-analysis')}
              type="button"
            >
              전략별 분석
            </button>
            <button
              className={page === 'multiple-charts' ? 'active' : ''}
              onClick={() => navigate('multiple-charts')}
              type="button"
            >
              배수별 만기일 차트
            </button>
            <button
              className={page === 'multiple-week-charts' ? 'active' : ''}
              onClick={() => navigate('multiple-week-charts')}
              type="button"
            >
              배수별 주간 차트(갭보정)
            </button>
            <button
              className={page === 'pair-strategy' ? 'active' : ''}
              onClick={() => navigate('pair-strategy')}
              type="button"
            >
              콜·풋 페어 전략
            </button>
          </nav>
          <div className="data-status">
            <span className="status-dot" />
            <div>
              <strong>{dates.length.toLocaleString()}개 거래일</strong>
              <small>로컬 파일 연결</small>
            </div>
          </div>
        </div>
      </header>

      {page === 'dashboard' ? (
        <>
          {error && <div className="error-banner">{error}</div>}

          <section className="control-panel">
        <label>
          <span>거래일</span>
          <select
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
          >
            {[...dates].reverse().map((tradingDate) => (
              <option key={tradingDate} value={tradingDate}>
                {formatDate(tradingDate)}
              </option>
            ))}
          </select>
        </label>

        <div className="control-group">
          <span>세션</span>
          <div className="segmented">
            {[
              ['day', '주간 DRV'],
              ['night', '야간 NDV'],
            ].map(([value, label]) => (
              <button
                className={session === value ? 'active' : ''}
                key={value}
                onClick={() => setSession(value as Session)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <span>방향</span>
          <div className="segmented">
            {(['ALL', 'CALL', 'PUT'] as CallPutFilter[]).map((value) => (
              <button
                className={callPut === value ? 'active' : ''}
                key={value}
                onClick={() => setCallPut(value)}
                type="button"
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        <label className="premium-toggle">
          <input
            checked={premiumOnly}
            onChange={(event) => setPremiumOnly(event.target.checked)}
            type="checkbox"
          />
          <span>
            저가가 1~5를 기록한 종목
            <small>{visibleContracts.length}개 표시</small>
          </span>
        </label>

        <div className="control-group contract-view-control">
          <span>종목 보기</span>
          <div className="segmented">
            <button
              className={contractView === 'chain' ? 'active' : ''}
              onClick={() => changeContractView('chain')}
              type="button"
            >
              HTS 옵션체인
            </button>
            <button
              className={contractView === 'low-put' ? 'active' : ''}
              onClick={() => changeContractView('low-put')}
              type="button"
            >
              첫 시가 0 근처 풋
            </button>
          </div>
        </div>
          </section>

          <OptionChainPicker
            contracts={visibleContracts}
            loading={loadingContracts}
            onSelect={setSelectedCode}
            selectedCode={selectedCode}
            view={contractView}
          />

          <section className="workspace-grid">
        <article className="chart-card primary-card">
          <div className="card-header">
            <div>
              <span className="card-kicker">OPTION 1 MINUTE</span>
              <h2>{selectedContract?.name ?? '옵션 종목을 선택하세요'}</h2>
              {selectedContract && (
                <div className="badges">
                  <span>{selectedContract.productKind === 'MONDAY' ? '월요일 만기' : '목요일 만기'}</span>
                  <span className={selectedContract.callPut.toLowerCase()}>
                    {selectedContract.callPut}
                  </span>
                  <span>{bars.length}개 분봉</span>
                </div>
              )}
            </div>
            <div className="ma-controls">
              <span>이동평균</span>
              {MA_PERIODS.map((period) => (
                <button
                  className={enabledMas.has(period) ? `ma-${period} active` : ''}
                  key={period}
                  onClick={() => toggleMa(period)}
                  type="button"
                >
                  MA {period}
                </button>
              ))}
            </div>
          </div>

          {selectedContract && (
            <div className="metric-strip">
              <div>
                <small>첫 거래 시가 · {selectedContract.firstTime}</small>
                <strong>{formatNumber(selectedContract.firstOpen)}</strong>
              </div>
              <div>
                <small>장중 저가</small>
                <strong>{formatNumber(selectedContract.minLow)}</strong>
              </div>
              <div>
                <small>장중 고가</small>
                <strong>{formatNumber(selectedContract.maxHigh)}</strong>
              </div>
              <div>
                <small>1~5 시작 최대 배수</small>
                <strong>{formatNumber(rangeMultiple)}×</strong>
              </div>
              <div>
                <small>전체 가격 최대 배수</small>
                <strong>{formatNumber(allPriceMultiple)}×</strong>
              </div>
              <div>
                <small>누적 거래량</small>
                <strong>{selectedContract.totalVolume.toLocaleString()}</strong>
              </div>
            </div>
          )}

          <div className="chart-frame">
            {loadingBars ? (
              <div className="chart-placeholder">1분봉을 불러오는 중입니다.</div>
            ) : bars.length ? (
              <OptionChart bars={bars} enabledMas={enabledMas} />
            ) : (
              <div className="chart-placeholder">표시할 분봉이 없습니다.</div>
            )}
          </div>
        </article>

        <aside className="side-column">
          <article className="chart-card volatility-card">
            <div className="card-header compact">
              <div>
                <span className="card-kicker">REGIME FILTER</span>
                <h2>코스피200 변동성지수</h2>
                <p>선택일 이전 160거래일 · 당일 정보 제외</p>
              </div>
              <div className="volatility-value">
                <strong>
                  {previousVolatility
                    ? formatNumber(previousVolatility.close)
                    : '—'}
                </strong>
                <small>{previousVolatility?.date ?? '직전 확정값 없음'}</small>
              </div>
            </div>
            <VolatilityChart bars={volatilityWindow} />
          </article>

          <article className="strategy-note">
            <span className="card-kicker">FIXED-RULE BASELINE</span>
            <h2>웹 백테스트 적용 규칙</h2>
            <ol>
              <li>
                <strong>AND 진입 신호</strong>
                <span>MA5 회복·MA 정배열·5분 고점·거래량 동시 충족</span>
              </li>
              <li>
                <strong>고정 투자금</strong>
                <span>만기일 최초 신호 한 번, 매수원금 최대 500만원</span>
              </li>
              <li>
                <strong>청산 비교</strong>
                <span>시간청산·2배 전량·2배/5배 분할추적 비교</span>
              </li>
            </ol>
            <p>
              아래 패널에서 감사된 로컬 거래장부의 조합별 결과를 비교합니다.
            </p>
          </article>
        </aside>
          </section>

          <BacktestPanel />
        </>
      ) : page === 'multiple-charts' ? (
        <MultipleChartsPage />
      ) : page === 'multiple-week-charts' ? (
        <MultipleChartsPage weekMode />
      ) : page === 'pair-strategy' ? (
        <PairStrategyPage />
      ) : (
        <StrategyVersionPage />
      )}
    </main>
  )
}

export default App
