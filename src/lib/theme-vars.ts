import type { CSSProperties } from 'react'
import type { NanTheme } from '../hooks/useNanTheme'

/**
 * CSS variables taken from the live theme object. Spread this on a screen's root element so every
 * `var(--nan-...)` inside it (cards, sheets, forms) always matches the colours the screen itself uses,
 * in both light and dark mode, whatever the global stylesheet says.
 */
export function themeVars(C: NanTheme): CSSProperties {
  return {
    '--nan-bg': C.bg, '--nan-surface': C.surf, '--nan-surface2': C.surf2, '--nan-surface3': C.surf3,
    '--nan-bdr': C.bdr, '--nan-bdr2': C.bdr2, '--nan-text': C.text, '--nan-text2': C.t2, '--nan-text3': C.t3,
    '--nan-blue': C.blue, '--nan-blue-dim': C.blueDim,
    // Solid dark buttons flip to light ones in dark mode so they stay visible.
    '--nan-solid-bg': C.isDark ? '#F2F4F8' : '#0B0D12', '--nan-solid-fg': C.isDark ? '#0B0D12' : '#fff',
    colorScheme: C.isDark ? 'dark' : 'light',
  } as CSSProperties
}
