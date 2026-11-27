import type { OptionBar, StrategyTrade, StrategyTradeRecord } from './types'
import type { OptionChartMarker } from './components/OptionChart'

function minuteLabel(minute: number) {
  return `${String(Math.floor(minute / 100)).padStart(2, '0')}:${String(minute % 100).padStart(2, '0')}`
}

function priceLabel(price: number) {
  return Number(price.toFixed(4)).toString()
}

export function tradeMarkerLabel(trade: StrategyTrade) {
  const branch = trade.side !== 'BUY' ? ''
    : trade.reason === 'PAIR_ENTRY_MA120_CROSS' ? ' 120'
      : trade.reason === 'PAIR_ENTRY_MA5_MA120_CROSS' ? ' MA5→120'
        : trade.reason === 'PAIR_ENTRY_BELOW_P0' ? ' P0' : ''
  return `${trade.side === 'BUY' ? 'B' : 'S'}${trade.stage > 0 ? trade.stage : ''}${branch} ${minuteLabel(trade.minute)} · ${trade.quantity}@${priceLabel(trade.price)}`
}

export function actualTradeBar(bars: OptionBar[], date: string, minute: number) {
  const isoDate = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`
  const time = Date.parse(`${isoDate}T${minuteLabel(minute)}:00+09:00`) / 1000
  return bars.find((bar) => !bar.synthetic && bar.time === time && bar.sortKey === minute)
}

export function buildTradeMarkerDetails(record: StrategyTradeRecord, bars: OptionBar[]) {
  return record.trades.flatMap((trade, index) => {
    if (trade.side !== 'BUY' && trade.side !== 'SELL') return []
    const bar = actualTradeBar(bars, record.date, trade.minute)
    if (!bar) return []
    const id = `${record.id}:${index}`
    return [{ id, trade, marker: {
      id, time: bar.time, side: trade.side, text: tradeMarkerLabel(trade),
    } satisfies OptionChartMarker }]
  })
}

// The cross is a completed close signal, not a purchase. Keep its marker separate.
export function buildMA120SignalMarker(record: StrategyTradeRecord, bars: OptionBar[]): OptionChartMarker | null {
  const firstBuy = record.trades.find((trade) => trade.side === 'BUY')
  const signal = record.pairSignal
  if (!firstBuy || !signal || signal.ma120CrossMinute == null ||
      !['PAIR_ENTRY_MA120_CROSS', 'PAIR_ENTRY_MA5_MA120_CROSS'].includes(firstBuy.reason)) return null
  const bar = actualTradeBar(bars, record.date, signal.ma120CrossMinute)
  if (!bar) return null
  const source = firstBuy.reason === 'PAIR_ENTRY_MA5_MA120_CROSS' ? 'MA5→120' : '120↑'
  return {
    id: `${record.id}:ma120-cross`, time: bar.time, side: 'BUY',
    text: `${source} 확인 ${minuteLabel(signal.ma120CrossMinute)}`,
    color: '#c2410c', shape: 'circle',
  }
}
