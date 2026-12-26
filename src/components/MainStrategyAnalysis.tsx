import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchStrategyLogic, fetchStrategySeedBacktest, fetchStrategyVersionCatalog, fetchStrategyVersionDetail } from '../api'
import type { StrategyLogicResponse, StrategySeedBacktestResponse, StrategyVersionCatalogResponse, StrategyVersionDetailResponse } from '../types'
import { BacktestEquityChart } from './BacktestEquityChart'
import { StrategyExportButton } from './StrategyExportButton'
import { StrategyLogicDocument } from './StrategyLogicDocument'
import { StrategyTradeInspector, type StrategyTradeSelection } from './StrategyTradeInspector'

import { STRATEGY_BASES, mainVersionFromHash, variantOf } from '../strategyVersions'
const date = (v: string) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`
const money = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v).toLocaleString('ko-KR')}원`
const pct = (v: number) => `${v > 0 ? '+' : ''}${v.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`

export function MainStrategyAnalysis() {
  const [version, setVersion] = useState(mainVersionFromHash)
  const variant = variantOf(version)
  const multiple = variant?.multiple ?? 2
  const base2 = variant?.base === 'base2'
  const base3 = variant?.base === 'base3'
  const base4 = variant?.base === 'base4'
  const [catalog, setCatalog] = useState<StrategyVersionCatalogResponse | null>(null)
  const [detail, setDetail] = useState<StrategyVersionDetailResponse | null>(null)
  const [logic, setLogic] = useState<StrategyLogicResponse | null>(null)
  const [year, setYear] = useState('ALL')
  const [availableYears, setAvailableYears] = useState<string[]>([])
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [applied, setApplied] = useState({ start: '', end: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('performance')
  const [selection, setSelection] = useState<StrategyTradeSelection | null>(null)
  const [dayFilter, setDayFilter] = useState<'loss' | 'profit' | 'all'>('loss')
  const [seed, setSeed] = useState(2000)
  const [seedResult, setSeedResult] = useState<StrategySeedBacktestResponse | null>(null)
  const [seedLoading, setSeedLoading] = useState(false)
  const [seedError, setSeedError] = useState('')
  const seedRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchStrategyVersionCatalog(controller.signal).then((result) => {
      if (!result.strategies.some((item) => item.version === version)) throw new Error('새 전략 목록을 불러오려면 백엔드를 재시작해 주세요.')
      setCatalog(result)
    }).catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message) })
    fetchStrategyLogic(version, controller.signal).then(setLogic).catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message) })
    return () => { controller.abort(); seedRequest.current?.abort() }
  }, [version])

  useEffect(() => {
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect -- A new request must hide the preceding period's results.
    setLoading(true); setError('')
    fetchStrategyVersionDetail(version, controller.signal, year === 'ALL' ? null : year, applied)
      .then((result) => { setDetail(result); setAvailableYears(result.availableYears ?? []); setSelection(null) })
      .catch((reason: Error) => { if (reason.name !== 'AbortError') { setError(reason.message); setDetail(null) } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [version, year, applied])

  useEffect(() => {
    const changed = () => { seedRequest.current?.abort(); setSeedResult(null); setSeedError(''); setSeedLoading(false); setVersion(mainVersionFromHash()); setYear('ALL'); setStart(''); setEnd(''); setApplied({ start: '', end: '' }) }
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  const summary = detail?.summary
  const availability = detail?.dataAvailability
  const cumulativeDays = useMemo(() => {
    let cumulativePnl = 0
    return detail?.daily.map((row) => {
      cumulativePnl += row.pnl
      return { ...row, cumulativePnl }
    }) ?? []
  }, [detail])
  const days = cumulativeDays.filter((row) => row.tradeDay && (dayFilter === 'all' || (dayFilter === 'loss' ? row.pnl < 0 : row.pnl > 0))).reverse()
  function drillDown(tradingDate: string) {
    setSelection({ requestId: Date.now(), strategy: version, date: tradingDate })
    setTab('trades')
    setTimeout(() => document.getElementById('strategy-trade-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }
  async function replay() {
    seedRequest.current?.abort()
    const controller = new AbortController()
    seedRequest.current = controller
    setSeedLoading(true); setSeedError('')
    try { setSeedResult(await fetchStrategySeedBacktest(version, seed * 10000, controller.signal)) }
    catch (reason) { if (!controller.signal.aborted) setSeedError(reason instanceof Error ? reason.message : '재계산 실패') }
    finally { if (!controller.signal.aborted) setSeedLoading(false) }
  }

  return <div className="research-page">
    <header className="research-page-heading"><div><p className="research-kicker">STRATEGY ANALYSIS</p><h1>전략별 분석</h1><p>매매 규칙부터 일별 손익과 실제 체결까지 한곳에서 확인하세요.</p></div><StrategyExportButton strategies={[version]} year={year} start={applied.start} end={applied.end} /></header>
    <section className="research-strategy-heading"><div><span className="research-code">{version}</span><span className="research-status">현재 선택</span><h2>{variant?.name}</h2><p>{base4 ? <>base2 진입 신호에서 첫 몫 19만원을 사고, 보유 중 첫 매수가보다 7%씩 내려갈 때마다 다음 몫(모두 15몫·500만원)을 더 사며, 하루 한 번 회복 신호에 남은 예산을 그 종목에 넣습니다. 종목 평균가의 {multiple}배·평균가 손절로 청산하고, 전환매수 500만원은 base3와 같은 주문입니다</> : base3 ? <>최초 매수(base2 규칙) 380만원 + 최초분 보유 중 P0 절반가 재돌파 추가매수 120만원을 합친 평균가의 {multiple}배·평균가 손절로 청산하고, 반대편 MA120 돌파 전환매수 500만원은 따로 {multiple}배 익절·당일 저가 손절</> : base2 ? <>반대 짝의 반토막 신호 → P0·갭보정 MA120 확인 → 종목 평균 체결가의 {multiple}배·평균가 손절을 확정봉으로 판단해 다음 봉 시가에 전량 청산</> : <>반대 짝의 반토막 신호 → P0·갭보정 MA120 확인 → 실제 매수가의 {multiple}배에 전량 청산</>}</p></div><div className="research-strategy-facts"><span>일일 예산 <b>{base3 || base4 ? '1,000만원' : '500만원'}</b></span><span>청산 목표 <b>{multiple}배</b></span></div></section>
    <form className="research-toolbar" onSubmit={(event) => { event.preventDefault(); if (start && end && start > end) { setError('시작일이 종료일보다 늦습니다.'); return } setApplied({ start, end }) }}>
      <label>전략<select id="strategy-version-select" value={version} aria-label="전략 선택" disabled={!catalog} onChange={(event) => { window.location.hash = `strategy-analysis?strategy=${event.target.value}` }}>
        {STRATEGY_BASES.map((base) => <optgroup key={base.id} label={base.name}>{base.variants.map((item) => <option key={item.version} value={item.version}>{item.label} · {item.version}</option>)}</optgroup>)}
      </select></label>
      <label>기간(연도)<select id="strategy-version-year" value={year} onChange={(event) => { setYear(event.target.value); setStart(''); setEnd(''); setApplied({ start: '', end: '' }) }}><option value="ALL">전체기간</option>{[...availableYears].reverse().map((v) => <option key={v} value={v}>{v}년</option>)}</select></label>
      <label>시작일<input aria-label="시작일" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label><span className="range-separator">—</span><label>종료일<input aria-label="종료일" type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
      <button className="research-button" type="submit">조회</button><button className="research-text-button" type="button" onClick={() => { setYear('ALL'); setStart(''); setEnd(''); setApplied({ start: '', end: '' }) }}>초기화</button>
    </form>
    {error && <div className="research-error" role="alert">{error}</div>}
    {loading && <div className="research-loading" role="status">분석 결과를 불러오는 중입니다…</div>}
    {!loading && summary && <>
      <div className="research-period-caption"><span>{date(summary.period.start)} — {date(summary.period.end)}</span><span>평가 {summary.expiryDays}일 · 매매 {summary.tradeDays}일 · 왕복 수수료 반영</span></div>
      <section className="research-metrics" aria-label="수익 손실 주요 지표">
        <article><small>총 순손익</small><strong className={summary.totalPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(summary.totalPnl)}</strong><span>선택 기간 합계</span></article>
        <article><small>최대 낙폭 · MDD</small><strong className="pnl-negative">{money(summary.maxDrawdown)}</strong><span>일별 누적 손익 기준</span></article>
        <article><small>거래일 승률</small><strong>{summary.winRatePct.toFixed(1)}<em>%</em></strong><span>수익 {summary.profitableDays}일 / 손실 {summary.losingDays}일</span></article>
        <article><small>평균 손익 · 거래일</small><strong className={summary.averageTradeDayPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(summary.averageTradeDayPnl)}</strong><span>{summary.tradeDays}개 거래일 기준</span></article>
      </section>
      <p className="research-method-note">선택 기간의 순손익을 0원부터 누적합니다. 백테스트는 매일 {base4 ? '1,000만원(기본 매수 500만원 + 전환매수 500만원)' : base3 ? '1,000만원(최초 380만원 + 재돌파 120만원 + 전환매수 500만원)' : '500만원'}의 매수 예산을 적용합니다.</p>
      {availability && <details className="research-availability"><summary>데이터 범위: 후보 {availability.candidateDays}일 · 평가 {availability.computedDays}일 · 제외 {availability.excludedDays}일</summary><p>확인된 기존 만기표를 사용합니다. 자료 부족으로 제외한 날은 무거래일이나 손익 0원으로 처리하지 않았습니다.</p><ul>{availability.excluded.map((row) => <li key={row.date}>{date(row.date)} · {row.reason === 'missing_prior_for_ma' ? '직전 거래일 동일 종목의 MA120 자료 부족' : row.reason}</li>)}</ul></details>}
      <nav className="research-tabs" aria-label="분석 내용">{[['performance', '성과·일별 손익'], ['trades', '실제 매수·매도 차트'], ['logic', '매매 로직']].map(([key, label]) => <button type="button" aria-pressed={tab === key} className={tab === key ? 'active' : ''} key={key} onClick={() => setTab(key)}>{label}</button>)}</nav>
      {tab === 'performance' && <>
        <section className="research-panel"><div className="research-panel-heading"><div><h2>누적 손익 흐름</h2><p>차트의 손실일을 클릭하면 해당 날짜의 실제 매매로 이동합니다.</p></div><a href="#strategy-comparison">연도별 성과 보기 →</a></div><BacktestEquityChart daily={cumulativeDays} onLossDayClick={drillDown} /></section>
        <section className="research-panel"><div className="research-panel-heading"><div><h2>날짜별 손익</h2><p>날짜를 선택해 해당일 매수·매도와 반대편 신호를 검증하세요.</p></div><select aria-label="날짜별 손익 필터" value={dayFilter} onChange={(event) => setDayFilter(event.target.value as typeof dayFilter)}><option value="loss">손실일</option><option value="profit">수익일</option><option value="all">전체 거래일</option></select></div><div className="research-table-scroll"><table className="research-table"><thead><tr><th>거래일</th><th>순손익</th><th>누적 순손익</th><th>상세</th></tr></thead><tbody>{days.map((row) => <tr key={row.date}><td>{date(row.date)}</td><td className={row.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(row.pnl)}</td><td>{money(row.cumulativePnl)}</td><td><button type="button" className="research-text-button" onClick={() => drillDown(row.date)}>실제 매매 보기 ↗</button></td></tr>)}</tbody></table>{days.length === 0 && <p className="research-empty">선택한 조건에 해당하는 거래일이 없습니다.</p>}</div></section>
        <details className="research-panel research-seed"><summary>잔고 적용 재계산 <small>전체기간 · 자금 부족 날짜는 미진입</small></summary><div className="research-seed-controls"><label>시작자금(만원)<input type="number" min="1" step="100" value={seed} onChange={(event) => setSeed(Number(event.target.value))} /></label><button type="button" className="research-button" disabled={seedLoading || seed <= 0} onClick={() => void replay()}>{seedLoading ? '계산 중…' : '재계산'}</button></div>{seedError && <p role="alert">{seedError}</p>}{seedResult && <div className="research-seed-result"><strong>{pct(seedResult.summary.totalReturnPct)}</strong><span>전체기간 순손익 {money(seedResult.summary.totalPnl)}</span><span>자금 부족 미진입 {seedResult.execution.skippedTradeDays}일</span></div>}</details>
      </>}
      {tab === 'logic' && <section className="research-panel"><div className="research-panel-heading"><div><h2>매매 로직 상세</h2><p>현재 선택 버전은 {multiple}배 청산입니다. 진입·손절은 모든 버전이 같습니다.</p></div><span className="research-code">{version}</span></div>{logic?.document.content ? <StrategyLogicDocument content={logic.document.content} /> : <p className="research-empty">상세 명세를 불러오는 중입니다.</p>}</section>}
      {tab === 'trades' && <StrategyTradeInspector strategyVersion={version} allowedStrategies={[version]} allowedDates={detail!.daily.map((row) => row.date)} summaryOverride={summary} selection={selection} />}
    </>}
  </div>
}
