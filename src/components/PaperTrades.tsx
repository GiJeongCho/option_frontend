import { useEffect, useState } from 'react'
import { fetchPaperTrades, type PaperStatus, type PaperTradeReport } from '../api'

const dayLabel = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
const money = (value: number) => `${value.toLocaleString('ko-KR', { maximumFractionDigits: 0 })}원`

export function PaperTrades({ status }: { status: PaperStatus }) {
  const [chosenDate, setChosenDate] = useState('')
  const [saved, setSaved] = useState<PaperTradeReport | null>(null)
  const [error, setError] = useState('')
  const date = chosenDate || status.tradingDate || ''
  const report = saved?.date === date ? saved : null
  const dates = [...new Set([status.tradingDate, ...(saved?.availableDates ?? [])].filter((value): value is string => Boolean(value)))].sort().reverse()
  useEffect(() => {
    if (!date) return
    const controller = new AbortController()
    const refresh = () => void fetchPaperTrades(date, controller.signal).then((value) => { setSaved(value); setError('') }).catch((reason: Error) => {
      if (reason.name !== 'AbortError') setError(reason.message.includes('(404)') ? '새 거래기록 API를 적용하려면 백엔드를 재시작해 주세요.' : reason.message)
    })
    refresh()
    const interval = date === status.tradingDate ? setInterval(refresh, 5000) : null
    return () => { controller.abort(); if (interval) clearInterval(interval) }
  }, [date, status.tradingDate])
  return <section className="research-panel paper-trades" aria-label="모의투자 거래기록">
    <div className="research-panel-heading"><div><h2>모의투자 거래기록</h2><p>증권사 조회로 확인한 매수·매도 체결 수량과 평균가입니다.</p></div><label className="paper-decision-date">거래 날짜<select aria-label="모의투자 거래 날짜" value={chosenDate} onChange={(event) => setChosenDate(event.target.value)}><option value="">오늘{status.tradingDate ? ` · ${dayLabel(status.tradingDate)}` : ''}</option>{dates.map((day) => <option value={day} key={day}>{dayLabel(day)}</option>)}</select></label></div>
    {error && <p className="research-error" role="alert">{error}</p>}
    {report?.readError && <p className="research-error" role="alert">{report.readError}</p>}
    {report && <>
      <p className="paper-decision-summary"><strong>{dayLabel(report.date)}</strong> 매수 체결 <b>{report.summary.buyQuantity}계약</b> · 매도 체결 <b>{report.summary.sellQuantity}계약</b> · 실현손익 <b className={report.summary.realizedPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(report.summary.realizedPnl)}</b></p>
      {report.records.length > 0 ? <div className="research-table-scroll"><table className="research-table paper-trade-table"><thead><tr><th>체결 확인 시각 · KST</th><th>종목</th><th>매수·매도</th><th>확인 체결가</th><th>수량</th><th>거래 금액</th><th>수수료</th><th>순현금흐름</th><th>실현손익</th><th>매매 사유</th></tr></thead><tbody>{report.records.map((row) => <tr key={row.id}><td>{row.confirmedAt ? new Date(row.confirmedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '확인 시각 미보관'}{row.source === 'legacy_cumulative' && <small>기존 누적체결 기록</small>}</td><td>{row.code}<small>{row.optionType === 'CALL' ? '콜' : row.optionType === 'PUT' ? '풋' : ''} · {row.strategy}</small></td><td><strong className={row.side === 'BUY' ? 'pnl-positive' : 'pnl-negative'}>{row.side === 'BUY' ? '매수' : '매도'}</strong></td><td>{row.price.toLocaleString('ko-KR', { maximumFractionDigits: 6 })}</td><td>{row.quantity}계약</td><td>{money(row.gross)}</td><td>{money(row.fee)}</td><td>{money(row.cashflow)}</td><td>{row.realizedPnl == null ? '—' : <strong className={row.realizedPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(row.realizedPnl)}</strong>}</td><td>{row.reason}</td></tr>)}</tbody></table></div> : <p className="research-empty">이 날짜에 확인된 모의 매수·매도 체결이 없습니다.</p>}
      <p className="research-method-note">시각은 증권사 조회에서 체결을 확인한 시각입니다. 여러 계약은 조회 단위 평균가이며, 금액·실현손익은 계약승수 250,000원과 편도 계약당 500원 비용을 적용합니다.</p>
    </>}
    {!report && !error && <p className="research-loading">확인된 체결 기록을 불러오는 중입니다…</p>}
  </section>
}
