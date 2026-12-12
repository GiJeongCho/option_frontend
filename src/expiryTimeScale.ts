import {
  createChartEx,
  defaultHorzScaleBehavior,
  type DeepPartial,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type ISeriesPrimitive,
  type Mutable,
  type TickMarkWeightValue,
  type Time,
  type TimeChartOptions,
  type TimeMark,
  type TimeScalePoint,
} from 'lightweight-charts'

const dateFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})
const EXPIRY_WEIGHT = 100
const DefaultTimeScale = defaultHorzScaleBehavior()

function dateKey(time: Time) {
  if (typeof time === 'number') return dateFormatter.format(new Date(time * 1000)).replaceAll('-', '')
  if (typeof time === 'string') return time.replaceAll('-', '')
  return `${time.year}${String(time.month).padStart(2, '0')}${String(time.day).padStart(2, '0')}`
}

// Keep the expiry date label visible and make all expiry-session ticks bold.
class ExpiryTimeScale extends DefaultTimeScale {
  private readonly expiryDate: string | undefined
  private visibleMarks: readonly TimeMark[] = []

  constructor(expiryDate?: string) {
    super()
    this.expiryDate = expiryDate
  }

  override fillWeightsForPoints(points: readonly Mutable<TimeScalePoint>[], startIndex: number) {
    super.fillWeightsForPoints(points, startIndex)
    if (!this.expiryDate) return
    let previousDate = startIndex > 0 ? dateKey(points[startIndex - 1].originalTime as Time) : null
    for (let index = startIndex; index < points.length; index++) {
      const point = points[index]
      if (index === 0) point.timeWeight = Math.max(point.timeWeight, 50) as TickMarkWeightValue
      const date = dateKey(point.originalTime as Time)
      if (date === this.expiryDate) {
        const bonus = previousDate === date ? EXPIRY_WEIGHT : 2 * EXPIRY_WEIGHT
        point.timeWeight = (point.timeWeight + bonus) as TickMarkWeightValue
      }
      previousDate = date
    }
  }

  override maxTickMarkWeight(marks: TimeMark[]): TickMarkWeightValue {
    this.visibleMarks = marks
    return this.expiryDate ? EXPIRY_WEIGHT as TickMarkWeightValue : super.maxTickMarkWeight(marks)
  }

  expiryLabels(): ISeriesPrimitive<Time> {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const { fontSize, fontFamily } = this.options().layout
          // Match Lightweight Charts' time-axis text placement when redrawing the bold labels.
          const y = 6 + 0.75 * fontSize
          context.font = `bold ${fontSize}px ${fontFamily}`
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillStyle = '#000000'
          for (const mark of this.visibleMarks) {
            if (mark.weight < EXPIRY_WEIGHT) continue
            let x = mark.coord
            if (mark.needAlignCoordinate) {
              const width = context.measureText(mark.label).width
              const left = Math.floor(x - width / 2) + 0.5
              x += Math.max(0, -left) - Math.max(0, left + width - mediaSize.width)
            }
            context.fillText(mark.label, x, y)
          }
        })
      },
    }
    const views = [{ renderer: () => renderer }]
    return { timeAxisPaneViews: () => views }
  }
}

export function createExpiryChart(
  container: HTMLElement,
  options: DeepPartial<TimeChartOptions>,
  expiryDate?: string,
) {
  const timeScale = new ExpiryTimeScale(expiryDate)
  // Extends the standard Time behavior, so this has the same time-chart API.
  const chart = createChartEx(container, timeScale, options) as IChartApi
  return { chart, expiryLabels: timeScale.expiryLabels() }
}
