import type { PaperComparison, PaperComparisonRow } from '../api'

const won = (value: number) => `${Math.round(value).toLocaleString('ko-KR')}원`
const signed = (value: number) => `${value > 0 ? '+' : ''}${won(value)}`
const tone = (value: number) => value > 0 ? 'pnl-positive' : value < 0 ? 'pnl-negative' : undefined
const dayLabel = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
const KEYS = ['base', 'base2', 'base3', 'base4'] as const
/** base3's own legs, each with its own daily budget (backend books.py). */
const BASE3_PARTS = [
  { key: 'initial', label: '최초 매수' },
  { key: 'recross', label: '재돌파 추가' },
  { key: 'reversal', label: '전환매수' },
] as const
/** base4: its 15-tranche ladder leg and base3's reversal leg, shared (the package's reversal orders are base3's). */
const BASE4_PARTS = [
  { key: 'ladder', label: '최초·분할·전환 추가' },
  { key: 'reversal', label: '전환매수(base3와 공유)' },
] as const
const PARTS: Record<string, readonly { key: string; label: string }[]> = { base3: BASE3_PARTS, base4: BASE4_PARTS }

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
    {PARTS[row.key] && <p className="paper-comparison-parts">{PARTS[row.key].map(({ key, label }, index) => {
      const leg = part(key)
      return <span key={key}>{index > 0 && ' + '}{label} <b className={tone(leg?.totalPnl ?? 0)}>{signed(leg?.totalPnl ?? 0)}</b>
        <small> (오늘 {won(leg?.budgetUsedToday ?? 0)} / {won(leg?.budget ?? 0)})</small></span>
    })}</p>}
  </article>
}

/** S1-CMP: base 500만원, base2 500만원, base3 1,000만원 (initial 380 + re-cross 120 + reversal 500) and base4 (ladder 500 +
 * the same reversal leg) in one DB demo account: 2,500만원 a day. */
export function PaperStrategyComparison({ comparison }: { comparison: PaperComparison }) {
  const rows = KEYS.map((key) => comparison.strategies.find((row) => row.key === key)).filter((row): row is PaperComparisonRow => Boolean(row))
  const best = (day: PaperComparison['daily'][number]) => {
    const values = KEYS.map((key) => day[key])
    const top = Math.max(...values)
    return values.filter((value) => value === top).length === 1 && top !== 0 ? KEYS[values.indexOf(top)] : null
  }
  const legTotal = (key: string) => comparison.legs.find((leg) => leg.key === key)?.totalPnl ?? 0
  return <section className="research-panel paper-comparison" aria-label="4전략 실전 비교">
    <div className="research-panel-heading"><div><h2>4전략 실전 비교</h2>
      <p>DB 모의계좌 한 곳에서 네 전략을 각자 따로 매매합니다(총 {won(comparison.budgetTotal)}). base 하루 500만원, base2 하루 500만원, base3 하루 1,000만원(최초 매수 380만원 + 같은 종목 재돌파 추가매수 120만원 + 전환매수 500만원), base4 하루 500만원(15몫: 최초 매수 + 7%씩 하락 분할매수 + 하루 한 번 전환 추가매수)이며, 전략끼리 주문을 나누지 않습니다. 다만 base4 패키지의 전환매수 주문은 base3와 똑같아, 같은 전환매수 체결을 base3·base4 양쪽 손익에 넣고 한 번만 주문합니다.</p></div>
      <span>{comparison.since ? `${dayLabel(comparison.since)}부터` : '오늘부터'} · 실현손익 기준</span></div>
    <div className="paper-comparison-grid">{rows.map((row) => <StrategyCard key={row.key} row={row} legs={comparison.legs} />)}</div>
    <h3 className="paper-comparison-subheading">만기일별 실현손익</h3>
    {comparison.daily.length > 0 ? <div className="research-table-scroll"><table className="research-table paper-comparison-table"><thead><tr><th>만기일</th><th>base</th><th>base2</th><th>base3 합계</th><th>base4 합계</th>{BASE3_PARTS.map(({ key, label }) => <th key={key}>base3 {label}</th>)}<th>base4 {BASE4_PARTS[0].label}</th></tr></thead><tbody>
      {comparison.daily.map((day) => {
        const top = best(day)
        const traded = (key: typeof KEYS[number]) => key === 'base3' || key === 'base4' ? PARTS[key].some((part) => day.traded[part.key as keyof typeof day.traded]) : day.traded[key]
        return <tr key={day.date}><td>{dayLabel(day.date)}</td>
          {KEYS.map((key) => <td key={key} className={top === key ? 'paper-comparison-best' : undefined}><span className={tone(day[key])}>{signed(day[key])}</span>{!traded(key) && <small>매매 없음</small>}{top === key && <small>그날 1위</small>}</td>)}
          {[...BASE3_PARTS, BASE4_PARTS[0]].map(({ key }) => <td key={key}><span className={tone(day[key] ?? 0)}>{signed(day[key] ?? 0)}</span>{!day.traded[key] && <small>매매 없음</small>}</td>)}</tr>
      })}
      <tr className="paper-comparison-total"><td>합계</td>{KEYS.map((key) => { const row = rows.find((item) => item.key === key); return <td key={key}><span className={tone(row?.totalPnl ?? 0)}>{signed(row?.totalPnl ?? 0)}</span></td> })}
        {[...BASE3_PARTS, BASE4_PARTS[0]].map(({ key }) => <td key={key}><span className={tone(legTotal(key))}>{signed(legTotal(key))}</span></td>)}</tr>
    </tbody></table></div> : <p className="research-empty">아직 비교 기간의 체결 기록이 없습니다. 다음 만기일부터 전략별 손익이 쌓입니다.</p>}
    <p className="research-method-note">손익은 증권사 조회로 확인한 매도·만기 결제 체결 기준이며, 아직 보유 중인 계약의 평가손익은 넣지 않습니다. 계약당 편도 500원 비용을 반영합니다. base3 재돌파 추가분은 최초 매수분과 합친 평균가로 청산하고, 손익은 추가분 몫만 따로 셉니다. base4의 최초·분할·전환 추가분은 한 종목 평균가로 함께 청산합니다. base4의 전환 추가매수 신호는 패키지에 계산식이 없어 재구성한 신호(스토캐스틱·MACD 골든크로스, 패키지 85일 중 72일 재현)를 씁니다.</p>
  </section>
}
