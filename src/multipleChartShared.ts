// Helpers shared by the multiple-chart page and the selected-contracts page.
import type { MaPeriod } from './components/OptionChart'
import type { S1ChartPair, StrategyTradeRecord } from './types'

export function formatDate(value: string) {
  if (value.length !== 8) return value
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}

export function formatMinute(minute: number | null) {
  if (minute == null) return '—'
  const text = String(minute).padStart(4, '0')
  return `${text.slice(0, 2)}:${text.slice(2)}`
}

export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

export interface ContractFills {
  p0: number | null
  buyPrices: number[]
  opposite: S1ChartPair | null
  records: StrategyTradeRecord[]
  pnl: number
}

export const DEFAULT_MAS: MaPeriod[] = [5, 20, 60, 120]

export function formatPnl(pnl: number) {
  return (pnl > 0 ? '+' : '') + pnl.toLocaleString('ko-KR') + '원'
}

export function contractKey(date: string, code: string) {
  return date + ':' + code.replace(/^KR4/, '')
}
