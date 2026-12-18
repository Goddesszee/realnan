import type { CSSProperties } from 'react'

/** Typography shared by every home dashboard section. Inter is loaded in index.html. */
export const F = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
export const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

/** Financial figures always use tabular numerals so digits line up. */
export const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums' }

/** The balance card is NAN midnight black in both themes. */
export const HERO = {
  bg: '#090B10',
  graphite: '#171B24',
  border: 'rgba(255,255,255,0.08)',
  text: '#FFFFFF',
  t2: '#929BAA',
  chipBd: 'rgba(255,255,255,0.12)',
} as const

export const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
