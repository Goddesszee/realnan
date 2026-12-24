/**
 * WelcomeBalloon - the welcome screen shown once per login, on the dashboard's electric blue.
 * Triggered by appStore.showWelcome = true. It closes by itself after SHOW_MS, or on a tap, and always says how long is left
 * (a bar that fills, the seconds, and a pulsing dot) so nobody thinks the app has frozen.
 * Works for all auth types: email, passkey, wagmi wallet.
 */
import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '../store/appStore'
import { BRAND_GRADIENT, BRAND_FONT, ALPHA_FONT } from '../lib/brand'

const F = "'DM Sans', -apple-system, sans-serif"
/** How long the screen stays, and how long its fade out takes (inside that time). */
const SHOW_MS = 4000
const FADE_MS = 400

export function WelcomeBalloon() {
  const { showWelcome, setShowWelcome, auth, nanHandle } = useAppStore()
  const [visible, setVisible] = useState(false)
  const [fading, setFading] = useState(false)
  const [left, setLeft] = useState(Math.ceil(SHOW_MS / 1000))
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const ticker = useRef<ReturnType<typeof setInterval>>()

  const dismiss = useCallback(() => {
    clearInterval(ticker.current)
    setFading(true)
    timers.current.push(setTimeout(() => { setVisible(false); setFading(false); setShowWelcome(false) }, FADE_MS))
  }, [setShowWelcome])

  // showWelcome toggling is an external event: syncing the screen and its countdown to it is what an effect is for.
  useEffect(() => {
    if (!showWelcome) return
    timers.current.forEach(clearTimeout); timers.current = []
    clearInterval(ticker.current)
    const start = Date.now()
    setFading(false); setLeft(Math.ceil(SHOW_MS / 1000)); setVisible(true)
    ticker.current = setInterval(() => setLeft(Math.max(1, Math.ceil((SHOW_MS - (Date.now() - start)) / 1000))), 250)
    timers.current.push(setTimeout(dismiss, SHOW_MS - FADE_MS))
    return () => { timers.current.forEach(clearTimeout); clearInterval(ticker.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showWelcome])

  if (!visible) return null

  // The name they claimed, without the @, starting with a capital letter.
  const raw = nanHandle ? nanHandle.replace(/^@/, '') : auth?.email?.includes('@') ? auth.email.split('@')[0] : 'friend'
  const name = raw.charAt(0).toUpperCase() + raw.slice(1)

  return (
    <div role="status" aria-live="polite" aria-label="Welcome to Nαn" onClick={dismiss}
      style={{
        position: 'fixed', inset: 0, zIndex: 99999, minHeight: '100dvh', cursor: 'pointer', overflow: 'hidden',
        background: BRAND_GRADIENT, color: '#fff', fontFamily: F, textAlign: 'center',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        opacity: fading ? 0 : 1, transition: `opacity ${FADE_MS}ms ease`,
      }}>
      {/* Soft light behind the name */}
      <span aria-hidden className="nan-wl-glow" style={{ position: 'absolute', top: '24%', left: '50%', width: 520, height: 520, marginLeft: -260, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 66%)' }} />

      <div className="nan-wl-rise" style={{ position: 'relative' }}>
        <div className="notranslate" translate="no"
          style={{ fontFamily: BRAND_FONT, fontWeight: 800, fontSize: 'clamp(96px, 30vw, 132px)', lineHeight: 0.9, letterSpacing: '-0.04em', color: '#fff' }}>
          N<span style={{ fontFamily: ALPHA_FONT, fontWeight: 800 }}>α</span>n
        </div>
        {/* The two slanted bars under the name */}
        <svg viewBox="0 0 220 24" width="clamp(150px, 46vw, 200px)" aria-hidden style={{ display: 'block', margin: '18px auto 0' }}>
          <path d="M14 2 H98 L84 22 H0 Z" fill="#fff" />
          <path d="M136 2 H220 L206 22 H122 Z" fill="#fff" />
        </svg>
        <div style={{ marginTop: 22, fontSize: 'clamp(18px, 5.4vw, 22px)', fontWeight: 600, letterSpacing: '0.01em', color: '#fff' }}>Borderless payment</div>
      </div>

      <div className="nan-wl-rise" style={{ marginTop: 34, animationDelay: '160ms', display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 18px', borderRadius: 999, background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.28)', fontSize: 15, fontWeight: 600, maxWidth: '80%' }}>
        <span aria-hidden>👋</span>
        <span style={{ overflowWrap: 'anywhere' }}>Hey, {name}!</span>
      </div>

      {/* How long is left: a bar that fills, the seconds, and a pulsing dot, so it never looks stuck */}
      <div className="nan-wl-rise" style={{ position: 'absolute', bottom: 'max(44px, env(safe-area-inset-bottom))', left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, animationDelay: '240ms' }}>
        <div style={{ width: 168, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.24)', overflow: 'hidden' }}>
          <div className="nan-wl-bar" style={{ height: '100%', background: '#fff', borderRadius: 2 }} />
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'rgba(255,255,255,0.92)', fontVariantNumeric: 'tabular-nums' }}>
          <span aria-hidden className="nan-wl-dot" style={{ width: 8, height: 8, borderRadius: 4, background: '#fff' }} />
          <span className="nan-wl-blink">Opening in <strong style={{ fontWeight: 700 }}>{left}</strong> {left === 1 ? 'second' : 'seconds'}</span>
        </div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>Tap anywhere to continue</div>
      </div>

      <style>{`
        @keyframes nan-wl-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes nan-wl-blink { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
        @keyframes nan-wl-dot { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.6); opacity: .35; } }
        @keyframes nan-wl-glow { 0%, 100% { transform: scale(1); opacity: .8; } 50% { transform: scale(1.1); opacity: 1; } }
        @keyframes nan-wl-bar { from { width: 0; } to { width: 100%; } }
        .nan-wl-rise { animation: nan-wl-rise .6s cubic-bezier(.2,.8,.2,1) both; }
        .nan-wl-blink { animation: nan-wl-blink 1.2s ease-in-out infinite; }
        .nan-wl-dot { animation: nan-wl-dot 1.2s ease-in-out infinite; }
        .nan-wl-glow { animation: nan-wl-glow 3s ease-in-out infinite; }
        .nan-wl-bar { animation: nan-wl-bar ${SHOW_MS - FADE_MS}ms linear both; }
        @media (prefers-reduced-motion: reduce) { .nan-wl-rise, .nan-wl-glow { animation: none; } }
      `}</style>
    </div>
  )
}
