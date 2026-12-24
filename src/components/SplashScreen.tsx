import { useEffect, useState } from 'react'
import { BrandLockup } from './BrandLockup'
import { BRAND_GRADIENT } from '../lib/brand'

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
        background: BRAND_GRADIENT,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        fontFamily: F, color: '#fff', textAlign: 'center',
        opacity: out ? 0 : 1, transition: out ? `opacity ${FADE_MS}ms ease` : 'none',
      }}>
      <div className="nan-splash-rise">
        <BrandLockup color="#fff" size={110} />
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
        @keyframes nan-splash-bar { from { width: 0; } to { width: 100%; } }
        .nan-splash-rise { animation: nan-splash-rise .6s cubic-bezier(.2,.8,.2,1) both; }
        .nan-splash-bar { animation: nan-splash-bar ${SHOW_MS}ms linear both; }
        @media (prefers-reduced-motion: reduce) {
          .nan-splash-rise { animation: none; }
        }
      `}</style>
    </div>
  )
}
