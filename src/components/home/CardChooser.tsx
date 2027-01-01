import { useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import type { CardLook } from './MethodCard'
import { NanMark } from '../NanMark'
import { Mastercard } from '../cards/CardVisual'

export interface ChooserMethod {
  id: string
  look: CardLook
  Icon: ElementType
  /** One or two words under the round button, like "Bank". */
  tab: string
  title: string
  /** A short line on the card, like "Naira · USD · EUR". */
  kind: string
  /** The longer line under the big title. */
  sub: string
  /** What it costs, at the bottom of the card. */
  foot?: string
  /** The words on the big button. */
  cta: ReactNode
  run: () => void
  /** Draw the Mastercard mark on the card. */
  mastercard?: boolean
}

const FACE: Record<CardLook, { bg: string; ink: string; soft: string; logo: string; shadow: string; border: string }> = {
  blue: { bg: '#1259F5', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.82)', logo: '#FFFFFF', shadow: '0 26px 50px rgba(18,89,245,0.30)', border: 'none' },
  white: { bg: '#FFFFFF', ink: '#0B0D12', soft: '#5A6577', logo: '#1259F5', shadow: '0 26px 50px rgba(15,23,42,0.16)', border: '1px solid rgba(15,23,42,0.09)' },
  black: { bg: 'linear-gradient(160deg, #1D2232 0%, #0B0D13 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.74)', logo: '#FFFFFF', shadow: '0 26px 50px rgba(7,8,12,0.34)', border: '1px solid rgba(255,255,255,0.06)' },
}
const RATIO = 0.61 // card width / height

/** A tall Nαn card: the logo and tagline, the gold chip, and the way to add money where the card number would be. */
function TallCard({ m, width, back }: { m: ChooserMethod; width: number; back?: boolean }) {
  const L = FACE[m.look]
  const long = m.title.length > 14
  return (
    <div style={{ width, containerType: 'inline-size', fontFamily: F, userSelect: 'none' }}>
      <div style={{ position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: `${RATIO}`, borderRadius: '13cqw', boxSizing: 'border-box', color: L.ink, background: back ? 'linear-gradient(160deg, #16203D 0%, #0A1024 100%)' : L.bg, border: back ? 'none' : L.border, boxShadow: L.shadow }}>
        {!back && (
          <>
            <NanMark height={0} color={L.logo} style={{ position: 'absolute', left: '8cqw', top: '9cqw', width: '30cqw', height: 'auto' }} />
            <div style={{ position: 'absolute', left: '8cqw', top: '41cqw', fontSize: '4.6cqw', fontWeight: 500, letterSpacing: '0.01em', whiteSpace: 'nowrap', color: m.look === 'white' ? '#1259F5' : '#fff' }}>Borderless payment</div>
            <div aria-hidden style={{ position: 'absolute', left: '8cqw', top: '66cqw', width: '23cqw', height: '17.5cqw', borderRadius: '4cqw', background: 'linear-gradient(135deg, #D8AE45 0%, #F8DA85 38%, #F3D27A 62%, #CFA03A 100%)', overflow: 'hidden' }}>
              <svg viewBox="0 0 42 32" width="100%" height="100%" style={{ display: 'block' }} preserveAspectRatio="none">
                <g stroke="rgba(110,76,8,0.75)" strokeWidth="1.1" fill="none"><path d="M0 11 H13 M29 11 H42 M0 21 H13 M29 21 H42 M21 0 V9 M21 23 V32" /><rect x="13" y="9" width="16" height="14" rx="4" /></g>
              </svg>
            </div>
            {m.mastercard && <div style={{ position: 'absolute', right: '8cqw', top: '10cqw', width: '20cqw' }}><Mastercard width="100%" /></div>}
            <div style={{ position: 'absolute', left: '8cqw', right: '6cqw', top: '103cqw', fontSize: long ? '7.6cqw' : '9.8cqw', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.title}</div>
            <div style={{ position: 'absolute', left: '8cqw', right: '6cqw', top: '118cqw', fontSize: '5.4cqw', color: L.soft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.kind}</div>
            {m.foot && <div style={{ position: 'absolute', left: '8cqw', bottom: '9cqw', fontSize: '5cqw', fontWeight: 700 }}>{m.foot}</div>}
          </>
        )}
      </div>
    </div>
  )
}

/**
 * Every way to add money on one page that fits the screen: a tall Nαn card that shows the way you picked (another card peeks out behind it),
 * a row of round buttons to pick it, and one big button that continues with it.
 */
export function CardChooser({ C, methods, onClose, label, title = 'Add money' }: { C: NanTheme; methods: ChooserMethod[]; onClose: () => void; label: string; title?: string }) {
  const [at, setAt] = useState(0)
  const main = methods[Math.min(at, methods.length - 1)]
  const behind = methods[(at + 1) % methods.length]
  const stage = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 340, h: 420 })
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    read()
    const ro = new ResizeObserver(read); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // The card is as big as the space allows, leaving room for it to tilt.
  const cardW = Math.round(Math.max(150, Math.min(box.w * 0.64, box.h * 0.9 * RATIO)))
  const cardH = cardW / RATIO

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', height: 'calc(100dvh - var(--nan-nav-h, 0px) - var(--nan-desk-top, 0px) - 28px)', minHeight: 420 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, height: 56, flexShrink: 0 }}>
        <button type="button" onClick={onClose} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 22, border: 'none', background: C.isDark ? C.surf2 : '#EEF1F8', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: C.text }}>{title}</h1>
      </div>

      {/* The card you picked, tilted, with another one behind it */}
      <div ref={stage} style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        <div aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(calc(-50% + ${cardW * 0.14}px), calc(-50% + ${cardH * 0.02}px)) rotate(6deg)`, pointerEvents: 'none' }}>
          <TallCard m={behind} width={cardW} back />
        </div>
        <button type="button" onClick={main.run} aria-label={`${main.title}. ${main.sub}`}
          style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(calc(-50% - ${cardW * 0.04}px), -50%) rotate(-4deg)`, padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}>
          <TallCard m={main} width={cardW} />
        </button>
      </div>

      {/* Pick a way */}
      <div role="tablist" aria-label={label} style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', padding: '14px 4px 16px' }}>
        {methods.map((m, i) => {
          const on = i === at
          return (
            <button key={m.id} type="button" role="tab" aria-selected={on} onClick={() => setAt(i)}
              style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontFamily: F, color: C.text }}>
              <span style={{ width: 'clamp(52px, 8dvh, 60px)', height: 'clamp(52px, 8dvh, 60px)', borderRadius: '50%', background: on ? '#1259F5' : C.isDark ? C.surf2 : '#EEF1F8', color: on ? '#fff' : '#1259F5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <m.Icon size={24} strokeWidth={2} aria-hidden />
              </span>
              <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap' }}>{m.tab}</span>
            </button>
          )
        })}
      </div>

      <button onClick={main.run} className="nan-home-hit"
        style={{ flexShrink: 0, width: '100%', height: 57, borderRadius: 29, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {main.cta}
      </button>
    </div>
  )
}
