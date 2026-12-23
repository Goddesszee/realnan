/**
 * AuthFrame - the shared page for every sign-in screen: Nαn logo on the left, language chip on the right,
 * content in the middle. Matches the landing page (blue accent, big heavy headings, 52px rounded buttons).
 */
import React from 'react'
import { openLanguagePicker, currentLanguageLabel } from '../../lib/language-picker'
import { Wordmark } from '../Wordmark'

export const F = "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif"
export const BLUE = 'var(--nan-blue)'
export const TEXT = 'var(--nan-text)'
export const TEXT2 = 'var(--nan-text2)'
export const TEXT3 = 'var(--nan-text3)'
export const SURFACE = 'var(--nan-surface)'
export const BORDER = 'var(--nan-bdr2)'

/** The same blue tile and white mark the landing page uses. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <div aria-label="NAN" style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), background: BLUE, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg viewBox="0 0 324 480" width={size * 0.43} height={size * 0.6} fill="none" aria-hidden="true">
        <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff" />
        <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff" />
      </svg>
    </div>
  )
}

export const btnPrimary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 52, background: BLUE, color: '#fff', border: 'none', borderRadius: 16,
  fontSize: 16, fontWeight: 700, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, boxShadow: '0 6px 24px rgba(11,79,224,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const btnSecondary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 52, background: SURFACE, color: TEXT, border: `1px solid ${BORDER}`, borderRadius: 16,
  fontSize: 16, fontWeight: 600, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const textLink: React.CSSProperties = {
  background: 'none', border: 'none', color: BLUE, fontSize: 15, fontWeight: 600, fontFamily: F, cursor: 'pointer', padding: '10px 0',
}

export const inputStyle: React.CSSProperties = {
  width: '100%', height: 52, padding: '0 16px', borderRadius: 16, border: `1px solid ${BORDER}`, background: SURFACE,
  color: TEXT, fontSize: 16, fontFamily: F, boxSizing: 'border-box', outline: 'none',
}

/** Heading in the landing-page style: heavy, tight, with one blue word. */
export function AuthHeading({ accent, children, sub }: { accent?: React.ReactNode; children: React.ReactNode; sub?: string }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <h1 style={{ fontSize: 'clamp(26px,7.5vw,34px)', fontWeight: 900, lineHeight: 1.1, letterSpacing: '-0.03em', color: TEXT, margin: 0 }}>
        {children}{accent && <span style={{ color: BLUE }}>{accent}</span>}
      </h1>
      {sub && <p style={{ fontSize: 15, color: TEXT2, lineHeight: 1.55, margin: '10px 0 0' }}>{sub}</p>}
    </div>
  )
}

export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      minHeight: '100dvh', background: 'var(--nan-bg)', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: 'max(env(safe-area-inset-top,0px),16px) 24px max(env(safe-area-inset-bottom,0px),20px)', boxSizing: 'border-box',
    }}>
      <div style={{ width: '100%', maxWidth: 420, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LogoMark size={40} />
          <Wordmark size={22} color={TEXT} />
        </div>
        <button onClick={openLanguagePicker} aria-label="Language" className="notranslate" translate="no"
          style={{ height: 34, padding: '0 12px', borderRadius: 999, background: SURFACE, border: `1px solid ${BORDER}`, color: TEXT, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: F }}>
          🌐 {currentLanguageLabel()}
        </button>
      </div>
      <div style={{ width: '100%', maxWidth: 420, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '24px 0' }}>
        {children}
      </div>
      <p style={{ fontSize: 11, color: TEXT3, margin: 0, textAlign: 'center' }}>Arc · Circle USDC</p>
    </div>
  )
}
