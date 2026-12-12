export const MAIN_STRATEGY_NAME = '하프컷 리버스_base'

export const MAIN_VARIANTS = [2, 3, 4, 5, 6].map((multiple) => ({
  version: `S1-v0.${multiple}`,
  multiple,
  label: `${MAIN_STRATEGY_NAME} · ${multiple}배`,
}))

export function mainVersionFromHash() {
  const query = window.location.hash.split('?')[1] ?? ''
  const version = new URLSearchParams(query).get('strategy')
  return MAIN_VARIANTS.some((item) => item.version === version) ? version! : 'S1-v0.2'
}
