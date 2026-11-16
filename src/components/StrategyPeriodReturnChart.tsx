interface PeriodReturnDaily {
  date: string
  pnl: number
}

interface StrategyPeriodReturnChartProps {
  daily: PeriodReturnDaily[]
  initialCash: number
}

/**
 * 단일기간(연도별) 수익률 차트.
 * 전체기간 누적수익률(계좌곡선)과 달리, 각 연도의 손익을 고정 시드 대비 수익률(%)로
 * 독립 측정해 국면(연도)별 편차를 보여준다.
 */
export function StrategyPeriodReturnChart({
  daily,
  initialCash,
}: StrategyPeriodReturnChartProps) {
  const seed = initialCash > 0 ? initialCash : 1
  const byYear = new Map<string, { pnl: number; tradeDays: number }>()
  for (const row of daily) {
    const year = row.date.slice(0, 4)
    const bucket = byYear.get(year) ?? { pnl: 0, tradeDays: 0 }
    bucket.pnl += row.pnl
    if (row.pnl !== 0) bucket.tradeDays += 1
    byYear.set(year, bucket)
  }

  const periods = [...byYear.entries()]
    .map(([year, bucket]) => ({
      year,
      pnl: bucket.pnl,
      returnPct: (bucket.pnl / seed) * 100,
    }))
    .sort((left, right) => left.year.localeCompare(right.year))

  if (periods.length === 0) {
    return <div className="period-return-empty">표시할 기간 데이터가 없습니다.</div>
  }

  const maxMagnitude = Math.max(
    1,
    ...periods.map((period) => Math.abs(period.returnPct)),
  )

  return (
    <div className="period-return-chart">
      {periods.map((period) => {
        const ratio = Math.abs(period.returnPct) / maxMagnitude
        const positive = period.returnPct >= 0
        return (
          <div className="period-return-row" key={period.year}>
            <span className="period-return-year">{period.year}</span>
            <div className="period-return-track">
              <div
                className={`period-return-bar ${
                  positive ? 'is-positive' : 'is-negative'
                }`}
                style={{ width: `${Math.max(ratio * 100, 2)}%` }}
              />
            </div>
            <span
              className={`period-return-value ${
                positive ? 'pnl-positive' : 'pnl-negative'
              }`}
            >
              {positive ? '+' : ''}
              {period.returnPct.toLocaleString('ko-KR', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              %
            </span>
          </div>
        )
      })}
    </div>
  )
}
