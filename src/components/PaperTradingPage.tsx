import { useEffect, useState } from 'react'
import { fetchPaperStatus, paperStatusSocketUrl, type PaperStatus } from '../api'
import { MAIN_STRATEGY_NAME } from '../strategyVersions'
import { PaperEntryDecisions } from './PaperEntryDecisions'
import { PaperTrades } from './PaperTrades'

const LABELS: Record<string, string> = {
  stopped: '정지', authenticating: '모의 인증 중', configuration_required: '계좌 설정 대기',
  discovering: '종목·만기 확인 중', warming: '실제 분봉 복구 중', collecting: '시세 수집 중',
  waiting_open: '정규장 관측 대기', running: '모의 전략 실행 중', data_required: '분봉 자료 대기',
  reconciliation_required: '주문·잔고 확인 필요', market_closed: '정규장 종료',
  reconnecting: '재연결 중', waiting: '연결 대기', paused: '신규 주문 중지',
  duplicate_worker: '다른 작업자 실행 중', coverage_required: '전체 종목 수신 범위 확인 필요',
  settlement_required: '잔여 포지션·만기결제 확인 필요',
}
const dayLabel = (value: string) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
const RECOVERY_LABELS: Record<string, string> = { waiting: '저장 상태 확인 대기', opening: '관측 구간 준비', backfill: '누락 분봉 보충 중', retrying: '부족 자료 재조회 중', ready: '복구 완료', disconnected: '연결 복구 대기' }
const PREFETCH_LABELS: Record<string, string> = { idle: '시작 전', running: '수집 중', done: '완료', incomplete: '일부 미완료', stopped_for_open: '개장 전 중지' }
const clockLabel = (value: string | null | undefined) => value ? new Date(value).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '없음'
const minuteLabel = (minute: number) => `${String(Math.floor(minute / 100)).padStart(2, '0')}:${String(minute % 100).padStart(2, '0')}`

function PaperLiveChecks({ market }: { market: NonNullable<PaperStatus['marketData']> }) {
  const { websocket: ws, minuteCheck: check, prefetch } = market
  if (!ws && !check && !prefetch) return null
  return <section className="research-panel"><div className="research-panel-heading"><h2>실시간 분봉 검증·REST 절감</h2><span>현재 작업자 기준</span></div><ul className="paper-readiness">
    {ws && <li>WebSocket 구독 <strong>{ws.subscribed}종목</strong> · 재연결 {ws.reconnects}회 (최근 끊김 {clockLabel(ws.lastDisconnectAt)}){(ws.idleReconnects ?? 0) > 0 && <> · 무수신 감지 재접속 <strong>{ws.idleReconnects}회</strong></>}{ws.verifying > 0 && <> · 끊긴 동안 체결 확인 중 <strong>{ws.verifying}종목</strong></>}</li>}
    {check && <li>매 분봉: 틱 누적거래량으로 즉시 확인 · REST 보충 대기 <strong>{check.repairPending}종목</strong></li>}
    {check && <li>REST 교차 대조 {check.auditIntervalSeconds}초마다 1종목 · 대조 {check.checked}회 · 불일치 <strong>{check.mismatches}회</strong>{check.lastMismatch && ` (최근 ${check.lastMismatch.code} ${check.lastMismatch.minutes.map(minuteLabel).join(', ')})`}</li>}
    {prefetch && <li>전일 분봉 야간 선수집{prefetch.previousDate ? ` (${dayLabel(prefetch.previousDate)})` : ''}: {PREFETCH_LABELS[prefetch.phase] ?? prefetch.phase} · {prefetch.processed}/{prefetch.total}종목 · 분봉 있음 {prefetch.ready} · 정규장 거래 없음 {prefetch.empty} · 미완료 {prefetch.incomplete}</li>}
    {market.rest?.waiting !== undefined && <li>REST 대기열 {market.rest.waiting}건 · 주문·취소 → 계좌 → 인증 → 분봉 순서로 처리</li>}
  </ul><p className="research-method-note">시세가 끊겨도 틱 상태를 버리지 않고, 재연결 후 첫 체결의 누적거래량으로 빠진 체결이 있는지 확인합니다. 확인되지 않는 종목만 REST로 보충하며, REST 교차 대조는 신규 매수 판단을 멈추지 않습니다.</p></section>
}

