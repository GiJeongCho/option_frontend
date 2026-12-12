import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import './dashboard.css'
import './workspace.css'
import { MAIN_STRATEGY_NAME, MAIN_VARIANTS, mainVersionFromHash } from './strategyVersions'
const MultipleChartsPage = lazy(() => import('./components/MultipleChartsPage').then((module) => ({ default: module.MultipleChartsPage })))
const StrategyVersionPage = lazy(() => import('./components/StrategyVersionPage').then((module) => ({ default: module.StrategyVersionPage })))
const StrategyComparePage = lazy(() => import('./components/StrategyComparePage').then((module) => ({ default: module.StrategyComparePage })))

const PaperTradingPage = lazy(() => import('./components/PaperTradingPage').then((module) => ({ default: module.PaperTradingPage })))

type Page = 'paper-trading' | 'home' | 'strategy-analysis' | 'strategy-comparison' | 'multiple-week-charts'
const GROUPS: { id: string; label: string; description: string; items: { page: Page; label: string; description: string; tag: string; version?: string }[] }[] = [
  { id: 'strategy', label: '전략', description: '매매 규칙과 성과를 확인합니다.', items: [
    ...MAIN_VARIANTS.map((item) => ({ page: 'strategy-analysis' as Page, label: item.label, description: `전략별 분석 · ${item.version}`, tag: `${item.multiple}배`, version: item.version })),
    { page: 'strategy-comparison' as Page, label: '전략 비교', description: '동일 기준 비교 · 연도별 성과', tag: '' },
  ] },
  { id: 'paper', label: '모의투자', description: '한국투자증권 모의계좌 작업자를 확인합니다.', items: [
    { page: 'paper-trading', label: '모의투자 운영 현황', description: '시세 연결 · 주문 · 실제 체결 상태', tag: '' },
  ] },
  { id: 'charts', label: '옵션 차트', description: '배수별 옵션의 가격 흐름을 살펴봅니다.', items: [
    { page: 'multiple-week-charts' as Page, label: '배수별 만기일 차트(갭보정)', description: '만기 전일~당일의 가격 흐름', tag: '' },
  ] },
]

function readPage(): Page {
  const value = window.location.hash.slice(1).split('?')[0]
  if (value === 'pair-strategy' || value === 'dashboard') return 'strategy-analysis'
  if (value === 'multiple-charts') return 'multiple-week-charts'
  return ['strategy-analysis', 'strategy-comparison', 'multiple-week-charts', 'paper-trading'].includes(value) ? value as Page : 'home'
}

