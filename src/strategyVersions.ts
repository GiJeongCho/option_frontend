export const MAIN_VARIANTS = [2, 3, 4, 5, 6].map((multiple) => ({
  version: `S1-v0.${multiple}`,
  multiple,
  label: `하프컷 리버스_main · ${multiple}배`,
}))

export function mainVersionFromHash() {
  const query = window.location.hash.split('?')[1] ?? ''
  const version = new URLSearchParams(query).get('strategy')
  return MAIN_VARIANTS.some((item) => item.version === version) ? version! : 'S1-v0.2'
}
