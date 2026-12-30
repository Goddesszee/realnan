import type { CSSProperties, ElementType } from 'react'
import { NanMark } from '../NanMark'
import { Mastercard } from '../cards/CardVisual'
import { F } from './shared'

export type CardLook = 'blue' | 'white' | 'black'

/** The faces of a Nαn card: the brand blue of the virtual card, a clean white one, and a deep black one. Same layout as the real card in Cards. */
const LOOKS: Record<CardLook, { bg: string; ink: string; soft: string; logo: string; tile: string; tileInk: string; shadow: string; border: string }> = {
  blue: { bg: '#1259F5', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.8)', logo: '#FFFFFF', tile: '#FFFFFF', tileInk: '#1259F5', shadow: '0 14px 28px rgba(18,89,245,0.28)', border: 'none' },
  white: { bg: '#FFFFFF', ink: '#0B0D12', soft: '#5A6577', logo: '#1259F5', tile: '#1259F5', tileInk: '#FFFFFF', shadow: '0 14px 28px rgba(15,23,42,0.14)', border: '1px solid rgba(15,23,42,0.09)' },
  black: { bg: 'linear-gradient(145deg, #1D2232 0%, #0B0D13 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.72)', logo: '#FFFFFF', tile: '#1259F5', tileInk: '#FFFFFF', shadow: '0 14px 28px rgba(7,8,12,0.34)', border: '1px solid rgba(255,255,255,0.06)' },
}

export interface MethodCardProps {
  look: CardLook
  Icon: ElementType
  title: string
  /** A short line under the title, like "Naira · USD · EUR". */
  kind: string
  /** The cost, like "1% fee", at the right of that line. */
  foot?: string
  width: number
  /** The Mastercard mark instead of the icon, for the card that is a Mastercard. */
  mastercard?: boolean
  /** A card waiting behind the front one: only the logo, tagline and chip show. */
  compact?: boolean
  style?: CSSProperties
}

/** One way to add or send money, drawn as the Nαn card: the big logo and tagline, the gold chip, and the method where the card number would be. */
export function MethodCard({ look, Icon, title, kind, foot, width, mastercard, compact, style }: MethodCardProps) {
  const L = LOOKS[look]
  const left = '6.6cqw'
  return (
    <div style={{ width, containerType: 'inline-size', fontFamily: F, userSelect: 'none', ...style }}>
      <div style={{ position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: '1.586', borderRadius: '5.5cqw', boxSizing: 'border-box', color: L.ink, background: L.bg, border: L.border, boxShadow: L.shadow }}>
        <NanMark height={0} color={L.logo} style={{ position: 'absolute', left, top: '6.5cqw', width: '19cqw', height: 'auto' }} />
        <div style={{ position: 'absolute', left, top: '20.6cqw', transform: 'translateY(-50%)', fontSize: '2.6cqw', fontWeight: 500, letterSpacing: '0.02em', whiteSpace: 'nowrap', color: look === 'white' ? '#1259F5' : '#fff' }}>Borderless payment</div>
        <div aria-hidden style={{ position: 'absolute', left, top: '26cqw', width: '13.5cqw', height: '10.3cqw', borderRadius: '2.1cqw', background: 'linear-gradient(135deg, #D8AE45 0%, #F8DA85 38%, #F3D27A 62%, #CFA03A 100%)', overflow: 'hidden' }}>
          <svg viewBox="0 0 42 32" width="100%" height="100%" style={{ display: 'block' }} preserveAspectRatio="none">
            <g stroke="rgba(110,76,8,0.75)" strokeWidth="1.1" fill="none"><path d="M0 11 H13 M29 11 H42 M0 21 H13 M29 21 H42 M21 0 V9 M21 23 V32" /><rect x="13" y="9" width="16" height="14" rx="4" /></g>
          </svg>
        </div>
        {!compact && (
          <>
            <div style={{ position: 'absolute', right: left, top: '6.5cqw' }}>
              {mastercard ? <div style={{ width: '13cqw' }}><Mastercard width="100%" /></div>
                : <span style={{ width: '11.5cqw', height: '11.5cqw', borderRadius: '3.2cqw', background: L.tile, color: L.tileInk, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon style={{ width: '5.6cqw', height: '5.6cqw' }} strokeWidth={2} aria-hidden /></span>}
            </div>
            <div style={{ position: 'absolute', left: '23.5cqw', right: left, top: '26cqw', fontSize: '5.2cqw', fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
            <div style={{ position: 'absolute', left: '23.5cqw', right: left, top: '33.4cqw', display: 'flex', justifyContent: 'space-between', gap: '2cqw', fontSize: '3.1cqw', color: L.soft, whiteSpace: 'nowrap' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{kind}</span>
              {foot && <span style={{ fontWeight: 600, color: L.ink }}>{foot}</span>}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** The Nαn wallet pouch that sits in front of the cards: dark leather with a stitched edge, the Nαn mark and a blue snap tab. Decoration only. */
export function NanPouch({ width, height, style }: { width: number; height: number; style?: CSSProperties }) {
  return (
    <div aria-hidden style={{ position: 'relative', width, height, borderRadius: height * 0.2, background: 'linear-gradient(160deg, #2B3347 0%, #161B28 55%, #0C0F17 100%)', boxShadow: '0 22px 38px rgba(8,10,16,0.36), inset 0 1px 0 rgba(255,255,255,0.08)', pointerEvents: 'none', ...style }}>
      <span style={{ position: 'absolute', inset: height * 0.07, borderRadius: height * 0.14, border: '1.5px dashed rgba(255,255,255,0.18)' }} />
      <span style={{ position: 'absolute', left: width * 0.09, top: '50%', transform: 'translateY(-50%)' }}><NanMark height={height * 0.34} color="#FFFFFF" /></span>
      <span style={{ position: 'absolute', right: -1, top: '20%', width: width * 0.24, height: height * 0.4, borderRadius: `${height * 0.2}px ${height * 0.08}px ${height * 0.08}px ${height * 0.2}px`, background: 'linear-gradient(135deg, #3B82FF, #1259F5 60%, #0C3FBD)', boxShadow: '0 4px 10px rgba(18,89,245,0.4)' }}>
        <span style={{ position: 'absolute', left: '22%', top: '50%', width: height * 0.16, height: height * 0.16, marginTop: -height * 0.08, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #FFFFFF, #CFE0FF 70%)', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
      </span>
    </div>
  )
}
