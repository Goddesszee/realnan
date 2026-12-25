/**
 * SeasonGreeting - a one-time Christmas card on the Nαn blue, shown to a signed-in person the first time they open the app
 * on 25 December 2026 only. Snow drifts behind the watermark. Once closed it never shows again on that device.
 */
import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { BRAND_BLUE } from '../lib/brand'
import { BrandLockup } from './BrandLockup'

const F = "'DM Sans', -apple-system, sans-serif"
const SEEN_KEY = 'nan-season-2026'
const FROM = new Date(2026, 11, 25).getTime()
const UNTIL = new Date(2026, 11, 26).getTime()

const inSeason = () => { const t = Date.now(); return t >= FROM && t < UNTIL }
const alreadySeen = () => { try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return false } }

export function SeasonGreeting() {
  const { auth, showWelcome, nanHandle } = useAppStore()
  const [open, setOpen] = useState(false)

  // Wait for the welcome screen to close, then show the card once.
  useEffect(() => {
    if (!auth || showWelcome || !inSeason() || alreadySeen()) return
    const t = setTimeout(() => setOpen(true), 700)
    return () => clearTimeout(t)
  }, [auth, showWelcome])

  const flakes = useMemo(() => Array.from({ length: 30 }, (_, i) => ({
    left: (i * 37) % 100, size: 3 + (i % 4) * 2, delay: -((i * 1.3) % 9), dur: 7 + (i % 5) * 2, drift: ((i % 7) - 3) * 12,
  })), [])

  if (!open) return null

  const close = () => { try { localStorage.setItem(SEEN_KEY, '1') } catch { /* private mode: it may show again, which is harmless */ } setOpen(false) }
  const raw = nanHandle ? nanHandle.replace(/^@/, '') : auth?.email?.includes('@') ? auth.email.split('@')[0] : ''
  const name = /^[A-Za-z]{2,20}$/.test(raw) ? raw.charAt(0).toUpperCase() + raw.slice(1) : ''

  return (
    <div role="dialog" aria-modal="true" aria-label="Merry Christmas from Nαn"
      style={{ position: 'fixed', inset: 0, zIndex: 99998, background: BRAND_BLUE, color: '#fff', fontFamily: F, overflow: 'hidden',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '24px 28px' }}>
      <style>{`@keyframes nan-snow{0%{transform:translate3d(0,-10vh,0);opacity:0}10%{opacity:.9}100%{transform:translate3d(var(--dx),110vh,0);opacity:.2}}
@keyframes nan-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.nan-flake,.nan-rise{animation:none!important}}`}</style>
      {flakes.map((f, i) => (
        <span key={i} aria-hidden className="nan-flake"
          style={{ position: 'absolute', top: 0, left: `${f.left}%`, width: f.size, height: f.size, borderRadius: '50%', background: '#fff', opacity: 0,
            ['--dx' as string]: `${f.drift}px`, animation: `nan-snow ${f.dur}s linear ${f.delay}s infinite` }} />
      ))}
      <div className="nan-rise" style={{ position: 'relative', maxWidth: 340, animation: 'nan-rise .7s ease both' }}>
        <BrandLockup color="#fff" size={44} />
        <h1 style={{ margin: '40px 0 0', fontSize: 38, lineHeight: 1.1, fontWeight: 700, letterSpacing: '-0.02em' }}>Merry Christmas{name ? `, ${name}` : ''}</h1>
        <p style={{ margin: '16px 0 0', fontSize: 16, lineHeight: 1.55, opacity: 0.92 }}>
          Thank you for being part of Nαn this year. Wishing you and your family joy, peace and good things in 2027.
        </p>
        <button type="button" onClick={close} autoFocus
          style={{ marginTop: 36, width: '100%', height: 52, borderRadius: 14, border: 'none', background: '#fff', color: BRAND_BLUE, fontFamily: F, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
          Thank you
        </button>
      </div>
    </div>
  )
}
