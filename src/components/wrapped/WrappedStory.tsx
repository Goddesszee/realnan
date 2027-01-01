/**
 * WrappedStory - "Nαn Wrapped": a full-screen, tap-through story of the person's year in money.
 * Tap the right side for the next page and the left for the previous one, hold to pause, Escape to close.
 * It reads only the payments saved in the person's own history; a year with no payments says so instead of showing sample figures.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../../store/appStore'
import { useGoBack } from '../../hooks/useGoBack'
import { WRAPPED_YEAR, computeWrapped } from '../../lib/wrapped'
import { shareWrappedCard } from './wrapped-card'
import { FinalSlide } from './WrappedFinal'
import { BiggestSlide, CountSlide, EmptySlide, IntroSlide, MonthsSlide, NetworksSlide, PersonSlide, RhythmSlide, VolumeSlide } from './WrappedSlides'
import { TONES, type Tone } from './wrapped-parts'

/** How long each page stays before the next one opens by itself. */
const PAGE_MS = 6500
const TAP_MS = 240
const CYCLE: (keyof typeof TONES)[] = ['blue', 'ink', 'paper', 'navy']

const CSS = `
.nan-wr-stage{position:relative;width:min(100vw,440px);height:100dvh;max-height:920px;overflow:hidden;background:#0A0D14;touch-action:manipulation;user-select:none;-webkit-user-select:none}
@media (min-width:520px) and (min-height:760px){.nan-wr-stage{height:min(100dvh - 48px,880px);border-radius:32px;box-shadow:0 30px 90px rgba(0,0,0,.55)}}
@keyframes nan-wr-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes nan-wr-spin{to{transform:rotate(360deg)}}
.nan-wr-spin{animation:nan-wr-spin .9s linear infinite}
@media (prefers-reduced-motion:reduce){.nan-wr-spin{animation:none}}
`

interface Slide { id: string; tone: Tone; node: ReactNode }

