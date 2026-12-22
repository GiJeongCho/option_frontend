import type { PaperComparison, PaperComparisonRow } from '../api'

const won = (value: number) => `${Math.round(value).toLocaleString('ko-KR')}원`
const signed = (value: number) => `${value > 0 ? '+' : ''}${won(value)}`
const tone = (value: number) => value > 0 ? 'pnl-positive' : value < 0 ? 'pnl-negative' : undefined
const dayLabel = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
const KEYS = ['base', 'base2', 'base3'] as const

function StrategyCard({ row, legs }: { row: PaperComparisonRow; legs: PaperComparisonRow[] }) {
  const used = Math.min(1, row.budget ? row.budgetUsedToday / row.budget : 0)
  const part = (key: string) => legs.find((leg) => leg.key === key)
  return <article className={`paper-comparison-card ${row.key}`}>
    <header><span className="research-code">{row.versions.join(' + ')}</span><h3>{row.name}</h3></header>
    <strong className={tone(row.totalPnl)}>{signed(row.totalPnl)}</strong>
    <small>누적 실현손익 · {row.tradeDays}거래일 (수익 {row.winDays} · 손실 {row.lossDays})</small>
    <dl>
      <div><dt>오늘 실현손익</dt><dd className={tone(row.todayPnl)}>{signed(row.todayPnl)}</dd></div>
      <div><dt>보유</dt><dd>{row.openQuantity}계약</dd></div>
      <div className="paper-comparison-budget"><dt>오늘 매수 한도 사용</dt><dd>{won(row.budgetUsedToday)} / {won(row.budget)}</dd>
        <span className="paper-budget-bar" aria-hidden="true"><i style={{ width: `${used * 100}%` }} /></span></div>
    </dl>
    {row.key === 'base3' && <p className="paper-comparison-parts">base2 몫 {signed(part('base2')?.totalPnl ?? 0)} + 전환매수 몫 <b className={tone(part('reversal')?.totalPnl ?? 0)}>{signed(part('reversal')?.totalPnl ?? 0)}</b></p>}
  </article>
}

/** S1-CMP: base, base2 and base3 (= base2 + reversal) side by side in one DB demo account, 500만원 each. */
export function PaperStrategyComparison({ comparison }: { comparison: PaperComparison }) {
  const rows = KEYS.map((key) => comparison.strategies.find((row) => row.key === key)).filter((row): row is PaperComparisonRow => Boolean(row))
  const best = (day: PaperComparison['daily'][number]) => {
    const values = KEYS.map((key) => day[key])
    const top = Math.max(...values)
    return values.filter((value) => value === top).length === 1 && top !== 0 ? KEYS[values.indexOf(top)] : null
  }
  return <section className="research-panel paper-comparison" aria-label="3전략 실전 비교">
    <div className="research-panel-heading"><div><h2>3전략 실전 비교</h2>
      <p>DB 모의계좌 한 곳에서 base·base2·전환매수를 각각 하루 500만원 한도로 매매합니다(총 {won(comparison.budgetTotal)}). base3는 base2 몫과 전환매수 몫의 합입니다.</p></div>
      <span>{comparison.since ? `${dayLabel(comparison.since)}부터` : '오늘부터'} · 실현손익 기준</span></div>
    <div className="paper-comparison-grid">{rows.map((row) => <StrategyCard key={row.key} row={row} legs={comparison.legs} />)}</div>
    <h3 className="paper-comparison-subheading">만기일별 실현손익</h3>
    {comparison.daily.length > 0 ? <div className="research-table-scroll"><table className="research-table paper-comparison-table"><thead><tr><th>만기일</th><th>base</th><th>base2</th><th>base3 (base2 + 전환매수)</th><th>전환매수 몫</th></tr></thead><tbody>
      {comparison.daily.map((day) => {
        const top = best(day)
        return <tr key={day.date}><td>{dayLabel(day.date)}</td>
          {KEYS.map((key) => <td key={key} className={top === key ? 'paper-comparison-best' : undefined}><span className={tone(day[key])}>{signed(day[key])}</span>{key !== 'base3' && !day.traded[key] && <small>매매 없음</small>}{top === key && <small>그날 1위</small>}</td>)}
          <td><span className={tone(day.reversal)}>{signed(day.reversal)}</span>{!day.traded.reversal && <small>매매 없음</small>}</td></tr>
      })}
      <tr className="paper-comparison-total"><td>합계</td>{KEYS.map((key) => { const row = rows.find((item) => item.key === key); return <td key={key}><span className={tone(row?.totalPnl ?? 0)}>{signed(row?.totalPnl ?? 0)}</span></td> })}
        <td><span className={tone(comparison.legs.find((leg) => leg.key === 'reversal')?.totalPnl ?? 0)}>{signed(comparison.legs.find((leg) => leg.key === 'reversal')?.totalPnl ?? 0)}</span></td></tr>
    </tbody></table></div> : <p className="research-empty">아직 비교 기간의 체결 기록이 없습니다. 다음 만기일부터 전략별 손익이 쌓입니다.</p>}
    <p className="research-method-note">손익은 증권사 조회로 확인한 매도·만기 결제 체결 기준이며, 아직 보유 중인 계약의 평가손익은 넣지 않습니다. 계약당 편도 500원 비용을 반영합니다. base2 거래는 base2와 base3 양쪽에 같은 금액으로 들어갑니다.</p>
  </section>
}
