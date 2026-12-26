import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import './dashboard.css'
import './workspace.css'
import { STRATEGY_BASES, mainVersionFromHash, strategyNameOf, variantOf } from './strategyVersions'
const MultipleChartsPage = lazy(() => import('./components/MultipleChartsPage').then((module) => ({ default: module.MultipleChartsPage })))
const SelectedChartsPage = lazy(() => import('./components/SelectedChartsPage').then((module) => ({ default: module.SelectedChartsPage })))
const StrategyVersionPage = lazy(() => import('./components/StrategyVersionPage').then((module) => ({ default: module.StrategyVersionPage })))
const StrategyComparePage = lazy(() => import('./components/StrategyComparePage').then((module) => ({ default: module.StrategyComparePage })))

const PaperTradingPage = lazy(() => import('./components/PaperTradingPage').then((module) => ({ default: module.PaperTradingPage })))

type Page = 'paper-trading' | 'paper-trading-db' | 'home' | 'strategy-analysis' | 'strategy-comparison' | 'multiple-week-charts' | 'selected-charts'
// `short` is the label inside its section heading (the section already names the base); `label` stays complete for the breadcrumb.
type MenuItem = { page: Page; label: string; short?: string; description: string; tag: string; version?: string; section?: string }
const GROUPS: { id: string; label: string; description: string; items: MenuItem[] }[] = [
  { id: 'strategy', label: '전략', description: '전략을 base별로 묶어 매매 규칙과 성과를 확인합니다.', items: [
    ...STRATEGY_BASES.flatMap((base) => base.variants.map((item) => ({ page: 'strategy-analysis' as Page, label: item.label, short: `${item.multiple}배 청산`,
      description: base.id === 'base4' ? `15몫 분할매수 평균가×${item.multiple} · 전환매수 따로` : base.id === 'base3' ? `최초+재돌파 평균가×${item.multiple} · 전환매수 따로` : base.id === 'base2' ? `평균 체결가×${item.multiple} 익절 · 평균가 손절` : `lot별 매수가×${item.multiple} 익절`,
      tag: item.version, version: item.version, section: base.name }))),
    { page: 'strategy-comparison' as Page, label: '전략 비교', description: 'base·base2·base3·base4 동일 기준 비교 · 연도별 성과', tag: '', section: '비교' },
  ] },
  { id: 'paper', label: '모의투자', description: '증권사별 시세 연결과 거래 내역을 확인합니다.', items: [
    { page: 'paper-trading', label: '한국투자증권 모의투자', description: '시세 연결 · 주문 · 실제 체결 상태', tag: '' },
    { page: 'paper-trading-db', label: '맹박사님 모의투자 (DB)', description: '시세 연결 · 주문 · 실제 체결 상태', tag: '' },
  ] },
  { id: 'charts', label: '옵션 차트', description: '배수별 옵션의 가격 흐름을 살펴봅니다.', items: [
    { page: 'multiple-week-charts' as Page, label: '배수별 만기일 차트(갭보정)', description: '만기 전일~당일의 가격 흐름', tag: '' },
    { page: 'selected-charts' as Page, label: '지정 종목 차트(갭보정)', description: 'base3 · 추가매수 41개·77개 · 초기진입 120선 위 24개·아래 21개', tag: '' },
  ] },
]

const SECTION_NOTES: Record<string, string> = Object.fromEntries(STRATEGY_BASES.map((base) => [base.name, base.summary]))

function sections(items: MenuItem[]) {
  const result: { name: string; items: MenuItem[] }[] = []
  for (const item of items) {
    const name = item.section ?? ''
    const last = result[result.length - 1]
    if (last && last.name === name) last.items.push(item)
    else result.push({ name, items: [item] })
  }
  return result
}

