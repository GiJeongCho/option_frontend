import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchStrategyTradeRecords } from '../api'
import type { MaPeriod } from './OptionChart'
import type { MultipleChartContract } from '../types'
import { ContractCard, MaLegend, TradePnl } from './MultipleChartsPage'
import {
  contractKey,
  DEFAULT_MAS,
  formatDate,
  formatMinute,
  formatPnl,
  isAbortError,
  type ContractFills,
} from '../multipleChartShared'
import {
  SELECTED_CHART_LISTS,
  SELECTED_CHART_STRATEGY,
  type RecrossChartItem,
  type SelectedChartItem,
  type SelectedChartList,
} from '../selectedChartLists'

type CallPutFilter = 'ALL' | 'CALL' | 'PUT'
type SortOrder = 'rank' | 'date'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

// Strategy records name a September contract `BAFBYWA53`, the raw minute file `KR4BAFBYA535`.
// Both reduce to `BAFBYA53`, so records can be matched to the codes the charts load.
function contractIdentity(code: string) {
  const bare = code.replace(/^KR4/, '')
  if (code.startsWith('KR4') && bare.length === 9) return bare.slice(0, 8)
  if (bare.length === 9 && bare[5] === 'W') return bare.slice(0, 5) + bare.slice(6)
  return bare
}

function weekday(date: string) {
  const day = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))))
  return WEEKDAYS[day.getUTCDay()] ?? ''
}

function isRecross(item: SelectedChartItem): item is RecrossChartItem {
  return 'lowRatio' in item
}

type Fact = { head: string; value: ReactNode }

// The columns a list adds between the contract and its exit; the table and the card share them.
function factsOf(item: SelectedChartItem): Fact[] {
  if (isRecross(item)) {
    return [
      { head: '추가매수 후 평균가', value: item.avgPrice.toFixed(4) },
      { head: '보유 중 최저가', value: item.lowPrice.toFixed(2) },
      // Stored against the unrounded average, so the percentage matches the source table.
      { head: '최저가 / 평균가', value: `${(item.lowRatio * 100).toFixed(2)}%` },
    ]
  }
  return [
    { head: '체결 시각', value: formatMinute(item.fillMinute) },
    { head: '보유 평균가', value: item.avgPrice.toFixed(4) },
    { head: '갭보정 120선', value: item.ma120.toFixed(4) },
    { head: '최종 청산가', value: item.exitPrice.toFixed(4) },
  ]
}

const LIST_NOTES: Record<SelectedChartList['kind'], string> = {
  recross: '평균가 = 최초+재돌파 매수 평균(전환매수 제외) · 최저가 = 첫 매수~청산 사이 실제 분봉 최저가',
  ma120: '120선 문서 표 값 · 보유 평균가 = 1차 체결 직후 평균 · 120선 = 마지막 체결 직전까지 확정된 분봉의 갭보정 120선',
}

function tradeFoot(item: SelectedChartItem) {
  if (item.firstMinute == null) return <span>매매 시각 기록 없음</span>
  return <>
    <span>첫 매수 {formatMinute(item.firstMinute)}</span>
    {isRecross(item)
      ? <span>재돌파 추가매수 {formatMinute(item.recrossMinute)}</span>
      : <span>1차 마지막 체결 {formatMinute(item.fillMinute)}</span>}
    <span>청산 {formatMinute(item.exitMinute)}{item.exit ? ` · ${item.exit}` : ''}</span>
  </>
}

function toContract(item: SelectedChartItem): MultipleChartContract {
  return {
    expiryDate: item.date,
    year: item.date.slice(0, 4),
    code: item.code,
    name: item.name,
    callPut: item.callPut,
    strike: item.strike,
    productKind: weekday(item.date) === '월' ? 'MONDAY' : 'THURSDAY',
    series: item.series ?? '',
    maxMultiple: 0,
    maxMultipleTime: null,
    maxMultipleBase: null,
    maxMultipleBaseTime: null,
    firstEligibleLow: null,
    firstEligibleTime: null,
    base2xTime: null,
    target2xTime: null,
    totalVolume: null,
    s1Pair: item.pair,
  }
}

function anchorOf(listId: string, item: SelectedChartItem) {
  return `selected-${listId}-${item.rank}`
}

