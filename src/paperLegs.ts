/**
 * S1-CMP (DB 모의계좌 4전략 동시 비교): base, base2, base3, base4를 한 계좌에서 각자 따로 매매한다 (backend books.py).
 * base3는 최초 매수(380만원) · 같은 종목 재돌파 추가매수(120만원) · 전환매수(500만원) 세 몫의 합이며 base2와 주문을 나누지 않는다.
 * base4는 분할매수 몫(500만원 15몫: 최초 매수 · 7% 하락 분할매수 · 전환 추가매수)과 base3의 전환매수 몫(공유)의 합이다.
 */
export type PaperLeg = 'base' | 'base2' | 'initial' | 'recross' | 'reversal' | 'ladder'

export const COMPARE_VERSION = 'S1-CMP'

export const LEG_LABELS: Record<PaperLeg, string> = {
  base: 'base', base2: 'base2', initial: 'base3 최초 매수', recross: 'base3 재돌파 추가', reversal: '전환매수(base3·4 공유)',
  ladder: 'base4 분할매수',
}

/** The strategy whose orders carry each version (base3's three legs all carry S1-v2.5); S1-CMP marks the worker-wide checks. */
export const VERSION_STRATEGIES: Record<string, 'base' | 'base2' | 'base3' | 'base4'> = {
  'S1-v0.5': 'base', 'S1-v1.5': 'base2', 'S1-v2.5': 'base3', 'S1-v3.5': 'base4',
}

export const STRATEGY_FILTERS: { key: string; label: string; legs: PaperLeg[] | null }[] = [
  { key: 'all', label: '전체 전략', legs: null },
  { key: 'base', label: 'base', legs: ['base'] },
  { key: 'base2', label: 'base2', legs: ['base2'] },
  { key: 'base3', label: 'base3 (최초 + 재돌파 + 전환매수)', legs: ['initial', 'recross', 'reversal'] },
  { key: 'base4', label: 'base4 (분할매수 + 전환매수 공유)', legs: ['ladder', 'reversal'] },
]

export function legLabel(leg: PaperLeg | null | undefined) {
  return leg ? LEG_LABELS[leg] : '시험 주문'
}

/** A row of `leg` belongs to the chosen filter; rows without a leg (worker-wide notes) show under every filter. */
export function inFilter(filter: string, leg: PaperLeg | null | undefined) {
  const legs = STRATEGY_FILTERS.find((item) => item.key === filter)?.legs
  return !legs || !leg || legs.includes(leg)
}

/** A log record of `version` belongs to the chosen filter; worker-wide checks (S1-CMP) show under every filter. The
 * reversal leg logs S1-v2.5 (reasons REV_*) and is base4's too. */
export function versionInFilter(filter: string, version: string, reason = '') {
  const strategy = VERSION_STRATEGIES[version]
  return filter === 'all' || !strategy || strategy === filter || (filter === 'base4' && reason.startsWith('REV_'))
}