export function WrappedStory() {
  const goBack = useGoBack('wrapped')
  const reduce = useReducedMotion()
  const activity = useAppStore(s => s.activity)
  const displayName = useAppStore(s => s.profile.displayName)
  const nanHandle = useAppStore(s => s.nanHandle)
  const stats = useMemo(() => computeWrapped(activity, WRAPPED_YEAR), [activity])
  const first = displayName.trim().split(/\s+/)[0] ?? ''
  const name = first && first.length <= 20 ? first : nanHandle ? nanHandle.replace(/^@/, '') : ''

  const [i, setI] = useState(0)
  const [dir, setDir] = useState(1)
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(false)
  const press = useRef<{ at: number; x: number } | null>(null)

  const share = useCallback(async () => {
    setBusy(true)
    try {
      const out = await shareWrappedCard(stats, name)
      if (out === 'saved') toast.success('Picture saved to your device')
    } catch {
      toast.error('Could not make the picture. Please try again.')
    } finally {
      setBusy(false)
    }
  }, [stats, name])

  const slides = useMemo<Slide[]>(() => {
    const out: Slide[] = []
    const add = (id: string, make: (tone: Tone) => ReactNode, forced?: keyof typeof TONES) => {
      const key = forced ?? CYCLE[out.length % CYCLE.length]
      out.push({ id, tone: TONES[key], node: make(TONES[key]) })
    }
    add('intro', t => <IntroSlide s={stats} name={name} tone={t} />)
    if (stats.count === 0) { add('empty', t => <EmptySlide s={stats} tone={t} />); return out }
    add('count', t => <CountSlide s={stats} tone={t} />)
    add('volume', t => <VolumeSlide s={stats} tone={t} />)
    if (stats.topPerson) add('person', t => <PersonSlide s={stats} tone={t} />)
    add('months', t => <MonthsSlide s={stats} tone={t} />)
    add('biggest', t => <BiggestSlide s={stats} tone={t} />)
    add('rhythm', t => <RhythmSlide s={stats} tone={t} />)
    if (stats.networkMoves > 0) add('networks', t => <NetworksSlide s={stats} tone={t} />)
    const prev = out[out.length - 1].tone
    add('final', t => <FinalSlide s={stats} name={name} tone={t} busy={busy} onShare={() => { void share() }} onReplay={() => { setDir(-1); setI(0) }} />, prev === TONES.ink ? 'navy' : 'ink')
    return out
  }, [stats, name, busy, share])

  const last = slides.length - 1
  const next = useCallback(() => { setDir(1); setI(n => Math.min(n + 1, last)) }, [last])
  const prev = useCallback(() => { setDir(-1); setI(n => Math.max(n - 1, 0)) }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') prev()
      else if (e.key === 'Escape') goBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, goBack])

  // The story covers the whole screen, so the page behind it must not scroll.
  useEffect(() => {
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = was }
  }, [])

  const down = (e: React.PointerEvent) => { press.current = { at: Date.now(), x: e.clientX }; setPaused(true) }
  const release = (e: React.PointerEvent, tap: boolean) => {
    setPaused(false)
    const p = press.current
    press.current = null
    if (!tap || !p || Date.now() - p.at > TAP_MS) return
    const box = e.currentTarget.getBoundingClientRect()
    if (p.x - box.left < box.width * 0.33) prev(); else next()
  }

  const current = slides[i]
  const auto = !reduce && i < last
  // White bars on the dark and blue pages, dark bars on the light one.
  const lightPage = current.tone.fg !== '#FFFFFF'
  const barInk = lightPage ? '#0A0D14' : '#FFFFFF'

  return (
    <div role="dialog" aria-modal="true" aria-label={`Nαn Wrapped ${WRAPPED_YEAR}`} style={{ position: 'fixed', inset: 0, zIndex: 99990, background: '#05070B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <style>{CSS}</style>
      <div className="nan-wr-stage">
        {/* Taps and holds are read here, underneath the pages, so a page's own buttons still work. */}
        <div onPointerDown={down} onPointerUp={e => release(e, true)} onPointerCancel={e => release(e, false)} onPointerLeave={e => { if (press.current) release(e, false) }}
          style={{ position: 'absolute', inset: 0, zIndex: 0 }} />

        <AnimatePresence initial={false} custom={dir}>
          <motion.div key={current.id} custom={dir} aria-live="polite"
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: dir * 44 }} animate={{ opacity: 1, x: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -44 }}
            transition={{ duration: reduce ? 0.15 : 0.38, ease: [0.22, 1, 0.36, 1] }}
            style={{ position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none' }}>
            {current.node}
          </motion.div>
        </AnimatePresence>

        <div aria-hidden style={{ position: 'absolute', zIndex: 5, left: 14, right: 14, top: 'calc(env(safe-area-inset-top, 0px) + 14px)', display: 'flex', gap: 4, pointerEvents: 'none' }}>
          {slides.map((sl, n) => (
            <div key={sl.id} style={{ flex: 1, height: 3.5, borderRadius: 2, background: lightPage ? 'rgba(10,13,20,0.16)' : 'rgba(255,255,255,0.3)', overflow: 'hidden' }}>
              <div key={n === i ? `on-${i}` : `off-${n}`} onAnimationEnd={n === i && auto ? next : undefined}
                style={{ height: '100%', background: barInk, transformOrigin: 'left', transform: n < i || (n === i && !auto) ? 'scaleX(1)' : 'scaleX(0)',
                  animation: n === i && auto ? `nan-wr-fill ${PAGE_MS}ms linear forwards` : 'none', animationPlayState: paused ? 'paused' : 'running' }} />
            </div>
          ))}
        </div>

        <button type="button" onClick={goBack} aria-label="Close Wrapped"
          style={{ position: 'absolute', zIndex: 6, top: 'calc(env(safe-area-inset-top, 0px) + 26px)', right: 10, width: 44, height: 44, borderRadius: 22, border: 'none', background: 'rgba(10,13,20,0.32)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', backdropFilter: 'blur(6px)' }}>
          <X size={20} />
        </button>
      </div>
    </div>
  )
}
