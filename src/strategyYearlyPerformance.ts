export interface YearlyPerformanceDaily {
  date: string
  pnl: number
  tradeDay: boolean
}

export function summarizeStrategyYears(daily: YearlyPerformanceDaily[], initialCash: number) {
  const years = new Map<string, {
    year: string; start: string; end: string; pnl: number
    tradeDays: number; wins: number; losses: number; breakEvenDays: number
  }>()
  for (const row of daily) {
    const year = row.date.slice(0, 4)
    const bucket = years.get(year) ?? {
      year, start: row.date, end: row.date, pnl: 0,
      tradeDays: 0, wins: 0, losses: 0, breakEvenDays: 0,
    }
    bucket.start = row.date < bucket.start ? row.date : bucket.start
    bucket.end = row.date > bucket.end ? row.date : bucket.end
    bucket.pnl += row.pnl
    if (row.tradeDay) {
      bucket.tradeDays++
      if (row.pnl > 0) bucket.wins++
      else if (row.pnl < 0) bucket.losses++
      else bucket.breakEvenDays++
    }
    years.set(year, bucket)
  }
  return [...years.values()].map((year) => ({
    ...year,
    returnPct: initialCash > 0 ? year.pnl / initialCash * 100 : null,
    winRatePct: year.tradeDays > 0 ? year.wins / year.tradeDays * 100 : null,
  })).sort((left, right) => right.year.localeCompare(left.year))
}
