import { useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import { MethodCard, NanPouch, type CardLook } from './MethodCard'

export interface ChooserMethod {
  id: string
  look: CardLook
  Icon: ElementType
  title: string
  /** A short line on the card, like "Visa · Mastercard". */
  kind: string
  /** The longer line under the big title. */
  sub: string
  /** What it costs, at the right of the card line. */
  foot?: string
  /** The words on the big button. */
  cta: ReactNode
  run: () => void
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
  const cardW = Math.round(Math.min(300, w * 0.8)), cardH = cardW / 1.586, padL = Math.round(w * 0.03)
  const idx = Math.min(sel, methods.length - 1)
  const cur = methods[idx]
  const go = (n: number) => setSel(Math.max(0, Math.min(methods.length - 1, n)))

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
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
        style={{ position: 'relative', width: '100%', height: cardH * 1.6 + 24, touchAction: 'pan-y', outline: 'none', marginTop: 4, overflowX: 'clip', overflowY: 'visible' }}
      >
        {methods.map((m, i) => {
          const d = i - idx
          const x = d === 0 ? 0 : d === 1 ? cardW - 6 : d > 1 ? cardW + 140 : -cardW * 0.8
          const shown = d === 0 || d === 1
          return (
            <div key={m.id} className="nan-mc" role="option" aria-selected={d === 0} aria-label={m.title} onClick={() => go(i)}
              style={{
                position: 'absolute', left: padL, top: 8, zIndex: d === 0 ? 4 : d === 1 ? 3 : 1, cursor: d === 0 ? 'default' : 'pointer', pointerEvents: shown ? 'auto' : 'none', opacity: shown ? 1 : 0,
                transform: `translate(${x}px, ${d === 0 ? 0 : 26}px) rotate(${d === 0 ? -2 : d === 1 ? 6 : 0}deg) scale(${d === 0 ? 1 : 0.94})`, transformOrigin: 'left top',
              }}>
              <MethodCard look={m.look} Icon={m.Icon} title={m.title} kind={m.kind} foot={m.foot} width={cardW} compact={d !== 0} />
            </div>
          )
        })}
        <NanPouch width={cardW * 1.08} height={cardH * 0.74} style={{ position: 'absolute', left: padL + cardW * 0.09, top: 8 + cardH * 0.76, zIndex: 8 }} />
      </div>

      <div style={{ textAlign: 'center', marginTop: 4 }}>
        <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.03em', color: C.text }}>{cur.title}</div>
        <div style={{ fontSize: 14, color: C.t2, marginTop: 2 }}>{cur.sub}</div>
      </div>

      <div role="tablist" aria-label={label} style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', gap: 6, width: '100%', boxSizing: 'border-box', margin: '20px 0 16px', padding: 8, borderRadius: 26, background: C.isDark ? C.surf2 : '#F2F3F6' }}>
        {methods.map((m, i) => {
          const on = i === idx
          return (
            <button key={m.id} role="tab" aria-selected={on} aria-label={m.title} onClick={() => go(i)} className="nan-home-hit"
              style={{ width: 56, height: 56, borderRadius: 18, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontFamily: F,
                border: `2px solid ${on ? C.blue : 'transparent'}`, background: on ? (C.isDark ? C.surf : '#fff') : 'transparent', color: on ? C.blue : C.t2, boxShadow: on ? '0 6px 14px rgba(18,89,245,0.16)' : 'none', transition: 'background .25s, border-color .25s, color .25s' }}>
              <m.Icon size={22} strokeWidth={2} aria-hidden />
            </button>
          )
        })}
      </div>

      <button onClick={cur.run} className="nan-home-hit"
        style={{ width: '100%', height: 56, borderRadius: 28, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer', boxShadow: '0 12px 24px rgba(18,89,245,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {cur.cta}
      </button>
      <button onClick={onClose} className="nan-home-hit" style={{ border: 'none', background: 'none', color: C.text, fontFamily: F, fontSize: 15, fontWeight: 500, padding: '16px 0 4px', cursor: 'pointer' }}>{closeLabel}</button>
    </div>
  )
}
