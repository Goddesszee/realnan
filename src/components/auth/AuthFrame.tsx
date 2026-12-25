/**
 * AuthFrame - the shared page for every sign-in screen: Nαn logo on the left, language chip on the right,
 * content in the middle. Matches the landing page (blue accent, big heavy headings, 52px rounded buttons).
 */
import React from 'react'
import { ArrowLeft, Globe } from 'lucide-react'
import { NanMark } from '../NanMark'
import { openLanguagePicker, currentLanguageLabel } from '../../lib/language-picker'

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
  width: '100%', height: 48, background: BLUE, color: '#fff', border: 'none', borderRadius: 14,
  fontSize: 15, fontWeight: 600, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, boxShadow: '0 6px 18px rgba(18,89,245,0.30)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const btnSecondary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 48, background: SURFACE, color: TEXT, border: `1px solid ${BORDER}`, borderRadius: 14,
  fontSize: 15, fontWeight: 600, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const textLink: React.CSSProperties = {
  background: 'none', border: 'none', color: BLUE, fontSize: 15, fontWeight: 600, fontFamily: F, cursor: 'pointer', padding: '10px 0',
}

export const inputStyle: React.CSSProperties = {
  width: '100%', height: 48, padding: '0 16px', borderRadius: 14, border: `1px solid ${BORDER}`, background: SURFACE,
  color: TEXT, fontSize: 16, fontFamily: F, boxSizing: 'border-box', outline: 'none',
}

/** Centered heading for the card: the title, then one line of help. */
export function AuthHeading({ accent, children, sub }: { accent?: React.ReactNode; children: React.ReactNode; sub?: string }) {
  return (
    <div style={{ marginBottom: 12, textAlign: 'center' }}>
      <h1 style={{ fontSize: 'clamp(22px,6.4vw,26px)', fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.03em', color: TEXT, margin: 0 }}>
        {children}{accent && <span style={{ color: BLUE }}>{accent}</span>}
      </h1>
      {sub && <p style={{ fontSize: 13.5, color: TEXT2, lineHeight: 1.5, margin: '6px 0 0' }}>{sub}</p>}
    </div>
  )
}

/**
 * Every sign-in screen: one rounded card holding the language chip, the Nαn logo and the sign-in details, centred on a soft page.
 * `onBack` adds a small back arrow at the top left of the card.
 */
export function AuthFrame({ children, onBack }: { children: React.ReactNode; onBack?: () => void }) {
  return (
    <div style={{
      ...LIGHT_VARS,
      height: '100dvh', overflowY: 'auto', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
      background: '#F7F8FC', colorScheme: 'light',
      padding: 'max(env(safe-area-inset-top,0px),16px) 20px max(env(safe-area-inset-bottom,0px),16px)', boxSizing: 'border-box',
    }}>
      <div style={{
        width: '100%', maxWidth: 380, margin: 'auto 0', boxSizing: 'border-box', background: SURFACE, border: '1px solid #E6EAF1', borderRadius: 24, padding: '14px 18px 18px',
        boxShadow: '0 16px 40px rgba(18,89,245,0.10), 0 1px 4px rgba(9,11,16,0.05)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: onBack ? 'space-between' : 'flex-end', minHeight: 34 }}>
          {onBack && (
            <button onClick={onBack} aria-label="Back" style={{ width: 34, height: 34, borderRadius: 17, background: 'none', border: 'none', color: TEXT2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
              <ArrowLeft size={18} />
            </button>
          )}
          <button onClick={openLanguagePicker} aria-label="Language" className="notranslate" translate="no"
            style={{ height: 32, padding: '0 12px', borderRadius: 16, background: SURFACE, border: `1px solid ${BORDER}`, color: TEXT, fontSize: 12.5, fontWeight: 500, cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Globe size={14} /> {currentLanguageLabel()}
          </button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0 14px' }}><NanMark height={30} color={BLUE} /></div>
        {children}
      </div>
    </div>
  )
}
