import { useEffect, useState } from 'react'
import { fetchPaperEntryReport, type PaperEntryReport, type PaperProvider, type PaperStatus } from '../api'
import { COMPARE_VERSION, STRATEGY_FILTERS, VERSION_STRATEGIES, versionInFilter } from '../paperLegs'

const dayLabel = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
const CATEGORIES: Record<string, string> = { waiting: '대기', excluded: '매수 제외', submitted: '주문 접수', unfilled: '미체결', rejected: '거절', unknown: '확인 필요', filled: '체결' }

export function PaperEntryDecisions({ status, provider = 'kis' }: { status: PaperStatus; provider?: PaperProvider }) {
  const [selectedDate, setSelectedDate] = useState('')
  const [saved, setSaved] = useState<PaperEntryReport | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const date = selectedDate || status.tradingDate || status.entryDiagnostics?.date || ''
  const isToday = date === status.tradingDate
  const report = saved?.date === date ? saved : status.entryDiagnostics?.date === date ? status.entryDiagnostics : null
  const dates = [...new Set([status.tradingDate, ...(status.entryDiagnostics?.availableDates ?? []), ...(saved?.availableDates ?? [])].filter((value): value is string => Boolean(value)))].sort().reverse()
  const current = status.entryDiagnostics?.currentReasons ?? []
  // S1-CMP: a record's version names its strategy (base3's initial, re-cross and reversal legs all log S1-v2.5);
  // the worker-wide checks (S1-CMP) show under every filter.
  const compare = Boolean(status.comparison)
  const records = report ? report.records.filter((item) => !compare || versionInFilter(filter, item.strategy, item.reason)) : []
  const strategyLabel = (version: string) => !compare ? version : version === COMPARE_VERSION ? '전체 공통' : VERSION_STRATEGIES[version] ? `${VERSION_STRATEGIES[version]} · ${version}` : version

  useEffect(() => {
    if (!date) return
    const controller = new AbortController()
    const refresh = () => void fetchPaperEntryReport(date, controller.signal, provider).then((value) => { setSaved(value); setError('') }).catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message) })
    refresh()
    const interval = date === status.tradingDate ? setInterval(refresh, 5000) : null
    return () => { controller.abort(); if (interval) clearInterval(interval) }
  }, [date, status.tradingDate, provider])

  return <section className="research-panel paper-entry-decisions" aria-label="모의투자 로그">
    <div className="research-panel-heading"><div><h2>로그</h2><p>매수 판단·미거래·미체결·오류를 기록합니다. 기록 횟수는 API 요청 횟수와 다릅니다.</p></div>{compare && <label className="paper-decision-date">전략<select aria-label="로그 전략" value={filter} onChange={(event) => setFilter(event.target.value)}>{STRATEGY_FILTERS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>}<label className="paper-decision-date">로그 날짜<select aria-label="로그 날짜" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)}><option value="">오늘{status.tradingDate ? ` · ${dayLabel(status.tradingDate)}` : ''}</option>{dates.map((value) => <option key={value} value={value}>{dayLabel(value)}</option>)}</select></label></div>
    {isToday && current.length > 0 && <div className="paper-current-reasons"><h3>지금 신규 매수하지 않는 이유</h3><ul>{current.map((item) => <li key={item.reason}><strong>{item.title}</strong><span>{item.detail}</span></li>)}</ul></div>}
    {error && <p className="research-error" role="alert">미거래 기록 조회: {error}</p>}
    {report?.readError && <p className="research-error" role="alert">{report.readError}</p>}
    {report && <>
      <p className="paper-decision-summary"><strong>{dayLabel(report.date)}</strong> 모의계좌 매수 주문 요청 <b>{report.summary.orderRequests}건</b> · 확인된 매수 체결 <b>{report.summary.filledQuantity}계약</b> · 대기·확인 중 {report.summary.pendingOrders}건 · 거절 {report.summary.rejectedOrders}건 · 취소 {report.summary.cancelledOrders}건</p>
      {records.length > 0 ? <div className="research-table-scroll"><table className="research-table paper-decision-table"><thead><tr><th>마지막 확인</th><th>대상</th><th>판단 사유</th><th>상세 설명</th></tr></thead><tbody>{records.map((item) => <tr key={`${item.day}-${item.strategy}-${item.code}-${item.reason}`}><td>{new Date(item.last_seen).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })}<small>동일 사유 {item.observations}회</small></td><td>{item.code || '전체'}<small>{strategyLabel(item.strategy)}</small></td><td><span className={`paper-decision-tag ${item.category}`}>{CATEGORIES[item.category] ?? item.category}</span><strong>{item.title}</strong></td><td>{item.detail}</td></tr>)}</tbody></table></div> : <p className="research-empty">이 날짜에 저장된 매수 판단 기록이 없습니다. 기록하지 않은 과거의 미거래 사유는 추정하지 않습니다.</p>}
      <p className="research-method-note">같은 종목·같은 사유는 분당 한 번으로 모아 기록합니다. 주문 접수는 체결과 구별하며, 부분체결·취소 결과는 실제 확인 내용으로 갱신합니다.</p>
    </>}
    {!report && !error && <p className="research-loading">매수 판단 기록을 불러오는 중입니다…</p>}
  </section>
}
