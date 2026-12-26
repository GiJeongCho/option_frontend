import { useEffect, useState } from 'react'
import { downloadPaperTradesExcel, fetchPaperTrades, type PaperFamily, type PaperProvider, type PaperStatus, type PaperTradeRecord, type PaperTradeReport } from '../api'
import { STRATEGY_FILTERS, inFilter, legLabel } from '../paperLegs'

const dayLabel = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
const money = (value: number) => `${value.toLocaleString('ko-KR', { maximumFractionDigits: 0 })}원`
const SOURCE_LABELS: Record<string, string> = { recorded: '주문 때 기록', reconstructed: '원장으로 재구성' }

/** Why the trade was made: its reason, the numbers it was judged on and, folded, the rule it followed. */
function TradeBasis({ row }: { row: PaperTradeRecord }) {
  return <>{row.reason}{row.evidence && <small>{row.basisSource ? `${SOURCE_LABELS[row.basisSource] ?? row.basisSource} · ` : ''}{row.evidence}</small>}{row.principle && <details className="paper-trade-principle"><summary>거래 원칙</summary><p>{row.principle}</p></details>}</>
}

export function PaperTrades({ status, provider = 'kis' }: { status: PaperStatus; provider?: PaperProvider }) {
  const [chosenDate, setChosenDate] = useState('')
  const [saved, setSaved] = useState<PaperTradeReport | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [downloading, setDownloading] = useState<PaperFamily | null>(null)
  const [downloadError, setDownloadError] = useState('')
  const date = chosenDate || status.tradingDate || ''
  const report = saved?.date === date ? saved : null
  // S1-CMP: each trade carries its leg (base3's initial, re-cross and reversal legs show under base3).
  const compare = Boolean(status.comparison)
  const records = report ? report.records.filter((row) => !compare || inFilter(filter, row.leg)) : []
  const shown = compare && filter !== 'all' && report ? {
    buyQuantity: records.filter((row) => row.side === 'BUY').reduce((sum, row) => sum + row.quantity, 0),
    sellQuantity: records.filter((row) => row.side === 'SELL').reduce((sum, row) => sum + row.quantity, 0),
    realizedPnl: records.reduce((sum, row) => sum + (row.realizedPnl ?? 0), 0),
  } : report?.summary
  const families = saved?.exportStrategies ?? []
  // The server refuses too (409) while the day's trading goes on; an older server without the field decides alone.
  const exportReady = saved?.export?.ready ?? true
  const day = records.find((row) => row.weekday)
  const download = async (family: PaperFamily) => {
    setDownloading(family); setDownloadError('')
    try { await downloadPaperTradesExcel(provider, family) } catch (reason) { setDownloadError((reason as Error).message) } finally { setDownloading(null) }
  }
  const dates = [...new Set([status.tradingDate, ...(saved?.availableDates ?? [])].filter((value): value is string => Boolean(value)))].sort().reverse()
  useEffect(() => {
    if (!date) return
    const controller = new AbortController()
    const refresh = () => void fetchPaperTrades(date, controller.signal, provider).then((value) => { setSaved(value); setError('') }).catch((reason: Error) => {
      if (reason.name !== 'AbortError') setError(reason.message.includes('(404)') ? '새 거래기록 API를 적용하려면 백엔드를 재시작해 주세요.' : reason.message)
    })
    refresh()
    const interval = date === status.tradingDate ? setInterval(refresh, 5000) : null
    return () => { controller.abort(); if (interval) clearInterval(interval) }
  }, [date, status.tradingDate, provider])
  return <section className="research-panel paper-trades" aria-label="모의투자 거래기록">
    <div className="research-panel-heading"><div><h2>모의투자 거래기록</h2><p>증권사 조회로 확인한 매수·매도 체결 수량과 평균가입니다.</p></div>{compare && <label className="paper-decision-date">전략<select aria-label="거래기록 전략" value={filter} onChange={(event) => setFilter(event.target.value)}>{STRATEGY_FILTERS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>}<label className="paper-decision-date">거래 날짜<select aria-label="모의투자 거래 날짜" value={chosenDate} onChange={(event) => setChosenDate(event.target.value)}><option value="">오늘{status.tradingDate ? ` · ${dayLabel(status.tradingDate)}` : ''}</option>{dates.map((day) => <option value={day} key={day}>{dayLabel(day)}</option>)}</select></label></div>
    {families.length > 0 && <div className="paper-trade-export"><span>전략별 거래내역 엑셀 · 전체 기간, 월요일물·목요일물 모두, 거래 원칙과 판단 근거 포함 · {exportReady ? <b className="ready">거래 종료 · 다운로드 가능</b> : <b className="waiting">{saved?.export?.reason ?? '오늘 거래가 끝나면 받을 수 있습니다.'}</b>}</span>{families.map((family) => <button key={family} type="button" className="research-button" disabled={downloading !== null || !exportReady} title={exportReady ? undefined : saved?.export?.reason ?? undefined} onClick={() => void download(family)}>{downloading === family ? '엑셀 생성 중…' : `${family} 엑셀`} <span aria-hidden="true">↓</span></button>)}{downloadError && <span role="alert">{downloadError}</span>}</div>}
    {error && <p className="research-error" role="alert">{error}</p>}
    {report?.readError && <p className="research-error" role="alert">{report.readError}</p>}
    {report && <>
      {shown && <p className="paper-decision-summary"><strong>{dayLabel(report.date)}{day ? ` (${day.weekday})${day.expiryKind ? ` · ${day.expiryKind}` : ''}` : ''}</strong>{compare && filter !== 'all' && <>{STRATEGY_FILTERS.find((item) => item.key === filter)?.label} · </>}매수 체결 <b>{shown.buyQuantity}계약</b> · 매도 체결 <b>{shown.sellQuantity}계약</b> · 실현손익 <b className={shown.realizedPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(shown.realizedPnl)}</b></p>}
      {records.length > 0 ? <div className="research-table-scroll"><table className="research-table paper-trade-table"><thead><tr><th>체결 확인 시각 · KST</th><th>종목</th><th>매수·매도</th><th>확인 체결가</th><th>수량</th><th>거래 금액</th><th>수수료</th><th>순현금흐름</th><th>실현손익</th><th>매매 사유</th></tr></thead><tbody>{records.map((row) => <tr key={row.id}><td>{row.confirmedAt ? new Date(row.confirmedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '확인 시각 미보관'}{row.source === 'legacy_cumulative' && <small>기존 누적체결 기록</small>}</td><td>{row.code}<small>{row.optionType === 'CALL' ? '콜' : row.optionType === 'PUT' ? '풋' : ''} · {row.strategy}</small>{compare && <span className={`paper-leg-tag ${row.leg ?? 'test'}`}>{legLabel(row.leg)}</span>}</td><td><strong className={row.side === 'BUY' ? 'pnl-positive' : 'pnl-negative'}>{row.side === 'BUY' ? '매수' : '매도'}</strong></td><td>{row.price.toLocaleString('ko-KR', { maximumFractionDigits: 6 })}</td><td>{row.quantity}계약</td><td>{money(row.gross)}</td><td>{money(row.fee)}</td><td>{money(row.cashflow)}</td><td>{row.realizedPnl == null ? '—' : <strong className={row.realizedPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(row.realizedPnl)}</strong>}</td><td><TradeBasis row={row} /></td></tr>)}</tbody></table></div> : <p className="research-empty">이 날짜에 확인된 모의 매수·매도 체결이 없습니다.</p>}
      <p className="research-method-note">시각은 증권사 조회에서 체결을 확인한 시각입니다. 여러 계약은 조회 단위 평균가이며, 금액·실현손익은 계약승수 250,000원과 편도 계약당 500원 비용을 적용합니다. 매매 사유 아래 판단 근거는 2026-12-24 이후 주문부터 주문 때 기록한 값이고, 그 전 거래는 원장에 남은 주문·신호·분봉으로 재구성한 값이라 주문 순간 시세·남은 한도가 없습니다.</p>
    </>}
    {!report && !error && <p className="research-loading">확인된 체결 기록을 불러오는 중입니다…</p>}
  </section>
}