function readPage(): Page {
  const value = window.location.hash.slice(1).split('?')[0]
  if (value === 'pair-strategy' || value === 'dashboard') return 'strategy-analysis'
  if (value === 'multiple-charts') return 'multiple-week-charts'
  return ['strategy-analysis', 'strategy-comparison', 'multiple-week-charts', 'selected-charts', 'paper-trading', 'paper-trading-db'].includes(value) ? value as Page : 'home'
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
    // The open group supplies the sidebar links, so dismiss it after those links handle the click.
    const dismiss = (event: MouseEvent) => { if (!header.current?.contains(event.target as Node)) setOpenMenu(null) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpenMenu(null); setSidebarOpen(false) } }
    window.addEventListener('hashchange', handleHash)
    window.addEventListener('click', dismiss)
    window.addEventListener('keydown', escape)
    return () => { window.removeEventListener('hashchange', handleHash); window.removeEventListener('click', dismiss); window.removeEventListener('keydown', escape) }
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
          <div className={`megamenu-sections ${group.items.some((item) => item.section) ? '' : 'single'}`}>{sections(group.items).map((section) => <div className="megamenu-section" key={section.name || group.id}>
            {section.name && <h3>{section.name}{SECTION_NOTES[section.name] && <small>{SECTION_NOTES[section.name]}</small>}</h3>}
            <div className="megamenu-links">{section.items.map((item) => <a key={item.version ?? item.page} href={`#${item.page}${item.version ? `?strategy=${item.version}` : ''}`} aria-current={isCurrent(item) ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate(item.page, item.version) }}><span>{item.short ?? item.label}{item.tag && <small>{item.tag}</small>}</span><p>{item.description}</p></a>)}</div>
          </div>)}</div>
        </div>}
      </div>)}</nav>
      <a className="workspace-quicklink" href="#strategy-analysis" onClick={(event) => { event.preventDefault(); navigate('strategy-analysis') }}>전략별 분석 <span aria-hidden="true">↗</span></a>
    </header>
    {sidebarOpen && <button className="sidebar-backdrop" aria-label="왼쪽 메뉴 닫기" onClick={() => setSidebarOpen(false)} />}
    <div className="workspace-frame">
      <aside className={`workspace-sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="하위 메뉴">
        <a href="#" className="sidebar-home" aria-current={page === 'home' ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate('home') }}>홈<span aria-hidden="true">↗</span></a>
        <h2>{sidebarGroup?.label ?? '메뉴 안내'}</h2>
        <nav>{(sidebarGroup ? [sidebarGroup] : GROUPS).map((group) => <div key={group.id}>{!sidebarGroup && <small className="sidebar-category">{group.label}</small>}{sections(group.items).map((section) => <div key={section.name || group.id} className={section.name ? 'sidebar-section' : undefined}>{section.name && <small className="sidebar-category sidebar-section-name">{section.name}</small>}{section.items.map((item) => <a key={item.version ?? item.page} href={`#${item.page}${item.version ? `?strategy=${item.version}` : ''}`} aria-current={isCurrent(item) ? 'page' : undefined} onClick={(event) => { event.preventDefault(); navigate(item.page, item.version) }}><span>{item.short ? `${item.short} · ${item.version}` : item.label}</span><span aria-hidden="true">›</span></a>)}</div>)}</div>)}</nav>
        {/* The analysis version comes from the URL; paper pages carry none and run the server's own strategy, shown in the page heading. */}
        {page !== 'paper-trading' && page !== 'paper-trading-db' && <div className="sidebar-active-strategy"><small>현재 분석 버전</small><strong>{strategyNameOf(activeVersion)}</strong><span>{activeVersion} · {variantOf(activeVersion)?.multiple ?? 2}배 청산</span></div>}
      </aside>
      <main className="workspace-content" id="workspace-main">
        <div className="workspace-breadcrumb"><a href="#" onClick={(event) => { event.preventDefault(); navigate('home') }}>홈</a>{selectedGroup && <><span>/</span><span>{selectedGroup.label}</span><span>/</span><strong>{current?.label}</strong></>}</div>
        {page === 'home' && <section className="workspace-home" aria-label="빠른 메뉴"><p>OPTION SCOPE</p><h1>어떤 분석을 시작할까요?</h1><nav>{GROUPS.map((group) => <section key={group.id}><h2>{group.label}</h2>{sections(group.items).map((section) => <div key={section.name || group.id}>{section.name && <h3 className="workspace-home-section">{section.name}</h3>}{section.items.map((item) => <a href={`#${item.page}${item.version ? `?strategy=${item.version}` : ''}`} key={item.version ?? item.page} onClick={(event) => { event.preventDefault(); navigate(item.page, item.version) }}><span>{item.short ?? item.label}<small>{item.description}</small></span><span aria-hidden="true">→</span></a>)}</div>)}</section>)}</nav></section>}
        <Suspense fallback={<div className="research-loading" role="status">화면을 불러오는 중입니다…</div>}>
          {page === 'strategy-analysis' && <StrategyVersionPage />}
          {page === 'strategy-comparison' && <StrategyComparePage />}
          {(page === 'paper-trading' || page === 'paper-trading-db') && <PaperTradingPage key={page} provider={page === 'paper-trading-db' ? 'db' : 'kis'} />}
          {page === 'multiple-week-charts' && <MultipleChartsPage />}
          {page === 'selected-charts' && <SelectedChartsPage />}
        </Suspense>
      </main>
    </div>
  </div>
}
