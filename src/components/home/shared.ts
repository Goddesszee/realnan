import type { CSSProperties } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'

/** Typography shared by every home dashboard section. Inter is loaded in index.html. */
export const F = "var(--nan-font)"
export const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

/** The app's type scale (px). Every inline fontSize in the app uses one of these. Same values as the --nan-fs-* tokens. */
export const FS = { micro: 12, label: 13, caption: 14, body: 16, lead: 18, title: 22, h2: 26, h1: 30, big: 34, display: 44 } as const

/** Financial figures always use tabular numerals so digits line up. */
export const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums' }

export const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

/** Spacing scale (px) and corner radii used across the dashboard. */
export const SP = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const
export const R = { card: 20, control: 12, pill: 999 } as const

/** Vertical rhythm between top-level dashboard sections. */
export const SECTION_GAP = 24
/** Breathing room that scales with the screen: tighter on short phones, roomier on tall ones and tablets. */
export const GAP = 'clamp(12px, 2dvh, 18px)'
export const PAD = 'clamp(14px, 4.2vw, 20px)'

/** Section title typography (medium weight, consistent everywhere). */
export const sectionTitle: CSSProperties = { margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3 }

/** Narrow currency symbol for an ISO code ("£" for GBP), or "" when the runtime has none. */
export function currencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency')
    return part && part.value !== code ? part.value : ''
  } catch { return '' }
}

/** Light mode Home: a calm grey page with softly tinted (not stark white) cards. */
export const HOME_BG_LIGHT = '#EFEDEA'
export const HOME_CARD_LIGHT = '#F8F7F5'

/** The standard dashboard card. */
export const cardBox = (C: NanTheme): CSSProperties => ({
  background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, padding: 16, marginBottom: 12,
  boxShadow: 'none', fontFamily: F, boxSizing: 'border-box',
})

/** Mainnet explorers, same set the activity page uses. */
const EXPLORERS: Record<string, string> = {
  arc: 'https://explorer.arc.io', eth: 'https://etherscan.io', base: 'https://basescan.org',
  arbitrum: 'https://arbiscan.io', polygon: 'https://polygonscan.com', avalanche: 'https://snowtrace.io',
  op: 'https://optimistic.etherscan.io', unichain: 'https://uniscan.xyz',
}
export function explorerTxUrl(txHash: string, chain?: string): string {
  return `${EXPLORERS[(chain ?? 'arc').toLowerCase()] ?? EXPLORERS.arc}/tx/${txHash}`
}

/** 0x addresses are shortened; names and handles are left alone. */
export function shortName(v: string): string {
  return /^0x[0-9a-fA-F]{40}$/.test(v) ? `${v.slice(0, 6)}…${v.slice(-4)}` : v
}

/** "US Dollar", "Nigerian Naira"… falls back to the code. */
export function currencyName(code: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? code } catch { return code }
}