export function SelectedChartsPage() {
  const [listId, setListId] = useState(SELECTED_CHART_LISTS[0].id)
  const [callPut, setCallPut] = useState<CallPutFilter>('ALL')
  const [order, setOrder] = useState<SortOrder>('rank')
  const [fullSeries, setFullSeries] = useState(false)
  const [enabledMas, setEnabledMas] = useState<Set<MaPeriod>>(() => new Set(DEFAULT_MAS))
  const [ledger, setLedger] = useState<{ fills: Map<string, ContractFills>; pnlByDate: Map<string, number> } | null>(null)
  const [fillsError, setFillsError] = useState('')
  const list = SELECTED_CHART_LISTS.find((entry) => entry.id === listId) ?? SELECTED_CHART_LISTS[0]

  useEffect(() => {
    // Every code the charts load, keyed by the identity strategy records reduce to.
    const chartCodes = new Map<string, string>()
    for (const entry of SELECTED_CHART_LISTS) {
      for (const item of entry.items) {
        chartCodes.set(`${item.date}:${contractIdentity(item.code)}`, item.code)
        if (item.pair) chartCodes.set(`${item.date}:${contractIdentity(item.pair.code)}`, item.pair.code)
      }
    }
    const controller = new AbortController()
    fetchStrategyTradeRecords(SELECTED_CHART_STRATEGY, false, controller.signal)
      .then(({ records }) => {
        if (controller.signal.aborted) return
        const fills = new Map<string, ContractFills>()
        const pnlByDate = new Map<string, number>()
        for (const record of records) {
          const code = chartCodes.get(`${record.date}:${contractIdentity(record.code)}`) ?? record.code
          const key = contractKey(record.date, code)
          const previous = fills.get(key)
          const prices = record.trades.filter((trade) => trade.side === 'BUY').map((trade) => trade.price)
          pnlByDate.set(record.date, (pnlByDate.get(record.date) ?? 0) + record.pnl)
          // base3 records carry no pair signal; the card falls back to the S1 pair stored with the list.
          fills.set(key, {
            p0: record.pairSignal?.ownP0 ?? previous?.p0 ?? null,
            buyPrices: [...new Set([...(previous?.buyPrices ?? []), ...prices])],
            opposite: null,
            records: [...(previous?.records ?? []), record],
            pnl: (previous?.pnl ?? 0) + record.pnl,
          })
        }
        setLedger({ fills, pnlByDate })
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted && !isAbortError(reason)) {
          setFillsError(`${SELECTED_CHART_STRATEGY} 매수·매도 기록을 불러오지 못했습니다. 차트는 그대로 볼 수 있습니다.`)
        }
      })
    return () => controller.abort()
  }, [])

  const items = useMemo(() => {
    const shown = (list.items as SelectedChartItem[]).filter((item) => callPut === 'ALL' || item.callPut === callPut)
    return order === 'rank' ? shown : [...shown].sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank)
  }, [list, callPut, order])
  const days = new Set(items.map((item) => item.date)).size
  const total = items.reduce((sum, item) => sum + item.pnl, 0)

  function toggleMa(period: MaPeriod) {
    setEnabledMas((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  function jumpTo(item: SelectedChartItem) {
    document.getElementById(anchorOf(list.id, item))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <section className="multiple-charts-page selected-charts-page">
      {fillsError && <div className="error-banner" role="alert">{fillsError}</div>}

      <div className="selected-list-tabs" role="tablist" aria-label="지정 종목 목록">
        {SELECTED_CHART_LISTS.map((entry) => (
          <button
            aria-selected={entry.id === list.id}
            className={entry.id === list.id ? 'active' : ''}
            key={entry.id}
            onClick={() => setListId(entry.id)}
            role="tab"
            type="button"
          >
            <strong>{entry.title} <span className="selected-list-count">{entry.items.length}개</span></strong>
            <small>{entry.description}</small>
          </button>
        ))}
      </div>

      <div className="multiple-controls">
        <div className="control-group">
          <span>방향</span>
          <div className="segmented">
            {(['ALL', 'CALL', 'PUT'] as CallPutFilter[]).map((value) => (
              <button className={callPut === value ? 'active' : ''} key={value} onClick={() => setCallPut(value)} type="button">
                {value === 'ALL' ? '전체' : value}
              </button>
            ))}
          </div>
        </div>
        <div className="control-group">
          <span>정렬</span>
          <div className="segmented">
            <button className={order === 'rank' ? 'active' : ''} onClick={() => setOrder('rank')} type="button">목록 순위</button>
            <button className={order === 'date' ? 'active' : ''} onClick={() => setOrder('date')} type="button">최근 날짜</button>
          </div>
        </div>
      </div>

      <div className="multiple-week-options">
        <label className="gap-toggle">
          <input checked={fullSeries} onChange={(event) => setFullSeries(event.target.checked)} type="checkbox" />
          <span>상장일부터 전체 보기</span>
        </label>
        <small>
          배수별 만기일 차트와 같은 갭보정 차트입니다. 매수·매도 표시는 base3({SELECTED_CHART_STRATEGY}) 백테스트 기록이고,
          순위는 {list.rankBasis}입니다.
          {list.kind === 'ma120' && ' 이동평균선(MA 120 포함)은 상장일부터 이어 붙인 차트 방식이라 문서의 120선과 다릅니다. 문서의 120선은 주황 점선(매매판정 120선: 전일을 당일 첫 시가에 맞춰 붙인 1분 격자)입니다.'}
        </small>
      </div>

      <MaLegend enabledMas={enabledMas} onToggle={toggleMa} />

      <div className="multiple-summary-line">
        <span>
          <strong>{items.length.toLocaleString()}</strong>개 종목 · <strong>{days.toLocaleString()}</strong>개 만기일
        </span>
        <small>{LIST_NOTES[list.kind]}</small>
      </div>
      <div className="multiple-trade-pnl">
        <TradePnl title="목록 순손익 합계" pnl={total} />
        <small>종목별 최종 순손익 합 · 수수료 반영</small>
      </div>

      <div className="selected-index">
        <table>
          <thead>
            <tr>
              <th className="is-text" scope="col">순위</th>
              <th className="is-text" scope="col">날짜</th>
              <th className="is-text" scope="col">종목</th>
              {factsOf(list.items[0]).map((fact) => <th key={fact.head} scope="col">{fact.head}</th>)}
              <th className="is-text" scope="col">청산</th>
              <th scope="col">최종 순손익</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.rank}>
                <td className="is-text">{item.rank}</td>
                <td className="is-text">{formatDate(item.date).slice(5)}({weekday(item.date)})</td>
                <td className="is-text">
                  <button className="selected-index-link" onClick={() => jumpTo(item)} type="button">{item.label}</button>
                </td>
                {factsOf(item).map((fact) => <td key={fact.head}>{fact.value}</td>)}
                <td className="is-text">{item.exit ?? '—'}</td>
                <td className={item.pnl > 0 ? 'profit' : item.pnl < 0 ? 'loss' : ''}>{formatPnl(item.pnl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="multiple-chart-grid">
        {items.map((item) => (
          <ContractCard
            anchorId={anchorOf(list.id, item)}
            contract={toContract(item)}
            dayPnl={ledger?.pnlByDate.get(item.date)}
            details={
              <div className="selected-card-details">
                <span className="selected-card-rank">#{item.rank} {item.label}</span>
                {factsOf(item).map((fact) => <span key={fact.head}>{fact.head} <strong>{fact.value}</strong></span>)}
                <span className={item.pnl > 0 ? 'profit' : 'loss'}>최종 순손익 <strong>{formatPnl(item.pnl)}</strong></span>
                {item.note && <small className="selected-card-note">{item.note}</small>}
              </div>
            }
            decisionMa120={list.kind === 'ma120'}
            enabledMas={enabledMas}
            fillsByContract={ledger?.fills ?? null}
            foot={tradeFoot(item)}
            fullSeries={fullSeries}
            key={`${list.id}:${item.rank}`}
            metric={{ value: `#${item.rank}`, caption: `행사가 ${item.strike}` }}
          />
        ))}
        {items.length === 0 && <div className="multiple-card-placeholder empty">조건에 맞는 종목이 없습니다.</div>}
      </div>
    </section>
  )
}
