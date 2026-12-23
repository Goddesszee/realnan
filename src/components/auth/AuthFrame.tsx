/**
 * AuthFrame - the shared page for every sign-in screen: Nαn logo on the left, language chip on the right,
 * content in the middle. Matches the landing page (blue accent, big heavy headings, 52px rounded buttons).
 */
import React from 'react'
import { openLanguagePicker, currentLanguageLabel } from '../../lib/language-picker'
import { Wordmark } from '../Wordmark'

export const F = "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif"
export const BLUE = 'var(--nan-blue)'
// The sign-in card is always light with the Nαn blue, the same as the landing page, whatever theme the app is in.
export const TEXT = '#1A1A2E'
export const TEXT2 = '#5B6475'
export const TEXT3 = '#8A92A3'
export const SURFACE = '#FFFFFF'
export const BORDER = '#D9DEE8'

/** Re-points the app's colour variables to the light set, so the Circle email and Google screens inside the card match it. */
const LIGHT_VARS = {
  '--nan-text': TEXT, '--nan-text2': TEXT2, '--nan-text3': TEXT3, '--nan-surface': SURFACE, '--nan-surface2': '#F3F5FA',
  '--nan-bg': '#F7F8FC', '--nan-bdr': '#E6EAF1', '--nan-bdr2': BORDER, '--nan-border': '#E6EAF1', '--nan-border-2': BORDER,
} as React.CSSProperties

/** The same blue tile and white mark the landing page uses. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <div aria-label="Nαn" style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), background: BLUE, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg viewBox="0 0 324 480" width={size * 0.43} height={size * 0.6} fill="none" aria-hidden="true">
        <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff" />
        <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff" />
      </svg>
    </div>
  )
}

export const btnPrimary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 52, background: BLUE, color: '#fff', border: 'none', borderRadius: 14,
  fontSize: 16, fontWeight: 700, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, boxShadow: '0 6px 24px rgba(11,79,224,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const btnSecondary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 52, background: SURFACE, color: TEXT, border: `1px solid ${BORDER}`, borderRadius: 14,
  fontSize: 16, fontWeight: 600, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const textLink: React.CSSProperties = {
  background: 'none', border: 'none', color: BLUE, fontSize: 15, fontWeight: 600, fontFamily: F, cursor: 'pointer', padding: '10px 0',
}

export const inputStyle: React.CSSProperties = {
  width: '100%', height: 52, padding: '0 16px', borderRadius: 14, border: `1px solid ${BORDER}`, background: SURFACE,
  color: TEXT, fontSize: 16, fontFamily: F, boxSizing: 'border-box', outline: 'none',
}

/** Centered heading for the card: the logo comes from AuthFrame, so this is just the title and one line of help. */
export function AuthHeading({ accent, children, sub }: { accent?: React.ReactNode; children: React.ReactNode; sub?: string }) {
  return (
    <div style={{ marginBottom: 22, textAlign: 'center' }}>
      <h1 style={{ fontSize: 'clamp(24px,7vw,30px)', fontWeight: 900, lineHeight: 1.15, letterSpacing: '-0.03em', color: TEXT, margin: 0 }}>
        {children}{accent && <span style={{ color: BLUE }}>{accent}</span>}
      </h1>
      {sub && <p style={{ fontSize: 14.5, color: TEXT2, lineHeight: 1.55, margin: '10px 0 0' }}>{sub}</p>}
    </div>
  )
}

/** Every sign-in screen: a soft page, the language chip at the top, and one rounded card holding the logo and the sign-in details. */
export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      ...LIGHT_VARS,
      minHeight: '100dvh', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
      background: 'linear-gradient(180deg, #F7F8FC 0%, #E8EFFF 100%)', colorScheme: 'light',
      padding: 'max(env(safe-area-inset-top,0px),16px) 20px max(env(safe-area-inset-bottom,0px),20px)', boxSizing: 'border-box',
    }}>
      <div style={{ width: '100%', maxWidth: 420, display: 'flex', justifyContent: 'flex-end' }}>
        <button onClick={openLanguagePicker} aria-label="Language" className="notranslate" translate="no"
          style={{ height: 34, padding: '0 12px', borderRadius: 999, background: SURFACE, border: `1px solid ${BORDER}`, color: TEXT, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: F }}>
          🌐 {currentLanguageLabel()}
        </button>
      </div>
      <div style={{ width: '100%', maxWidth: 420, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '16px 0 24px' }}>
        <div style={{
          background: SURFACE, border: '1px solid #E6EAF1', borderRadius: 24, padding: '28px 22px 22px',
          boxShadow: '0 24px 60px rgba(11,79,224,0.12), 0 2px 8px rgba(9,11,16,0.05)',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            <LogoMark size={56} />
            <Wordmark size={20} color={TEXT} />
          </div>
          {children}
        </div>
      </div>
      <p style={{ fontSize: 11, color: TEXT3, margin: 0, textAlign: 'center' }}>Arc · Circle USDC</p>
    </div>
  )
}
