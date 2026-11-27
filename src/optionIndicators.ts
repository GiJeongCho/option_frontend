import type { OptionBar } from './types'

export const P0_START_MINUTE = 900
export const P0_END_MINUTE = 910
export const P0_BAND_LOW = 0.4
export const P0_BAND_HIGH = 1.2

// Search actual bars in time order and inspect open, close, high, then low.
export function findP0Observation(bars: OptionBar[]) {
  for (const bar of bars) {
    if (bar.synthetic) continue
    if (bar.sortKey < P0_START_MINUTE) continue
    if (bar.sortKey > P0_END_MINUTE) break
    for (const [field, label] of [
      ['open', '시가'], ['close', '종가'], ['high', '고가'], ['low', '저가'],
    ] as const) {
      const price = bar[field]
      if (price != null && price >= P0_BAND_LOW && price <= P0_BAND_HIGH) {
        return { price, minute: bar.sortKey, field: label }
      }
    }
  }
  return null
}

// Match the backtest's 09:00~15:19 minute clock. Earlier sessions never seed it.
export function daySessionGrid(bars: OptionBar[], resetAtFirstBar = true): OptionBar[] {
  const actual = bars.filter((bar) => !bar.synthetic && bar.sortKey >= 900 && bar.sortKey <= 1519)
    .sort((a, b) => a.time - b.time)
  if (actual.length === 0) return []
  const first = actual[0]
  const firstMinute = Math.floor(first.sortKey / 100) * 60 + first.sortKey % 100
  const sessionStart = first.time - (firstMinute - 540) * 60
  const byMinute = new Map(actual.map((bar) => [bar.sortKey, bar]))
  const result: OptionBar[] = []
  let previous: OptionBar | undefined
  for (let minute = 540; minute < 920; minute++) {
    const hhmm = Math.floor(minute / 60) * 100 + minute % 60
    const bar = byMinute.get(hhmm)
    if (bar) {
      result.push({ ...bar, indicatorReset: resetAtFirstBar && result.length === 0 && hhmm > 900 })
      previous = bar
    } else if (previous) {
      const label = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
      result.push({
        ...previous,
        time: sessionStart + (minute - 540) * 60,
        label: `${first.label.slice(0, -5)}${label}`,
        sortKey: hhmm,
        open: previous.close, high: previous.close, low: previous.close, close: previous.close,
        volume: 0, synthetic: true, indicatorReset: false,
      })
    }
  }
  return result
}

// Keep today's prices unchanged and align the previous close to today's first open.
export function gapAdjustedPriorDay(
  seriesBars: OptionBar[], currentDate: string, currentFirstOpen: number,
  resetAtFirstBar = true,
): OptionBar[] {
  const dates = seriesBars.map((bar) => bar.tradingDate)
    .filter((date): date is string => !!date && date < currentDate)
  if (dates.length === 0 || currentFirstOpen <= 0) return []
  const priorDate = dates.reduce((a, b) => a > b ? a : b)
  const prior = daySessionGrid(seriesBars.filter((bar) => bar.tradingDate === priorDate), resetAtFirstBar)
  const lastClose = prior.at(-1)?.close
  if (!lastClose || lastClose <= 0) return []
  const factor = currentFirstOpen / lastClose
  return prior.map((bar) => ({
    ...bar,
    open: bar.open * factor, high: bar.high * factor,
    low: bar.low * factor, close: bar.close * factor,
  }))
}

export function movingAverage(bars: OptionBar[], period: number) {
  let sum = 0
  let start = 0
  return bars.flatMap((bar, index) => {
    // A missing opening interval breaks the 120-minute window, just as None does
    // in the backtest. Do not bridge it with earlier-day or 08:45 prices.
    if (bar.indicatorReset) { sum = 0; start = index }
    sum += bar.close
    if (index - start >= period) sum -= bars[index - period].close
    if (index - start < period - 1) return []
    return [{ time: bar.time, value: sum / period }]
  })
}

function findMACross(bars: OptionBar[], adjustedPrior: OptionBar[], signalMinute: number, fastPeriod: 1 | 5, priceEpsilon = 0) {
  const current = daySessionGrid(bars)
  const series = [...adjustedPrior, ...current]
  const values = new Map(movingAverage(series, 120)
    .map((point) => [point.time, point.value]))
  const fastValues = new Map((fastPeriod === 1
    ? series.map((bar) => ({ time: bar.time, value: bar.close }))
    : movingAverage(series, fastPeriod)).map((point) => [point.time, point.value]))
  const epsilon = fastPeriod === 5 ? 1e-9 : priceEpsilon
  for (let i = 1; i < current.length; i++) {
    const bar = current[i]
    if (bar.sortKey < signalMinute || bar.sortKey > 1100 || bar.synthetic) continue
    const previous = current[i - 1]
    const ma = values.get(bar.time)
    const previousMa = values.get(previous.time)
    const fast = fastValues.get(bar.time)
    const previousFast = fastValues.get(previous.time)
    if (ma != null && previousMa != null && fast != null && previousFast != null && previousFast <= previousMa + epsilon && fast > ma + epsilon) {
      const next = Math.floor(bar.sortKey / 100) * 60 + bar.sortKey % 100 + 1
      return { minute: bar.sortKey, close: bar.close, ma5: fastPeriod === 5 ? fast : null, value: ma, orderReadyMinute: Math.floor(next / 60) * 100 + next % 60 }
    }
  }
  return null
}

// Historical price/MA120 records keep their original interpretation.
export function findMA120Cross(bars: OptionBar[], adjustedPrior: OptionBar[], signalMinute: number, priceEpsilon = 0) {
  return findMACross(bars, adjustedPrior, signalMinute, 1, priceEpsilon)
}

export function findMA5MA120Cross(bars: OptionBar[], adjustedPrior: OptionBar[], signalMinute: number) {
  return findMACross(bars, adjustedPrior, signalMinute, 5)
}
