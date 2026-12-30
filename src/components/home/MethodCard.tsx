import type { CSSProperties, ElementType } from 'react'
import { NanMark } from '../NanMark'
import { F } from './shared'

export type CardLook = 'blue' | 'white' | 'black'

/** The three faces of a Nαn card: brand blue, clean white, and deep black. Each has its own fine ring pattern, like the lines on a printed card. */
const LOOKS: Record<CardLook, { bg: string; ink: string; soft: string; tile: string; tileInk: string; lines: string; shadow: string; border: string; mark: string }> = {
  blue: {
    bg: 'linear-gradient(135deg, #1B66FF 0%, #1259F5 46%, #0B3DB8 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.78)', tile: '#FFFFFF', tileInk: '#1259F5',
    lines: 'rgba(255,255,255,0.13)', shadow: '0 18px 36px rgba(18,89,245,0.34)', border: 'none', mark: '#FFFFFF',
  },
  white: {
    bg: 'linear-gradient(135deg, #FFFFFF 0%, #F3F6FC 100%)', ink: '#0B0D12', soft: '#5A6577', tile: '#1259F5', tileInk: '#FFFFFF',
    lines: 'rgba(18,89,245,0.10)', shadow: '0 18px 36px rgba(15,23,42,0.14)', border: '1px solid rgba(15,23,42,0.08)', mark: '#1259F5',
  },
  black: {
    bg: 'linear-gradient(135deg, #1B2030 0%, #10131C 52%, #07080C 100%)', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.7)', tile: '#1259F5', tileInk: '#FFFFFF',
    lines: 'rgba(255,255,255,0.08)', shadow: '0 18px 36px rgba(7,8,12,0.38)', border: '1px solid rgba(255,255,255,0.06)', mark: '#FFFFFF',
  },
}

export const lookOf = (look: CardLook) => LOOKS[look]

export interface MethodCardProps {
  look: CardLook
  Icon: ElementType
  title: string
  sub: string
  foot?: string
  width: number
  style?: CSSProperties
}

/** One way to add money, drawn as a Nαn card. */
export function MethodCard({ look, Icon, title, sub, foot, width, style }: MethodCardProps) {
  const L = LOOKS[look]
  return (
    <div
      style={{
        position: 'relative', width, height: width / 1.586, borderRadius: 24, overflow: 'hidden', boxSizing: 'border-box', padding: '5.5% 6%',
        background: L.bg, color: L.ink, border: L.border, boxShadow: L.shadow, fontFamily: F, userSelect: 'none', ...style,
      }}
    >
      {/* fine rings, like the pattern on a printed card */}
      <span aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `repeating-radial-gradient(circle at 92% 8%, ${L.lines} 0 1px, transparent 1px 9px)`, pointerEvents: 'none' }} />
      <span style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: width * 0.16, height: width * 0.16, borderRadius: width * 0.045, background: L.tile, color: L.tileInk, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 4px 10px rgba(0,0,0,0.14)' }}>
          <Icon size={width * 0.075} strokeWidth={2} aria-hidden />
        </span>
        <span style={{ fontSize: Math.max(17, width * 0.068), fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15 }}>{title}</span>
      </span>
      <span style={{ position: 'absolute', left: '6%', bottom: '14%', right: '30%', fontSize: Math.max(12, width * 0.044), lineHeight: 1.35, color: L.soft }}>{sub}</span>
      {foot && <span style={{ position: 'absolute', left: '6%', bottom: '5.5%', fontSize: Math.max(11, width * 0.04), fontWeight: 600, letterSpacing: '0.01em', color: L.ink }}>{foot}</span>}
      <NanMark height={width * 0.1} color={L.mark} style={{ position: 'absolute', right: '6%', bottom: '6%', opacity: 0.95 }} />
    </div>
  )
}
