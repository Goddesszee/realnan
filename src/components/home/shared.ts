import type { CSSProperties } from 'react'

/** Typography shared by every home dashboard section. Inter is loaded in index.html. */
export const F = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
export const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

/** Financial figures always use tabular numerals so digits line up. */
export const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums' }

/** The hero balance card is NAN black in both themes. */
export const HERO = {
  bg: '#05070B',
  border: 'rgba(255,255,255,0.08)',
  text: '#FFFFFF',
  t2: 'rgba(255,255,255,0.64)',
  t3: 'rgba(255,255,255,0.46)',
  chip: 'rgba(255,255,255,0.09)',
  chipBd: 'rgba(255,255,255,0.14)',
  hairline: 'rgba(255,255,255,0.09)',
} as const

export const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
