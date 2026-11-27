import { summarizeStrategyYears, type YearlyPerformanceDaily } from '../strategyYearlyPerformance'

interface StrategyPeriodReturnChartProps {
  daily: YearlyPerformanceDaily[]
  initialCash: number
  selectedYear?: string
  onSelectYear?: (year: string) => void
}

/**
 * 단일기간(연도별) 수익률 차트.
 * 전체기간 누적수익률(계좌곡선)과 달리, 각 연도의 손익을 고정 시드 대비 수익률(%)로
 * 독립 측정해 국면(연도)별 편차를 보여준다.
 */
export function StrategyPeriodReturnChart({
  daily,
  initialCash,
  selectedYear = 'ALL',
  onSelectYear,
}: StrategyPeriodReturnChartProps) {
  const periods = summarizeStrategyYears(daily, initialCash)

  if (periods.length === 0) {
    return <div className="period-return-empty">표시할 기간 데이터가 없습니다.</div>
  }

  const maxMagnitude = Math.max(
    1,
    ...periods.map((period) => Math.abs(period.returnPct ?? 0)),
  )
  const totalPnl = periods.reduce((sum, period) => sum + period.pnl, 0)
  const tradeDays = periods.reduce((sum, period) => sum + period.tradeDays, 0)
  const wins = periods.reduce((sum, period) => sum + period.wins, 0)
  const losses = periods.reduce((sum, period) => sum + period.losses, 0)
  const breakEvenDays = periods.reduce((sum, period) => sum + period.breakEvenDays, 0)
  const percent = (value: number | null) => value == null ? '해당 없음'
    : `${value > 0 ? '+' : ''}${value.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
  const money = (value: number) => `${value > 0 ? '+' : ''}${value.toLocaleString('ko-KR')}원`
  const date = (value: string) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`

  return (
    <div className="yearly-performance-scroll" tabIndex={0} role="region" aria-label="연도별 수익률 비교표">
      <table className="yearly-performance-table">
        <thead>
          <tr><th>연도</th><th>연도 수익률</th><th>순손익</th><th>거래일 승률</th><th>수익 / 손실 / 보합</th><th>거래일</th><th>데이터 기간</th></tr>
        </thead>
        <tbody>
          {periods.map((period) => (
            <tr key={period.year} data-year={period.year} className={selectedYear === period.year ? 'is-selected' : ''}>
              <th scope="row">
                {onSelectYear ? <button type="button" aria-pressed={selectedYear === period.year}
                  aria-label={`${period.year}년 상세 거래 보기`} onClick={() => onSelectYear(period.year)}>{period.year}년 보기</button>
                  : `${period.year}년`}
              </th>
              <td className={period.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>
                <div className="yearly-performance-return">
                  <span aria-hidden="true" className={`yearly-performance-bar ${period.pnl >= 0 ? 'is-positive' : 'is-negative'}`}
                    style={{ width: `${Math.abs(period.returnPct ?? 0) / maxMagnitude * 100}%` }} />
                  <strong>{percent(period.returnPct)}</strong>
                </div>
              </td>
              <td className={period.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(period.pnl)}</td>
              <td>{period.winRatePct == null ? '해당 없음' : `${period.winRatePct.toFixed(1)}%`}</td>
              <td>{period.wins} / {period.losses} / {period.breakEvenDays}</td>
              <td>{period.tradeDays}일</td>
              <td className="yearly-performance-dates">{date(period.start)} ~ {date(period.end)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{onSelectYear ? <button type="button" aria-pressed={selectedYear === 'ALL'} onClick={() => onSelectYear('ALL')}>전체기간 보기</button> : '전체기간'}</th>
            <td className={totalPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{percent(initialCash > 0 ? totalPnl / initialCash * 100 : null)}</td>
            <td className={totalPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}>{money(totalPnl)}</td>
            <td>{tradeDays > 0 ? `${(wins / tradeDays * 100).toFixed(1)}%` : '해당 없음'}</td>
            <td>{wins} / {losses} / {breakEvenDays}</td><td>{tradeDays}일</td>
            <td>전체 기록 합계</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
