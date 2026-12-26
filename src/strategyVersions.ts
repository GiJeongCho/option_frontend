// Strategies are grouped by base: 하프컷 리버스_base (S1-v0.x, lot별 익절),
// 하프컷 리버스_base2 (S1-v1.x, 종목 평균가 청산 · backend/new_strategy/12_16) and
// 하프컷 리버스_base3 (S1-v2.5, 최초 380 + 재돌파 120 + 전환매수 500 · backend/new_strategy/base3_12_23) and
// 하프컷 리버스_base4 (S1-v3.5, 기본 500을 15몫 분할매수·전환 추가매수 + 전환매수 500 · backend/new_strategy/base4_transfer_corrected).
export type StrategyVariant = { version: string; multiple: number; base: string; name: string; label: string }
export type StrategyBase = { id: string; name: string; summary: string; variants: StrategyVariant[] }

function variants(id: string, name: string, prefix: string, multiples: number[]): StrategyVariant[] {
  return multiples.map((multiple) => ({ version: `${prefix}${multiple}`, multiple, base: id, name, label: `${name} · ${multiple}배` }))
}

export const STRATEGY_BASES: StrategyBase[] = [
  { id: 'base', name: '하프컷 리버스_base', summary: 'lot별 실제 매수가 기준 익절 · 2~6배',
    variants: variants('base', '하프컷 리버스_base', 'S1-v0.', [2, 3, 4, 5, 6]) },
  { id: 'base2', name: '하프컷 리버스_base2', summary: '종목 평균 체결가 기준 익절·손절 · 2~5배',
    variants: variants('base2', '하프컷 리버스_base2', 'S1-v1.', [2, 3, 4, 5]) },
  { id: 'base3', name: '하프컷 리버스_base3', summary: '최초 매수 380만원 + 같은 종목 재돌파 추가매수 120만원 + 전환매수 500만원 · 5배',
    variants: variants('base3', '하프컷 리버스_base3', 'S1-v2.', [5]) },
  { id: 'base4', name: '하프컷 리버스_base4', summary: '기본 500만원 15몫(첫 몫 + 7%씩 하락 분할매수 + 하루 한 번 전환 추가매수) + 전환매수 500만원 · 5배',
    variants: variants('base4', '하프컷 리버스_base4', 'S1-v3.', [5]) },
]

export const ALL_VARIANTS = STRATEGY_BASES.flatMap((base) => base.variants)
export const MAIN_STRATEGY_NAME = STRATEGY_BASES[0].name
export const MAIN_VARIANTS = STRATEGY_BASES[0].variants

export function variantOf(version: string | null | undefined) {
  return ALL_VARIANTS.find((item) => item.version === version)
}

export function strategyNameOf(version: string | null | undefined) {
  return variantOf(version)?.name ?? MAIN_STRATEGY_NAME
}

export function mainVersionFromHash() {
  const query = window.location.hash.split('?')[1] ?? ''
  const version = new URLSearchParams(query).get('strategy')
  return variantOf(version) ? version! : 'S1-v0.2'
}