export default function Workspace() {
  const [page, setPage] = useState<Page>(readPage)
  const [activeVersion, setActiveVersion] = useState(mainVersionFromHash)
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const header = useRef<HTMLElement>(null)
  const selectedGroup = GROUPS.find((group) => group.items.some((item) => item.page === page))
  const sidebarGroup = GROUPS.find((group) => group.id === openMenu) ?? selectedGroup
  const isCurrent = (item: { page: Page; version?: string }) => item.page === page && (!item.version || item.version === activeVersion)
  const current = selectedGroup?.items.find(isCurrent)

  useEffect(() => {
    const handleHash = () => { setPage(readPage()); setActiveVersion(mainVersionFromHash()); setOpenMenu(null); setSidebarOpen(false) }
    const dismiss = (event: PointerEvent) => { if (!header.current?.contains(event.target as Node)) setOpenMenu(null) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpenMenu(null); setSidebarOpen(false) } }
    window.addEventListener('hashchange', handleHash)
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', escape)
    return () => { window.removeEventListener('hashchange', handleHash); window.removeEventListener('pointerdown', dismiss); window.removeEventListener('keydown', escape) }
  }, [])

  function navigate(next: Page, version?: string) {
    window.location.hash = next === 'home' ? '' : next + (next === 'strategy-analysis' ? `?strategy=${version ?? activeVersion}` : '')
    setPage(next); if (version) setActiveVersion(version); setOpenMenu(null); setSidebarOpen(false)
    window.scrollTo({ top: 0 })
  }

  return <div className="workspace">
    <header className="workspace-header" ref={header}>
      <button className="sidebar-toggle" type="button" aria-label="왼쪽 메뉴 열기" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
      <a className="workspace-brand" href="#" onClick={(event) => { event.preventDefault(); navigate('home') }}><span className="brand-mark">O</span><span>Option Scope<small>위클리옵션 리서치</small></span></a>
      <nav className="workspace-gnb" aria-label="주 메뉴">{GROUPS.map((group) => <div key={group.id}>
        <button type="button" className={selectedGroup?.id === group.id ? 'selected' : ''} aria-expanded={openMenu === group.id} aria-controls={`menu-${group.id}`} onClick={() => setOpenMenu(openMenu === group.id ? null : group.id)}>{group.label}<span aria-hidden="true">⌄</span></button>
        {openMenu === group.id && <div className="workspace-megamenu" id={`menu-${group.id}`}>
          <div className="megamenu-intro"><strong>{group.label}</strong><p>{group.description}</p></div>
          <div className="megamenu-links">{group.items.map((item) => <a key={item.version ?? item.page} href={`#${item.page}${item.version ? `?strategy=${item.version}` : ''}`} aria-current={isCurrent(item) ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate(item.page, item.version) }}><span>{item.label}{item.tag && <small>{item.tag}</small>}</span><p>{item.description}</p></a>)}</div>
        </div>}
      </div>)}</nav>
      <a className="workspace-quicklink" href="#strategy-analysis" onClick={(event) => { event.preventDefault(); navigate('strategy-analysis') }}>전략별 분석 <span aria-hidden="true">↗</span></a>
    </header>
    {sidebarOpen && <button className="sidebar-backdrop" aria-label="왼쪽 메뉴 닫기" onClick={() => setSidebarOpen(false)} />}
    <div className="workspace-frame">
      <aside className={`workspace-sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="하위 메뉴">
        <a href="#" className="sidebar-home" aria-current={page === 'home' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate('home') }}>홈<span aria-hidden="true">↗</span></a>
        <h2>{sidebarGroup?.label ?? '메뉴 안내'}</h2>
        <nav>{(sidebarGroup ? [sidebarGroup] : GROUPS).map((group) => <div key={group.id}>{!sidebarGroup && <small className="sidebar-category">{group.label}</small>}{group.items.map((item) => <a key={item.version ?? item.page} href={`#${item.page}${item.version ? `?strategy=${item.version}` : ''}`} aria-current={isCurrent(item) ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate(item.page, item.version) }}><span>{item.label}</span><span aria-hidden="true">›</span></a>)}</div>)}</nav>
        <div className="sidebar-active-strategy"><small>현재 분석 버전</small><strong>{MAIN_STRATEGY_NAME}</strong><span>{activeVersion} · {MAIN_VARIANTS.find((item) => item.version === activeVersion)?.multiple ?? 2}배 청산</span></div>
      </aside>
      <main className="workspace-content" id="workspace-main">
        <div className="workspace-breadcrumb"><a href="#" onClick={(event) => { event.preventDefault(); navigate('home') }}>홈</a>{selectedGroup && <><span>/</span><span>{selectedGroup.label}</span><span>/</span><strong>{current?.label}</strong></>}</div>
        {page === 'home' && <section className="workspace-home" aria-label="빠른 메뉴"><p>OPTION SCOPE</p><h1>어떤 분석을 시작할까요?</h1><nav>{GROUPS.map((group) => <section key={group.id}><h2>{group.label}</h2>{group.items.map((item) => <a href={`#${item.page}${item.version ? `?strategy=${item.version}` : ''}`} key={item.version ?? item.page} onClick={(event) => { event.preventDefault(); navigate(item.page, item.version) }}><span>{item.label}<small>{item.description}</small></span><span aria-hidden="true">→</span></a>)}</section>)}</nav></section>}
        <Suspense fallback={<div className="research-loading" role="status">화면을 불러오는 중입니다…</div>}>
          {page === 'strategy-analysis' && <StrategyVersionPage />}
          {page === 'strategy-comparison' && <StrategyComparePage />}
          {page === 'paper-trading' && <PaperTradingPage />}
          {page === 'multiple-week-charts' && <MultipleChartsPage />}
        </Suspense>
      </main>
    </div>
  </div>
}
