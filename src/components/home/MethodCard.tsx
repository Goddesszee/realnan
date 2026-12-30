import type { CSSProperties, ElementType } from 'react'
import { NanMark } from '../NanMark'
import { F } from './shared'

export type CardLook = 'blue' | 'white' | 'black'

/** The three faces of a Nαn card: brand blue, clean white, and deep black. Each has fine contour lines, like the pattern on a printed card. */
const LOOKS: Record<CardLook, { bg: string; ink: string; soft: string; tile: string; tileInk: string; lines: string; shadow: string; border: string }> = {
  blue: {
    bg: 'linear-gradient(135deg, #2A73FF 0%, #1259F5 48%, #0C3FBD 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.82)', tile: '#FFFFFF', tileInk: '#1259F5',
    lines: 'rgba(255,255,255,0.16)', shadow: '0 16px 30px rgba(18,89,245,0.28)', border: 'none',
  },
  white: {
    bg: 'linear-gradient(135deg, #FFFFFF 0%, #F1F4FA 100%)', ink: '#0B0D12', soft: '#5A6577', tile: '#1259F5', tileInk: '#FFFFFF',
    lines: 'rgba(18,89,245,0.11)', shadow: '0 16px 30px rgba(15,23,42,0.13)', border: '1px solid rgba(15,23,42,0.08)',
  },
  black: {
    bg: 'linear-gradient(135deg, #272E42 0%, #151926 52%, #0A0C12 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.72)', tile: '#1259F5', tileInk: '#FFFFFF',
    lines: 'rgba(255,255,255,0.09)', shadow: '0 16px 30px rgba(7,8,12,0.34)', border: '1px solid rgba(255,255,255,0.06)',
  },
}

export interface MethodCardProps {
  look: CardLook
  Icon: ElementType
  title: string
  /** A short line about the method, like "Visa · Mastercard". */
  kind: string
  /** The cost, like "1% fee", on the same line at the right. */
  foot?: string
  width: number
  /** A card waiting behind the front one: only its logo tile shows. */
  compact?: boolean
  style?: CSSProperties
}

/** One way to add money, drawn as a Nαn card. */
export function MethodCard({ look, Icon, title, kind, foot, width, compact, style }: MethodCardProps) {
  const L = LOOKS[look]
  const tile = width * 0.17
  return (
    <div
      style={{
        position: 'relative', width, height: width / 1.586, borderRadius: width * 0.08, overflow: 'hidden', boxSizing: 'border-box', padding: width * 0.055,
        background: L.bg, color: L.ink, border: L.border, boxShadow: L.shadow, fontFamily: F, userSelect: 'none', ...style,
      }}
    >
      <span aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `repeating-radial-gradient(circle at 88% 4%, ${L.lines} 0 1px, transparent 1px 8px)`, pointerEvents: 'none' }} />
      <span style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: width * 0.04 }}>
        <span style={{ width: tile, height: tile, borderRadius: tile * 0.3, background: L.tile, color: L.tileInk, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon size={tile * 0.46} strokeWidth={2} aria-hidden />
        </span>
        {!compact && <span style={{ fontSize: width * 0.068, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.1 }}>{title}</span>}
      </span>
      {!compact && (
        <span style={{ position: 'absolute', left: width * 0.055, right: width * 0.055, top: '55%', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: width * 0.05, color: L.soft }}>
          <span>{kind}</span>
          {foot && <span style={{ fontWeight: 600, color: L.ink, whiteSpace: 'nowrap' }}>{foot}</span>}
        </span>
      )}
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
