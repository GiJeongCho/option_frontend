import { useEffect, useMemo, useState } from 'react'
import { fetchStrategyComparison, fetchStrategyVersionCatalog, fetchStrategyVersionDetail } from '../api'
import { MAIN_STRATEGY_NAME, STRATEGY_BASES } from '../strategyVersions'
import type { StrategyComparisonResponse, StrategyVersionCatalogResponse, StrategyVersionDetailResponse } from '../types'
import { summarizeStrategyYears } from '../strategyYearlyPerformance'
import { StrategyComparisonChart } from './StrategyComparisonChart'
import { StrategyExportButton } from './StrategyExportButton'
import { StrategyPeriodReturnChart } from './StrategyPeriodReturnChart'

const pct = (v: number | null) => v == null ? '—' : `${v > 0 ? '+' : ''}${v.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`

export function StrategyComparePage() {
  const [catalog, setCatalog] = useState<StrategyVersionCatalogResponse | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [sort, setSort] = useState('latest')
  const [year, setYear] = useState('ALL')
  const [comparison, setComparison] = useState<StrategyComparisonResponse | null>(null)
  const [details, setDetails] = useState<StrategyVersionDetailResponse[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  function toggleSelection(version: string, checked: boolean) {
    changeSelection(checked ? [...selected, version] : selected.filter((value) => value !== version))
  }
  function toggleGroup(versions: string[], checked: boolean) {
    changeSelection(checked ? [...new Set([...selected, ...versions])] : selected.filter((value) => !versions.includes(value)))
  }
  function changeSelection(next: string[]) {
    setSelected(next); setComparison(null); setDetails([])
    if (!next.length) setLoading(false)
  }
  useEffect(() => {
    const controller = new AbortController()
    fetchStrategyVersionCatalog(controller.signal).then((value) => {
      const active = value.strategies
      if (!active.some((item) => item.version === 'S1-v0.2')) throw new Error('새 전략 목록을 불러오려면 백엔드를 재시작해 주세요.')
      setCatalog({ ...value, strategies: active, count: active.length })
      setSelected(active.map((item) => item.version))
    }).catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message) })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!selected.length) return
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect -- Prevent results from a previous selection being shown as current.
    setLoading(true); setError('')
    Promise.all([
      Promise.all(selected.map((version) => fetchStrategyVersionDetail(version, controller.signal))),
      selected.length >= 2 ? fetchStrategyComparison(selected, controller.signal, year) : Promise.resolve(null),
    ]).then(([allDetails, result]) => { setDetails(allDetails); setComparison(result) })
      .catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [selected, year])
  const ordered = useMemo(() => [...(catalog?.strategies ?? [])].sort((a, b) => sort === 'return' ? b.summary.totalReturnPct - a.summary.totalReturnPct : sort === 'winRate' ? b.summary.winRatePct - a.summary.winRatePct : b.version.localeCompare(a.version, undefined, { numeric: true })), [catalog, sort])
  // Strategies are shown per base (하프컷 리버스_base, _base2, _base3, _base4); anything else falls into its own group.
  const groups = useMemo(() => {
    const known = STRATEGY_BASES.map((base) => ({ id: base.id, name: base.name, summary: base.summary,
      items: ordered.filter((item) => (item.metadata.base ?? 'base') === base.id) }))
    const others = ordered.filter((item) => !STRATEGY_BASES.some((base) => base.id === (item.metadata.base ?? 'base')))
    return [...known, ...(others.length ? [{ id: 'other', name: '기타 전략', summary: '', items: others }] : [])].filter((group) => group.items.length)
  }, [ordered])
  const years = [...new Set(details.flatMap((item) => item.availableYears ?? []))].sort().reverse()
  const annual = details.flatMap((item) => summarizeStrategyYears(item.daily, item.summary.initialCash).map((row) => ({ ...row, version: item.strategyVersion, label: item.metadata.title })))
    .filter((row) => year === 'ALL' || row.year === year)

  return <div className="research-page">
    <header className="research-page-heading"><div><p className="research-kicker">STRATEGY COMPARISON</p><h1>전략 비교</h1><p>동일한 기준금으로 전략 간 차이와 연도별 성과를 확인합니다.</p></div><StrategyExportButton strategies={selected} year={year} /></header>
    <section className="research-panel"><div className="research-panel-heading"><div><h2>비교할 전략</h2><p>2개 이상 선택하면 전략 간 누적수익률 차트가 표시됩니다.</p></div><div className="research-sort" role="group" aria-label="전략 정렬">{[['latest', '최신순'], ['return', '수익률'], ['winRate', '승률']].map(([key, label]) => <button type="button" key={key} aria-pressed={sort === key} onClick={() => setSort(key)}>{label}</button>)}</div></div>
      {groups.map((group) => {
        const versions = group.items.map((item) => item.version)
        const all = versions.every((version) => selected.includes(version))
        return <div className="research-comparison-group" key={group.id}>
          <div className="research-comparison-group-heading"><div><strong>{group.name}</strong>{group.summary && <small>{group.summary}</small>}</div><button type="button" className="research-text-button" onClick={() => toggleGroup(versions, !all)}>{all ? '모두 해제' : '모두 선택'}</button></div>
          <div className="research-comparison-list">{group.items.map((item) => <label key={item.version}><input type="checkbox" checked={selected.includes(item.version)} onChange={(event) => toggleSelection(item.version, event.target.checked)} /><div><strong>{item.metadata.targetMultiple}배 청산</strong><small>{item.version} · {item.metadata.title}</small></div><span>{pct(item.summary.totalReturnPct)}<small>전체기간</small></span></label>)}</div>
        </div>
      })}
      {catalog?.count === 1 && <p className="research-method-note">현재 등록된 전략은 {MAIN_STRATEGY_NAME} 하나입니다. 아래에서 연도별 성과를 비교할 수 있으며, 전략이 추가되면 여러 전략을 선택해 비교할 수 있습니다.</p>}
    </section>
    {error && <div className="research-error" role="alert">{error}</div>}
    {loading && <div className="research-loading" role="status">비교 결과를 불러오는 중입니다…</div>}
    <div className="research-toolbar"><label>비교 기간<select aria-label="비교 기간" value={year} onChange={(event) => setYear(event.target.value)}><option value="ALL">전체기간</option>{years.map((v) => <option key={v} value={v}>{v}년</option>)}</select></label><span className="research-toolbar-caption">연도별 순손익 ÷ 동일 기준금 2,000만원 · 복리·연환산 수익률 아님</span></div>
    {!loading && selected.length >= 2 && comparison && <section className="research-panel"><div className="research-panel-heading"><h2>전략별 누적수익률</h2><span>{selected.length}개 전략 · {year === 'ALL' ? '전체기간' : `${year}년`}</span></div><StrategyComparisonChart comparison={comparison} /></section>}
    {!loading && selected.length > 0 && details.length > 0 && <>
      <section className="research-panel"><div className="research-panel-heading"><div><h2>연도별 수익률 비교</h2><p>연도에 따라 달라지는 성과를 먼저 확인하세요.</p></div><span>{year === 'ALL' ? '전체 연도' : `${year}년`}</span></div><div className="research-annual-chart" role="img" aria-label="전략별 연도 수익률 막대 차트">{annual.map((row) => <div key={`${row.version}-${row.year}`}><span>{row.year}<small>{row.version}</small></span><div className="annual-bar-track"><i className={row.pnl >= 0 ? 'positive' : 'negative'} style={{ width: `${Math.max(1, Math.abs(row.returnPct ?? 0)/Math.max(1,...annual.map((x) => Math.abs(x.returnPct ?? 0)))*100)}%` }} /></div><strong className={row.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{pct(row.returnPct)}</strong></div>)}</div></section>
      {details.map((item) => <section className="research-panel" key={item.strategyVersion}><div className="research-panel-heading"><div><h2>{item.metadata.title}</h2><p>{item.strategyVersion} · 연도별 수익률·순손익·승률</p></div><a href={`#strategy-analysis?strategy=${item.strategyVersion}`}>상세 분석 →</a></div><StrategyPeriodReturnChart daily={item.daily.filter((row) => year === 'ALL' || row.date.startsWith(year))} initialCash={item.summary.initialCash} selectedYear={year} /></section>)}
    </>}
    {!loading && !selected.length && <p className="research-empty">성과를 확인할 전략을 선택해 주세요.</p>}
  </div>
}
