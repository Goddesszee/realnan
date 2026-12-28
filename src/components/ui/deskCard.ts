import type { CSSProperties } from 'react'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import type { NanTheme } from '../../hooks/useNanTheme'

/**
 * On desktop every page sits in one card on the page background (the app shell does it for ordinary pages). The full-area overlays the shell cannot
 * wrap (Add money, Receive, Accounts, History, Services, an order, the Agent Wallet pages) spread this onto their content column so they look the same.
 * On a phone it is empty, so nothing changes there.
 */
export function useDeskCard(C: Pick<NanTheme, 'isDark' | 'surf' | 'bdr'>): CSSProperties {
  const desktop = useIsDesktop()
  if (!desktop) return {}
  return {
    background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.bdr}`, borderRadius: 22, margin: '24px auto', boxSizing: 'border-box',
    boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.04)', maxWidth: 760, padding: '28px 32px',
  }
}
