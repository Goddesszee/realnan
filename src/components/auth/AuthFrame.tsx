/**
 * AuthFrame - the shared page for every sign-in screen. No logo: a calm card with the back arrow and language chip,
 * centred on a soft blue page. On wide screens a deep-blue panel sits beside it with what the app offers.
 */
import React from 'react'
import { ArrowLeft, Globe, Globe2, Lock, Zap } from 'lucide-react'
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

export const btnPrimary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 52, background: BLUE, color: '#fff', border: 'none', borderRadius: 14,
  fontSize: 15, fontWeight: 600, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, boxShadow: '0 6px 18px rgba(18,89,245,0.30)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const btnSecondary = (busy = false): React.CSSProperties => ({
  width: '100%', height: 52, background: SURFACE, color: TEXT, border: `1px solid ${BORDER}`, borderRadius: 14,
  fontSize: 15, fontWeight: 600, fontFamily: F, letterSpacing: '-0.01em', cursor: busy ? 'not-allowed' : 'pointer',
  opacity: busy ? 0.65 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
})

export const textLink: React.CSSProperties = {
  background: 'none', border: 'none', color: BLUE, fontSize: 15, fontWeight: 600, fontFamily: F, cursor: 'pointer', padding: '10px 0',
}

export const inputStyle: React.CSSProperties = {
  width: '100%', height: 52, padding: '0 16px', borderRadius: 14, border: `1px solid ${BORDER}`, background: SURFACE,
  color: TEXT, fontSize: 16, fontFamily: F, boxSizing: 'border-box', outline: 'none',
}

/** Centered heading for the card: the title, then one line of help. */
export function AuthHeading({ accent, children, sub }: { accent?: React.ReactNode; children: React.ReactNode; sub?: string }) {
  return (
    <div style={{ marginBottom: 20, textAlign: 'center' }}>
      <h1 style={{ fontSize: 'clamp(26px,7vw,30px)', fontWeight: 700, lineHeight: 1.12, letterSpacing: '-0.035em', color: TEXT, margin: 0, textWrap: 'balance' }}>
        {children}{accent && <span style={{ color: BLUE }}>{accent}</span>}
      </h1>
      {sub && <p style={{ fontSize: 14.5, color: TEXT2, lineHeight: 1.5, margin: '8px auto 0', maxWidth: 300, textWrap: 'pretty' }}>{sub}</p>}
    </div>
  )
}

const CSS = `
.af-root{height:100dvh;display:grid;grid-template-columns:1fr;background:#F4F6FB;color-scheme:light;font-family:${F};overflow:hidden}
.af-panel{display:none}
.af-side{position:relative;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:max(env(safe-area-inset-top,0px),16px) 20px max(env(safe-area-inset-bottom,0px),16px);box-sizing:border-box;
  background:radial-gradient(900px 420px at 50% -120px,rgba(18,89,245,.14),transparent 70%),radial-gradient(520px 320px at 100% 100%,rgba(18,89,245,.07),transparent 70%),#F4F6FB}
.af-card{animation:af-rise .45s cubic-bezier(.2,.8,.2,1) both}
.af-card input:focus{border-color:#1259F5 !important;box-shadow:0 0 0 4px rgba(18,89,245,.14)}
.af-card button:focus-visible{outline:2px solid #1259F5;outline-offset:2px}
@keyframes af-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.af-card{animation:none}}
@media (min-width:960px){
  .af-root{grid-template-columns:minmax(380px,46%) 1fr}
  .af-panel{display:flex;flex-direction:column;justify-content:center;position:relative;overflow:hidden;padding:64px 56px;color:#fff;
    background:linear-gradient(155deg,#0A1F66 0%,#1259F5 62%,#3F7BFF 100%)}
  .af-panel:before,.af-panel:after{content:'';position:absolute;border-radius:50%;pointer-events:none}
  .af-panel:before{width:520px;height:520px;right:-200px;top:-180px;background:radial-gradient(circle,rgba(255,255,255,.18),transparent 68%)}
  .af-panel:after{width:420px;height:420px;left:-160px;bottom:-160px;background:radial-gradient(circle,rgba(255,255,255,.12),transparent 70%)}
  .af-side{background:#FFFFFF}
}
`

const PERKS: { icon: React.ReactNode; title: string; body: string }[] = [
  { icon: <Globe2 size={20} />, title: 'Borderless by default', body: 'Send and receive dollars across countries without the usual friction.' },
  { icon: <Zap size={20} />, title: 'Fast settlement', body: 'Payments move onchain in seconds, not days.' },
  { icon: <Lock size={20} />, title: 'Secure sign-in', body: 'Passkeys, Google or your own wallet. No passwords to leak.' },
]

/** The wide-screen brand panel: a headline and three short reasons, no logo. */
function Panel() {
  return (
    <aside className="af-panel" aria-hidden="true">
      <div style={{ position: 'relative', maxWidth: 440 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.75, marginBottom: 18 }}>Borderless payment</div>
        <h2 style={{ fontSize: 'clamp(34px,3.6vw,46px)', fontWeight: 700, lineHeight: 1.06, letterSpacing: '-0.04em', margin: 0, textWrap: 'balance' }}>
          Move money anywhere, as easily as sending a message.
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 44 }}>
          {PERKS.map(p => (
            <div key={p.title} style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
              <div style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', backdropFilter: 'blur(6px)' }}>{p.icon}</div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em' }}>{p.title}</div>
                <div style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.78, marginTop: 3, maxWidth: 340 }}>{p.body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  )
}

/**
 * Every sign-in screen: one rounded card holding the back arrow, the language chip and the sign-in details.
 * `onBack` adds a small back arrow at the top left of the card.
 */
export function AuthFrame({ children, onBack }: { children: React.ReactNode; onBack?: () => void }) {
  return (
    <div className="af-root" style={LIGHT_VARS}>
      <style>{CSS}</style>
      <Panel />
      <main className="af-side">
        <div className="af-card" style={{
          width: '100%', maxWidth: 420, margin: 'auto 0', boxSizing: 'border-box', background: SURFACE, border: '1px solid #E6EAF1', borderRadius: 28, padding: '16px 24px 24px',
          boxShadow: '0 24px 60px rgba(18,89,245,0.10), 0 2px 8px rgba(9,11,16,0.05)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: onBack ? 'space-between' : 'flex-end', minHeight: 40, marginBottom: 14 }}>
            {onBack && (
              <button onClick={onBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: '#F3F5FA', border: 'none', color: TEXT2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                <ArrowLeft size={18} />
              </button>
            )}
            <button onClick={openLanguagePicker} aria-label="Language" className="notranslate" translate="no"
              style={{ height: 36, padding: '0 14px', borderRadius: 18, background: SURFACE, border: `1px solid ${BORDER}`, color: TEXT, fontSize: 12.5, fontWeight: 500, cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Globe size={14} /> {currentLanguageLabel()}
            </button>
          </div>
          {children}
        </div>
        <p style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: TEXT3, margin: '16px 0 4px', textAlign: 'center' }}>
          <Lock size={12} aria-hidden /> Your sign-in is encrypted and protected.
        </p>
      </main>
    </div>
  )
}