export function PaperTradingPage() {
  const [status, setStatus] = useState<PaperStatus | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let socket: WebSocket | null = null
    const refresh = () => void fetchPaperStatus(controller.signal).then((value) => { setStatus(value); setError('') }).catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message) })
    refresh()
    const interval = setInterval(refresh, 5000)
    socket = new WebSocket(paperStatusSocketUrl())
    socket.onmessage = (event) => { try { setStatus(JSON.parse(event.data) as PaperStatus); setError('') } catch { /* next status recovers */ } }
    // GET polling remains available during the status socket's reconnection.
    return () => { controller.abort(); clearInterval(interval); socket?.close() }
  }, [])
  return <div className="research-page">
    <header className="research-page-heading"><div><p className="research-kicker">KIS PAPER TRADING</p><h1>모의투자 운영 현황</h1><p>한국투자증권 모의계좌 · 백엔드와 함께 시작하는 독립 작업자</p></div><span className="research-status">모의 전용</span></header>
    {error && <div className="research-error" role="alert">{error}</div>}
    {!status && !error && <p className="research-loading">모의투자 상태를 불러오는 중입니다…</p>}
    {status && <>
      <section className="research-strategy-heading"><div><span className="research-code">{status.strategy}</span><h2>{MAIN_STRATEGY_NAME} · {status.targetMultiple}배</h2><p>{LABELS[status.status] ?? status.status} · {status.reason}</p></div><div className="research-strategy-facts"><span>모의 인증<b>{status.authenticated ? '확인됨' : '대기'}</b></span><span>브로커 WebSocket<b>{status.websocket === 'connected' ? '연결됨' : '대기'}</b></span><span>자동 시작<b>{status.autoStart ? '사용' : '꺼짐'}</b></span></div></section>
      <section className="research-metrics"><article><small>모의 주문 접수 요청</small><strong>{status.statistics.orders}건</strong><span>접수와 체결은 구별합니다.</span></article><article><small>실제 확인 매수 체결</small><strong>{status.statistics.filledQuantity}계약</strong><span>브로커 체결 내역 기준</span></article><article><small>남은 보유 수량</small><strong>{status.statistics.openQuantity}계약</strong><span>로컬 원장과 계좌 대조</span></article><article><small>실현손익</small><strong>{status.statistics.realizedPnl.toLocaleString('ko-KR')}원</strong><span>왕복 계약당 1,000원 반영</span></article></section>
      <PaperTrades status={status} />
      <PaperEntryDecisions status={status} />
      {status.marketData && <section className="research-panel paper-api-status"><div className="research-panel-heading"><h2>가격 수신·API 요청 현황</h2><span>현재 작업자 기준</span></div><ul className="paper-readiness"><li>실시간 가격: <strong>WebSocket</strong> · {status.websocket === 'connected' ? '연결됨' : '연결 대기'} · 최근 수신 {status.lastTickAt ? new Date(status.lastTickAt).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '없음'}</li><li>전일 분봉·누락 구간·주문/잔고: REST 조회</li>{status.marketData.rest && <><li>최근 60초 REST 요청: <strong>{status.marketData.rest.requestsLast60s}건</strong> · 최소 요청 간격 {status.marketData.rest.minimumIntervalSeconds}초</li><li>증권사 유량 제한 응답: <strong>{status.marketData.rest.rateLimitResponses}회</strong>{status.marketData.rest.lastRateLimitAt && ` · 최근 ${new Date(status.marketData.rest.lastRateLimitAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })}`}</li></>}</ul><p className="research-method-note">위 횟수는 현재 백엔드가 실제로 보낸 증권사 REST 요청입니다. 로그의 반복 횟수나 화면의 5초 갱신 횟수와 구분합니다. 같은 앱키를 사용하는 다른 프로그램의 요청은 포함하지 않습니다.</p></section>}
      {status.marketData && <PaperLiveChecks market={status.marketData} />}
      <section className="research-panel"><div className="research-panel-heading"><h2>연결·데이터 준비</h2><span>{status.progress.current} / {status.progress.total} 종목</span></div><ul className="paper-readiness"><li>모의계좌 설정: {status.accountConfigured ? '확인됨' : '키 파일의 imitation_cano 필요'}</li><li>체결통보 HTS ID: {status.htsConfigured ? '확인됨' : '키 파일의 imitation_htsid 필요'}</li><li>최근 실제 시세: {status.lastTickAt ? new Date(status.lastTickAt).toLocaleString('ko-KR') : '아직 수신하지 않았습니다.'}</li>{status.actualExpiry && <li>실제 만기일: <strong>{dayLabel(status.actualExpiry)}</strong> · {status.tradingDate === status.actualExpiry ? '오늘 만기 · 신호와 데이터가 준비되면 주문' : '오늘은 시세 수집 · 신규 매수는 만기일에 실행'}</li>}<li>거래 시간: 09:00부터 정규장만 관측 · 09:11 이후 신호 · 신규 매수 11:00까지</li></ul><p className="research-method-note">현재 버전은 백엔드의 KIS_PAPER_STRATEGY 설정으로 선택합니다. 실제 주문은 현재 호가와 확정된 분봉으로 제출하며, 백테스트의 과거 시가·고가·최종 거래량으로 소급 체결하지 않습니다. 전일 이평 자료나 계좌 대조가 부족하면 신규 매수를 대기합니다.</p></section>
      {status.recovery && <section className="research-panel"><div className="research-panel-heading"><h2>중단 후 복구 상태</h2><span>{status.dataReady ? '매수 자료 준비됨' : '신규 매수 대기'}</span></div><ul className="paper-readiness"><li>진행 상태: {RECOVERY_LABELS[status.recovery.phase] ?? status.recovery.phase}</li><li>갭보정 전일: {status.recovery.previousDate ? dayLabel(status.recovery.previousDate) : '시장 거래일 확인 중'}</li><li>부족·미완료 자료: {status.recovery.missing}종목</li><li>최근 복구 완료: {status.recovery.lastCompletedAt ? new Date(status.recovery.lastCompletedAt).toLocaleString('ko-KR') : '아직 완료하지 않았습니다.'}</li></ul><p className="research-method-note">재실행하면 저장된 주문·체결과 증권사 잔고를 대조하고, 빠진 분봉을 보충해 신호를 다시 확인합니다. 중단 중의 손절이 확인되면 재개 시 실제 가격으로 청산을 요청합니다.</p></section>}
      <section className="research-panel"><div className="research-panel-heading"><h2>최근 운영 기록</h2><span>키·토큰·계좌 원문은 표시하지 않습니다.</span></div>{status.events.length ? <div className="research-table-scroll"><table className="research-table"><thead><tr><th>시각</th><th>상태</th><th>내용</th></tr></thead><tbody>{[...status.events].reverse().map((event, index) => <tr key={`${event.time}-${index}`}><td>{new Date(event.time).toLocaleTimeString('ko-KR')}</td><td>{event.code}</td><td>{event.message}</td></tr>)}</tbody></table></div> : <p className="research-empty">아직 모의 주문·체결 기록이 없습니다.</p>}</section>
    </>}
  </div>
}
