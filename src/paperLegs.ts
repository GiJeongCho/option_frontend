/**
 * S1-CMP (DB 모의계좌 3전략 동시 비교): base, base2와 base3의 전환매수 몫을 한 계좌에서 따로 매매한다.
 * base3 = base2 몫 + 전환매수 몫이라, base2 거래는 base2와 base3에 함께 들어간다 (backend books.py).
 */
export type PaperLeg = 'base' | 'base2' | 'reversal'

export const COMPARE_VERSION = 'S1-CMP'

export const LEG_LABELS: Record<PaperLeg, string> = { base: 'base', base2: 'base2 · base3 공유', reversal: 'base3 전환매수' }

/** The version each leg's orders carry; S1-CMP itself marks the worker-wide checks. */
export const VERSION_LEGS: Record<string, PaperLeg> = { 'S1-v0.5': 'base', 'S1-v1.5': 'base2', 'S1-v2.5': 'reversal' }

export const STRATEGY_FILTERS: { key: string; label: string; legs: PaperLeg[] | null }[] = [
  { key: 'all', label: '전체 전략', legs: null },
  { key: 'base', label: 'base', legs: ['base'] },
  { key: 'base2', label: 'base2', legs: ['base2'] },
  { key: 'base3', label: 'base3 (base2 + 전환매수)', legs: ['base2', 'reversal'] },
]

export function legLabel(leg: PaperLeg | null | undefined) {
  return leg ? LEG_LABELS[leg] : '시험 주문'
}

/** A row of `leg` belongs to the chosen filter; rows without a leg (worker-wide notes) show under every filter. */
export function inFilter(filter: string, leg: PaperLeg | null | undefined) {
  const legs = STRATEGY_FILTERS.find((item) => item.key === filter)?.legs
  return !legs || !leg || legs.includes(leg)
}
