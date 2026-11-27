import type { IChartApi, MouseEventParams, Time } from 'lightweight-charts'
import type { OptionBar } from './types'

const dateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const price = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
const volume = new Intl.NumberFormat('ko-KR')

// An overlay avoids React renders on pointer movement and leaves the viewport alone.
// The lookup contains actual displayed candles only, including their gap adjustment.
export function attachCandleTooltip(
  chart: IChartApi,
  container: HTMLElement,
  barsByTime: () => ReadonlyMap<number, OptionBar>,
) {
  const tooltip = document.createElement('div')
  tooltip.className = 'candle-tooltip'
  tooltip.setAttribute('role', 'tooltip')
  tooltip.hidden = true
  const heading = document.createElement('strong')
  tooltip.append(heading)
  const values = document.createElement('dl')
  const fields = [
    ['open', '시가'], ['high', '고가'], ['low', '저가'], ['close', '종가'], ['volume', '거래량'],
  ] as const
  const cells = new Map<string, HTMLElement>()
  for (const [key, label] of fields) {
    const term = document.createElement('dt')
    term.textContent = label
    const cell = document.createElement('dd')
    cell.dataset.field = key
    values.append(term, cell)
    cells.set(key, cell)
  }
  tooltip.append(values)
  container.append(tooltip)

  const hide = () => { tooltip.hidden = true }
  const move = (event: MouseEventParams<Time>) => {
    const point = event.point
    const bar = typeof event.time === 'number' ? barsByTime().get(event.time) : undefined
    if (!bar || !point || point.x < 0 || point.y < 0 ||
        point.x > container.clientWidth || point.y > container.clientHeight) {
      hide()
      return
    }
    heading.textContent = dateTime.format(new Date(bar.time * 1000))
    for (const [key] of fields) {
      cells.get(key)!.textContent = key === 'volume' ? volume.format(bar[key]) : price.format(bar[key])
    }
    tooltip.dataset.direction = bar.close >= bar.open ? 'up' : 'down'
    tooltip.hidden = false
    const gap = 14
    const width = tooltip.offsetWidth
    const height = tooltip.offsetHeight
    const left = point.x + gap + width <= container.clientWidth ? point.x + gap : point.x - gap - width
    const top = point.y + gap + height <= container.clientHeight ? point.y + gap : point.y - gap - height
    tooltip.style.left = `${Math.max(8, Math.min(left, container.clientWidth - width - 8))}px`
    tooltip.style.top = `${Math.max(8, Math.min(top, container.clientHeight - height - 8))}px`
  }
  chart.subscribeCrosshairMove(move)
  container.addEventListener('mouseleave', hide)
  return () => {
    chart.unsubscribeCrosshairMove(move)
    container.removeEventListener('mouseleave', hide)
    tooltip.remove()
  }
}
