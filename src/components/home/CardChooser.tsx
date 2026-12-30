import { useState, type ElementType, type ReactNode } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import { NanMark } from '../NanMark'
import { RoundBack } from '../ui/RoundBack'
import { Mastercard } from '../cards/CardVisual'

export type CardLook = 'blue' | 'white' | 'black'

/** The face of the open card: the brand blue, a clean white one, or deep black. */
const FACE: Record<CardLook, { bg: string; ink: string; soft: string; line: string; tile: string; tileInk: string; logo: string; border: string }> = {
  blue: { bg: '#1259F5', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.86)', line: 'rgba(255,255,255,0.28)', tile: '#FFFFFF', tileInk: '#1259F5', logo: '#FFFFFF', border: 'none' },
  white: { bg: '#FFFFFF', ink: '#0B0D12', soft: '#5A6577', line: 'rgba(15,23,42,0.10)', tile: '#1259F5', tileInk: '#FFFFFF', logo: '#1259F5', border: '1px solid rgba(15,23,42,0.10)' },
  black: { bg: 'linear-gradient(145deg, #1D2232 0%, #0B0D13 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.78)', line: 'rgba(255,255,255,0.18)', tile: '#FFFFFF', tileInk: '#1259F5', logo: '#FFFFFF', border: '1px solid rgba(255,255,255,0.06)' },
}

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
 * Every way to add money, as one page: the open option is a full Nαn card (title, chip, what it is, the logo and the cost), the others are
 * quiet rows under it. Tap a row to open it; the big button runs the open one.
 */
export function CardChooser({ C, methods, onClose, label, title = 'Add money' }: { C: NanTheme; methods: ChooserMethod[]; onClose: () => void; label: string; title?: string }) {
  const [sel, setSel] = useState(0)
  const idx = Math.min(sel, methods.length - 1)
  const cur = methods[idx]
  const tile = (bg: string, ink: string, m: ChooserMethod, size: number) => (
    <span style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: bg, color: ink, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <m.Icon size={Math.round(size * 0.46)} strokeWidth={2} aria-hidden />
    </span>
  )

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', height: 'calc(100dvh - var(--nan-nav-h, 0px) - var(--nan-desk-top, 0px) - 28px)', minHeight: 420 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0 }}>
        <RoundBack onClick={onClose} />
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>{title}</div>
      </div>

      <div role="listbox" aria-label={label} style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', display: 'flex', flexDirection: 'column', gap: 10, padding: '6px 0 10px' }}>
        {methods.map((m, i) => {
          const on = i === idx
          const F2 = FACE[m.look]
          if (!on) {
            return (
              <button key={m.id} type="button" role="option" aria-selected={false} onClick={() => setSel(i)} className="nan-home-hit"
                style={{ flexShrink: 0, width: '100%', minHeight: 72, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '0 16px 0 22px', borderRadius: 28, border: 'none', background: C.isDark ? C.surf2 : '#EEF1F8', color: C.text, fontFamily: F, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', textAlign: 'left', cursor: 'pointer' }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</span>
                {m.mastercard ? <span style={{ width: 52, height: 44, borderRadius: 14, background: C.isDark ? C.bg : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><span style={{ width: 34 }}><Mastercard width="100%" /></span></span> : tile(C.isDark ? C.bg : '#FFFFFF', C.blue, m, 44)}
              </button>
            )
          }
          return (
            <div key={m.id} role="option" aria-selected style={{ flexShrink: 0, borderRadius: 28, padding: '18px 20px 14px', boxSizing: 'border-box', background: F2.bg, color: F2.ink, border: F2.border, boxShadow: m.look === 'white' ? '0 10px 24px rgba(15,23,42,0.10)' : '0 14px 28px rgba(18,89,245,0.22)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 21, fontWeight: 600, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</div>
                  <div style={{ fontSize: 12.5, color: F2.soft, marginTop: 2 }}>{m.kind}</div>
                </div>
                {m.mastercard ? <span style={{ width: 52, height: 44, borderRadius: 14, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><span style={{ width: 34 }}><Mastercard width="100%" /></span></span> : tile(F2.tile, F2.tileInk, m, 48)}
              </div>
              <div aria-hidden style={{ width: 42, height: 32, borderRadius: 8, margin: '16px 0 12px', background: 'linear-gradient(135deg, #D8AE45 0%, #F8DA85 38%, #F3D27A 62%, #CFA03A 100%)' }} />
              <div style={{ fontSize: 15, lineHeight: 1.4, color: F2.ink }}>{m.sub}</div>
              <div style={{ height: 1, background: F2.line, margin: '14px 0 12px' }} />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <NanMark height={26} color={F2.logo} />
                {m.foot && <span style={{ fontSize: 13, fontWeight: 500, color: F2.soft }}>{m.foot}</span>}
              </div>
            </div>
          )
        })}
      </div>

      <button onClick={cur.run} className="nan-home-hit"
        style={{ flexShrink: 0, width: '100%', height: 56, borderRadius: 28, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {cur.cta}
      </button>
    </div>
  )
}
