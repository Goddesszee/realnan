import type { CSSProperties } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'

/** Typography shared by every home dashboard section. Inter is loaded in index.html. */
export const F = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
export const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

/** Financial figures always use tabular numerals so digits line up. */
export const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums' }

export const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

/** Spacing scale (px) and corner radii used across the dashboard. */
export const SP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const
export const R = { card: 20, control: 12, pill: 999 } as const

/** Vertical rhythm between top-level dashboard sections. */
export const SECTION_GAP = 24

/** Section title typography (medium weight, consistent everywhere). */
export const sectionTitle: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3 }

/** Narrow currency symbol for an ISO code ("£" for GBP), or "" when the runtime has none. */
export function currencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency')
    return part && part.value !== code ? part.value : ''
  } catch { return '' }
}

/** The standard white dashboard card. */
export const cardBox = (C: NanTheme): CSSProperties => ({
  background: C.surf, border: C.isDark ? `1px solid ${C.bdr}` : 'none', borderRadius: R.card, padding: 16, marginBottom: 12,
  boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)', fontFamily: F, boxSizing: 'border-box',
})
