const SERIES_COLORS = [
  '#0f766e',
  '#2563eb',
  '#dc2626',
  '#7c3aed',
  '#d97706',
  '#0891b2',
  '#be185d',
  '#4d7c0f',
  '#9333ea',
  '#0369a1',
  '#c2410c',
  '#047857',
  '#1d4ed8',
  '#b91c1c',
  '#6d28d9',
  '#a16207',
  '#0e7490',
  '#9d174d',
  '#3f6212',
  '#7e22ce',
]

export function strategyComparisonColor(version: string) {
  let hash = 0
  for (const character of version) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  }
  return SERIES_COLORS[hash % SERIES_COLORS.length]
}
