import { useId, useMemo, useState } from 'react'
import type { ExpiryPeriod } from '../types'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function monthKey(date: Date) {
  return date.toISOString().slice(0, 7).replace('-', '')
}

function formatDay(day: string) {
  return `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`
}

export function ExpiryDateFilter({
  value,
  dates,
  latestDate,
  year,
  onChange,
}: {
  value: ExpiryPeriod | null
  dates?: string[]
  latestDate?: string
  year: string
  onChange: (period: ExpiryPeriod | null) => void
}) {
  const headingId = useId()
  const [draft, setDraft] = useState<ExpiryPeriod>(() => value ?? { from: '', to: '' })
  const [selectingEnd, setSelectingEnd] = useState(false)
  const [error, setError] = useState('')
  const [viewMonth, setViewMonth] = useState('')
  const availableDates = useMemo(() => dates ? new Set(dates) : null, [dates])
  const yearLatest = year === 'ALL' ? dates?.at(-1) : dates?.filter((day) => day.startsWith(year)).at(-1)
  const month = viewMonth || (value?.to ?? yearLatest ?? latestDate)?.slice(0, 6)
    || (year === 'ALL' ? monthKey(new Date()) : year + '12')
  const viewedYear = Number(month.slice(0, 4))
  const monthIndex = Number(month.slice(4, 6)) - 1
  const firstWeekday = new Date(Date.UTC(viewedYear, monthIndex, 1)).getUTCDay()
  const dayCount = new Date(Date.UTC(viewedYear, monthIndex + 1, 0)).getUTCDate()
  const earliestMonth = dates?.[0]?.slice(0, 6)
  const latestMonth = dates?.at(-1)?.slice(0, 6)

  function applyPeriod(period: ExpiryPeriod) {
    if (!/^\d{8}$/.test(period.from) || !/^\d{8}$/.test(period.to)) {
      setError('시작일과 종료일을 입력하세요.')
      return
    }
    if (period.from > period.to) {
      setError('종료일은 시작일과 같거나 늦어야 합니다.')
      return
    }
    setError('')
    setSelectingEnd(false)
    onChange(period)
  }

  function chooseCalendarDate(day: string) {
    setError('')
    if (!selectingEnd || !draft.from) {
      setDraft({ from: day, to: '' })
      setSelectingEnd(true)
      return
    }
    const period = draft.from <= day ? { from: draft.from, to: day } : { from: day, to: draft.from }
    setDraft(period)
    applyPeriod(period)
  }

  function editDate(bound: keyof ExpiryPeriod, date: string) {
    const day = date.replaceAll('-', '')
    setDraft({ ...draft, [bound]: day })
    setSelectingEnd(bound === 'from' && Boolean(day) && !draft.to)
    setError('')
    if (/^\d{8}$/.test(day)) setViewMonth(day.slice(0, 6))
  }

  return <section className="multiple-expiry-filter" aria-labelledby={headingId}>
    <div className="multiple-expiry-heading">
      <h2 id={headingId}>만기일 기간 설정</h2>
      {!value && <span>전체 만기일</span>}
    </div>
    <form className="multiple-period-fields" onSubmit={(event) => { event.preventDefault(); applyPeriod(draft) }}>
      <label>
        시작일
        <input type="date" value={draft.from ? formatDay(draft.from) : ''} onChange={(event) => editDate('from', event.target.value)} />
      </label>
      <label>
        종료일
        <input type="date" value={draft.to ? formatDay(draft.to) : ''} onChange={(event) => editDate('to', event.target.value)} />
      </label>
      <div className="multiple-period-actions">
        <button type="submit" className="multiple-period-apply" disabled={!draft.from || !draft.to}>기간 적용</button>
        {(value || draft.from || draft.to) && <button type="button" className="multiple-expiry-clear" onClick={() => {
          setDraft({ from: '', to: '' })
          setSelectingEnd(false)
          setError('')
          onChange(null)
        }}>기간 해제</button>}
        <small aria-live="polite">{selectingEnd ? '종료일을 선택하세요.' : '달력에서 날짜 두 개를 선택하세요.'}</small>
      </div>
      {error && <small className="multiple-period-error" role="alert">{error}</small>}
    </form>
    <div className="multiple-expiry-calendar">
      <div className="multiple-calendar-head">
        <button type="button" aria-label="이전 달" disabled={!!earliestMonth && month <= earliestMonth}
          onClick={() => setViewMonth(monthKey(new Date(Date.UTC(viewedYear, monthIndex - 1, 1))))}>‹</button>
        <strong aria-live="polite">{viewedYear}년 {monthIndex + 1}월</strong>
        <button type="button" aria-label="다음 달" disabled={!!latestMonth && month >= latestMonth}
          onClick={() => setViewMonth(monthKey(new Date(Date.UTC(viewedYear, monthIndex + 1, 1))))}>›</button>
      </div>
      <div className="multiple-calendar-days">
        {WEEKDAYS.map((weekday) => <span key={weekday}>{weekday}</span>)}
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
        {Array.from({ length: dayCount }, (_, index) => {
          const day = month + String(index + 1).padStart(2, '0')
          const boundary = day === draft.from || day === draft.to
          const interior = day > draft.from && day < draft.to
          return <button type="button" key={day} aria-label={formatDay(day)} aria-pressed={boundary}
            className={`${availableDates?.has(day) ? 'has-expiry' : ''} ${interior ? 'is-in-period' : ''}`}
            onClick={() => chooseCalendarDate(day)}
          >{index + 1}</button>
        })}
      </div>
    </div>
  </section>
}
