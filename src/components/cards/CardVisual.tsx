/** The virtual card: black with NAN blue, the NAN logo as it appears in the app header, and the card network. */
import { Snowflake } from 'lucide-react'
import NanLogo from '../ui/Logo'

const NAN_BLUE = '#1677FF'

/** Mastercard mark: two overlapping circles. The network shown on the card; change here if the issuer is different. */
export function Mastercard({ width = 54 }: { width?: number }) {
  return (
    <svg viewBox="0 0 48 30" width={width} height={width * 0.625} role="img" aria-label="Mastercard">
      <circle cx="17" cy="15" r="14" fill="#EB001B" />
      <circle cx="31" cy="15" r="14" fill="#F79E1B" />
      <path d="M24 3.7a14 14 0 0 1 0 22.6 14 14 0 0 1 0-22.6Z" fill="#FF5F00" />
    </svg>
  )
}

export function CardVisual({ single, frozen, muted }: { single?: boolean; frozen?: boolean; muted?: boolean }) {
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: '1.586', borderRadius: 22, boxSizing: 'border-box', color: '#fff',
      background: muted ? 'linear-gradient(135deg, #1B1B1F 0%, #2A2A30 100%)' : 'linear-gradient(140deg, #000000 0%, #07070A 50%, #101218 100%)',
      border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 14px 30px rgba(0,0,0,0.45)', fontFamily: "'Inter', -apple-system, sans-serif",
    }}>
      {/* NAN blue light sweeping across the card */}
      <svg aria-hidden="true" viewBox="0 0 320 202" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <defs>
          <linearGradient id="nan-sweep" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor={NAN_BLUE} stopOpacity="0" />
            <stop offset="0.55" stopColor={NAN_BLUE} stopOpacity="0.55" />
            <stop offset="1" stopColor="#5AA2FF" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <path d="M0 202 C90 190 190 120 320 20 L320 110 C230 170 120 205 0 202 Z" fill="url(#nan-sweep)" opacity="0.5" />
        <path d="M120 202 C200 185 270 130 320 70 L320 140 C275 175 215 200 150 202 Z" fill={NAN_BLUE} opacity="0.5" />
      </svg>
      <div style={{ position: 'absolute', left: 22, top: 20 }}>
        <NanLogo size={30} color={NAN_BLUE} textColor="#FFFFFF" />
      </div>
      <div style={{ position: 'absolute', left: 22, bottom: 20, fontSize: 15, fontStyle: 'italic', fontWeight: 600, letterSpacing: '0.01em', color: 'rgba(255,255,255,0.9)' }}>
        {single ? 'Single use card' : 'Virtual Card'}
      </div>
      <div style={{ position: 'absolute', right: 20, bottom: 16 }}><Mastercard /></div>
      {frozen && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(8,10,16,0.68)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}>
          <Snowflake size={20} color={NAN_BLUE} /> Frozen
        </div>
      )}
    </div>
  )
}
