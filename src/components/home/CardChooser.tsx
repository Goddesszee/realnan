import { useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import { MethodCard, type CardLook } from './MethodCard'

export interface ChooserMethod {
  id: string
  look: CardLook
  Icon: ElementType
  title: string
  /** A short line on the card, like "Mastercard". */
  kind: string
  /** The longer line under the big title. */
  sub: string
  /** What it costs, at the right of the card line. */
  foot?: string
  /** The words on the big button. */
  cta: ReactNode
  run: () => void
  /** Draw the Mastercard mark on the card. */
  mastercard?: boolean
}

/**
 * Every way to do something, drawn as Nαn cards (blue, white, black) with the Nαn pouch in front. Swipe, or tap an icon in the strip underneath, to
 * bring a card forward; the big button runs it. Used by Add money and by Send money, so the two look and feel the same.
 */
export function CardChooser({ C, methods, onClose, label, closeLabel = 'Back to Home' }: { C: NanTheme; methods: ChooserMethod[]; onClose: () => void; label: string; closeLabel?: string }) {
  const [sel, setSel] = useState(0)
  const down = useRef<number | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(360)
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return
    const read = () => setW(Math.max(280, el.clientWidth))
    read()
    const ro = new ResizeObserver(read); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // The card grows on tall phones and shrinks on short ones, so the whole page fits the screen.
  const [vh, setVh] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight))
  useLayoutEffect(() => {
    const read = () => setVh(window.innerHeight)
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  const byHeight = vh * 0.27 * 1.586
  const cardW = Math.round(Math.max(190, Math.min(340, w * 0.72, byHeight))), cardH = cardW / 1.586, padL = Math.round(w * 0.045)
  const idx = Math.min(sel, methods.length - 1)
  const cur = methods[idx]
  const go = (n: number) => setSel(Math.max(0, Math.min(methods.length - 1, n)))

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100dvh - var(--nan-nav-h, 0px) - var(--nan-desk-top, 0px) - 120px)' }}>
      <style>{`
        .nan-mc { transition: transform .5s cubic-bezier(.2,.8,.2,1), opacity .35s ease; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .nan-mc { transition: none !important } }
      `}</style>
      {/* The stage: the chosen card in front, the next one waiting behind it, and the Nαn pouch over the lower half of both. */}
      <div
        ref={stage} role="listbox" aria-label={label} tabIndex={0}
        onKeyDown={e => { if (e.key === 'ArrowRight') go(idx + 1); if (e.key === 'ArrowLeft') go(idx - 1) }}
        onPointerDown={e => { down.current = e.clientX }}
        onPointerUp={e => { if (down.current !== null) { const dx = e.clientX - down.current; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)) } down.current = null }}
        onPointerCancel={() => { down.current = null }}
        style={{ position: 'relative', width: '100%', height: cardH + 54, touchAction: 'pan-y', outline: 'none', marginTop: 4, overflowX: 'clip', overflowY: 'visible' }}
      >
        {methods.map((m, i) => {
          const d = i - idx
          const x = d === 0 ? 0 : d === 1 ? cardW * 0.82 : d > 1 ? cardW + 160 : -cardW * 0.8
          const shown = d === 0 || d === 1
          return (
            <div key={m.id} className="nan-mc" role="option" aria-selected={d === 0} aria-label={m.title} onClick={() => go(i)}
              style={{
                position: 'absolute', left: padL, top: 8, zIndex: d === 0 ? 4 : d === 1 ? 2 : 1, cursor: d === 0 ? 'default' : 'pointer', pointerEvents: shown ? 'auto' : 'none', opacity: shown ? 1 : 0,
                transform: `translate(${x}px, ${d === 0 ? 0 : 20}px) rotate(${d === 0 ? -1.5 : d === 1 ? 6 : 0}deg)`, transformOrigin: 'left top',
              }}>
              <MethodCard look={m.look} Icon={m.Icon} title={m.title} kind={m.kind} foot={m.foot} width={cardW} mastercard={m.mastercard} compact={d !== 0} />
            </div>
          )
        })}
      </div>

      <div style={{ textAlign: 'center', marginTop: 4 }}>
        <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', color: C.text }}>{cur.title}</div>
        <div style={{ fontSize: 13.5, color: C.t2, marginTop: 2 }}>{cur.sub}</div>
      </div>

      <div role="tablist" aria-label={label} style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', gap: 4, width: '100%', boxSizing: 'border-box', margin: 'clamp(10px, 2dvh, 18px) 0 clamp(8px, 1.6dvh, 14px)', padding: 4, borderRadius: 20, background: C.isDark ? C.surf2 : '#F2F3F6' }}>
        {methods.map((m, i) => {
          const on = i === idx
          return (
            <button key={m.id} role="tab" aria-selected={on} aria-label={m.title} onClick={() => go(i)} className="nan-home-hit"
              style={{ width: 42, height: 42, minHeight: 0, borderRadius: 14, padding: 0, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontFamily: F,
                border: `1.5px solid ${on ? C.blue : 'transparent'}`, background: on ? (C.isDark ? C.surf : '#fff') : 'transparent', color: on ? C.blue : C.t2, boxShadow: on ? '0 4px 10px rgba(18,89,245,0.14)' : 'none', transition: 'background .25s, border-color .25s, color .25s' }}>
              <m.Icon size={19} strokeWidth={2} aria-hidden />
            </button>
          )
        })}
      </div>

      <button onClick={cur.run} className="nan-home-hit"
        style={{ width: '100%', height: 52, borderRadius: 26, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15.5, fontWeight: 600, cursor: 'pointer', boxShadow: '0 10px 20px rgba(18,89,245,0.26)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {cur.cta}
      </button>
      <button onClick={onClose} className="nan-home-hit" style={{ border: 'none', background: 'none', color: C.text, fontFamily: F, fontSize: 15, fontWeight: 500, padding: '14px 0 4px', cursor: 'pointer' }}>{closeLabel}</button>
    </div>
  )
}
