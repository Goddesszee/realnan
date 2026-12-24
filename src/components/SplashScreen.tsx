import { useEffect, useState } from 'react'
import { Wordmark } from './Wordmark'

interface Props { onDone: () => void }

/** How long the welcome screen stays, in milliseconds. The last half second is the fade out. */
const SHOW_MS = 2500
const FADE_MS = 500
const F = "'DM Sans', -apple-system, sans-serif"

/** The welcome screen shown each time Nαn opens: white logo and name on the brand blue, with the seconds left. */
export function SplashScreen({ onDone }: Props) {
  const [out, setOut] = useState(false)
  const [left, setLeft] = useState(Math.ceil(SHOW_MS / 1000))

  useEffect(() => {
    const start = Date.now()
    const tick = setInterval(() => setLeft(Math.max(1, Math.ceil((SHOW_MS - (Date.now() - start)) / 1000))), 200)
    const t1 = setTimeout(() => setOut(true), SHOW_MS - FADE_MS)
    const t2 = setTimeout(onDone, SHOW_MS)
    return () => { clearInterval(tick); clearTimeout(t1); clearTimeout(t2) }
  }, [onDone])

  return (
    <div role="status" aria-live="polite" aria-label="Welcome to Nαn"
      style={{
        position: 'fixed', inset: 0, zIndex: 9999, minHeight: '100dvh',
        background: 'radial-gradient(120% 80% at 50% 28%, #1A63F5 0%, #0B4FE0 45%, #0734A8 100%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        fontFamily: F, color: '#fff', textAlign: 'center',
        opacity: out ? 0 : 1, transition: out ? `opacity ${FADE_MS}ms ease` : 'none',
      }}>
      {/* The logo, in a soft glass tile with a slow pulse behind it */}
      <div style={{ position: 'relative', width: 132, height: 132, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span aria-hidden className="nan-splash-pulse" style={{ position: 'absolute', inset: 0, borderRadius: 40, background: 'rgba(255,255,255,0.16)' }} />
        <div className="nan-splash-rise" style={{ position: 'relative', width: 108, height: 108, borderRadius: 34, background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.28)', boxShadow: '0 18px 48px rgba(3,24,96,0.35), inset 0 1px 0 rgba(255,255,255,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox="0 0 324 480" width={42} height={62} fill="none" aria-hidden style={{ display: 'block' }}>
            <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff" />
            <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff" />
          </svg>
        </div>
      </div>

      <div className="nan-splash-rise" style={{ marginTop: 34, animationDelay: '120ms' }}>
        <div style={{ fontSize: 15, fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.78)' }}>Welcome to</div>
        <div style={{ marginTop: 6, fontSize: 56, lineHeight: 1, color: '#fff' }}><Wordmark size={56} color="#fff" /></div>
        <div style={{ marginTop: 12, fontSize: 15, color: 'rgba(255,255,255,0.8)' }}>Intelligent payments, powered by USDC</div>
      </div>

      {/* The seconds left before the app opens */}
      <div className="nan-splash-rise" style={{ position: 'absolute', bottom: 'max(44px, env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, animationDelay: '240ms' }}>
        <div style={{ width: 160, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
          <div className="nan-splash-bar" style={{ height: '100%', background: '#fff', borderRadius: 2 }} />
        </div>
        <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.85)', fontVariantNumeric: 'tabular-nums' }}>
          Opening in <strong style={{ fontWeight: 700, color: '#fff' }}>{left}</strong> {left === 1 ? 'second' : 'seconds'}
        </div>
      </div>

      <style>{`
        @keyframes nan-splash-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes nan-splash-pulse { 0%, 100% { transform: scale(1); opacity: .55; } 50% { transform: scale(1.14); opacity: 0; } }
        @keyframes nan-splash-bar { from { width: 0; } to { width: 100%; } }
        .nan-splash-rise { animation: nan-splash-rise .6s cubic-bezier(.2,.8,.2,1) both; }
        .nan-splash-pulse { animation: nan-splash-pulse 2s ease-in-out infinite; }
        .nan-splash-bar { animation: nan-splash-bar ${SHOW_MS}ms linear both; }
        @media (prefers-reduced-motion: reduce) {
          .nan-splash-rise, .nan-splash-pulse { animation: none; }
        }
      `}</style>
    </div>
  )
}
