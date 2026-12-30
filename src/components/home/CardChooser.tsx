import { useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import { MethodCard, type CardLook } from './MethodCard'
import { RoundBack } from '../ui/RoundBack'
import { Mastercard } from '../cards/CardVisual'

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
 * Every way to add money, as one page. The first option is the Nαn card at the top (with a second card peeking out behind it); the others are
 * quiet rows under it. Tapping a row goes straight to that option. The big button runs the card at the top.
 */
export function CardChooser({ C, methods, onClose, label, title = 'Add money' }: { C: NanTheme; methods: ChooserMethod[]; onClose: () => void; label: string; title?: string }) {
  const main = methods[0]
  const rest = methods.slice(1)
  const stage = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(340)
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return
    const read = () => setW(Math.max(260, el.clientWidth))
    read()
    const ro = new ResizeObserver(read); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [vh, setVh] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight))
  useLayoutEffect(() => {
    const read = () => setVh(window.innerHeight)
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  // The card shrinks on short phones so the list and the button always fit.
  const cardW = Math.round(Math.max(220, Math.min(w * 0.86, 340, vh * 0.3 * 1.586)))
  const cardH = cardW / 1.586
  const back = rest[0]

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', height: 'calc(100dvh - var(--nan-nav-h, 0px) - var(--nan-desk-top, 0px) - 28px)', minHeight: 420 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0 }}>
        <RoundBack onClick={onClose} />
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>{title}</div>
      </div>

      {/* The Nαn card, tilted, with the next one peeking out behind it */}
      <div ref={stage} style={{ position: 'relative', flexShrink: 0, width: '100%', height: cardH + 34, overflowX: 'clip', overflowY: 'visible' }}>
        {back && (
          <div aria-hidden style={{ position: 'absolute', left: cardW * 0.16, top: 22, zIndex: 1, transform: 'rotate(5deg)', transformOrigin: 'left top', pointerEvents: 'none' }}>
            <MethodCard look={back.look} Icon={back.Icon} title={back.title} kind={back.kind} foot={back.foot} width={cardW} mastercard={back.mastercard} compact />
          </div>
        )}
        <button type="button" onClick={main.run} aria-label={`${main.title}. ${main.sub}`}
          style={{ position: 'absolute', left: 4, top: 8, zIndex: 2, padding: 0, border: 'none', background: 'none', cursor: 'pointer', transform: 'rotate(-1.5deg)', transformOrigin: 'left top', textAlign: 'left' }}>
          <MethodCard look={main.look} Icon={main.Icon} title={main.title} kind={main.kind} foot={main.foot} width={cardW} mastercard={main.mastercard} />
        </button>
      </div>

      {/* The other ways: tap one to go straight there */}
      <div role="list" aria-label={label} style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', display: 'flex', flexDirection: 'column', gap: 10, padding: '6px 0 10px' }}>
        {rest.map(m => (
          <button key={m.id} type="button" role="listitem" onClick={m.run} className="nan-home-hit"
            style={{ flexShrink: 0, width: '100%', minHeight: 68, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '0 14px 0 22px', borderRadius: 28, border: 'none', background: C.isDark ? C.surf2 : '#EEF1F8', color: C.text, fontFamily: F, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', textAlign: 'left', cursor: 'pointer' }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</span>
            {m.mastercard
              ? <span style={{ width: 52, height: 44, borderRadius: 14, background: C.isDark ? C.bg : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><span style={{ width: 34 }}><Mastercard width="100%" /></span></span>
              : <span style={{ width: 44, height: 44, borderRadius: 14, background: C.isDark ? C.bg : '#FFFFFF', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><m.Icon size={20} strokeWidth={2} aria-hidden /></span>}
          </button>
        ))}
      </div>

      <button onClick={main.run} className="nan-home-hit"
        style={{ flexShrink: 0, width: '100%', height: 56, borderRadius: 28, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {main.cta}
      </button>
    </div>
  )
}
