import {
  createChartEx,
  defaultHorzScaleBehavior,
  type DeepPartial,
  type IChartApi,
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
    return this.expiryDate ? EXPIRY_WEIGHT as TickMarkWeightValue : super.maxTickMarkWeight(marks)
  }

}

export function createExpiryChart(
  container: HTMLElement,
  options: DeepPartial<TimeChartOptions>,
  expiryDate?: string,
): IChartApi {
  // Extends the standard Time behavior, so this has the same time-chart API.
  return createChartEx(container, new ExpiryTimeScale(expiryDate), options) as IChartApi
}
