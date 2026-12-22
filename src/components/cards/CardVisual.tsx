/** The virtual card: black with NAN blue, the NAN logo as it appears in the app header, and the card network. */
import { Snowflake } from 'lucide-react'
import NanLogo from '../ui/Logo'

const NAN_BLUE = '#0B4FE0'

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

/** What a revealed card shows on its face. Kept in memory only. */
export interface CardFace { number?: string; expiry?: string; cvv?: string }

/**
 * The virtual card. It always shows the holder's name and the last four digits. The full number, expiry and CVV are drawn on the face only
 * while `reveal` is set, which the Cards page does after the person enters their PIN.
 */
export function CardVisual({ single, frozen, holder, last4, available, reveal }: { single?: boolean; frozen?: boolean; /** Kept for callers; the card looks the same either way. */ muted?: boolean; holder?: string; last4?: string; /** What can be spent on the card now, in dollars. */ available?: number; reveal?: CardFace | null }) {
  const spaced = reveal?.number ? reveal.number.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim() : ''
  const mono = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: '1.586', borderRadius: 22, boxSizing: 'border-box', color: '#fff',
      background: 'linear-gradient(140deg, #000000 0%, #07070A 50%, #101218 100%)',
      border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 8px 16px rgba(0,0,0,0.28)', fontFamily: "'DM Sans', -apple-system, sans-serif",
    }}>
      {/* NAN blue light sweeping across the card */}
      <svg aria-hidden="true" viewBox="0 0 320 202" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <defs>
          <linearGradient id="nan-sweep" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor={NAN_BLUE} stopOpacity="0" />
            <stop offset="0.55" stopColor={NAN_BLUE} stopOpacity="0.55" />
            <stop offset="1" stopColor="#3E78F0" stopOpacity="0.9" />
          </linearGradient>
        </defs>
        <path d="M0 202 C90 190 190 120 320 20 L320 110 C230 170 120 205 0 202 Z" fill="url(#nan-sweep)" opacity="0.5" />
        <path d="M120 202 C200 185 270 130 320 70 L320 140 C275 175 215 200 150 202 Z" fill={NAN_BLUE} opacity="0.5" />
      </svg>
      <div style={{ position: 'absolute', left: 22, top: 20 }}>
        <NanLogo size={30} color={NAN_BLUE} textColor="#FFFFFF" word="NAN" />
      </div>
      {/* the gold chip */}
      <div aria-hidden style={{ position: 'absolute', right: 22, top: 20, width: 42, height: 32, borderRadius: 7, background: 'linear-gradient(135deg, #F6DD8B 0%, #D4A83A 45%, #F3D77C 100%)', border: '1px solid rgba(120,85,10,0.55)', boxSizing: 'border-box', overflow: 'hidden' }}>
        <svg viewBox="0 0 42 32" width="42" height="32" style={{ display: 'block' }}>
          <g stroke="rgba(110,76,8,0.55)" strokeWidth="1" fill="none"><path d="M0 11 H42 M0 21 H42 M15 0 V32 M27 0 V32" /><rect x="13" y="9" width="16" height="14" rx="3" /></g>
        </svg>
      </div>
      {single && <div style={{ position: 'absolute', right: 74, top: 28, fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.8)' }}>Single use</div>}
      {reveal ? (
        <div style={{ position: 'absolute', left: 22, right: 22, top: '40%' }}>
          <div style={{ fontFamily: mono, fontSize: 'clamp(16px, 5.4vw, 21px)', fontWeight: 600, letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{spaced || '•••• •••• •••• ••••'}</div>
          <div style={{ display: 'flex', gap: 26, marginTop: 8, fontFamily: mono, fontSize: 14 }}>
            <span><span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 9, letterSpacing: '0.1em', opacity: 0.65, marginRight: 6 }}>EXP</span>{reveal.expiry || '--/--'}</span>
            <span><span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 9, letterSpacing: '0.1em', opacity: 0.65, marginRight: 6 }}>CVV</span>{reveal.cvv || '---'}</span>
          </div>
        </div>
      ) : (
        <>
          {available !== undefined && (
            <div style={{ position: 'absolute', left: 22, top: '33%' }}>
              <div style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.65)' }}>Available to spend</div>
              <div style={{ fontSize: 'clamp(24px, 8vw, 30px)', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>${available.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            </div>
          )}
          {last4 && <div style={{ position: 'absolute', left: 22, ...(available !== undefined ? { bottom: 44 } : { top: '42%' }), fontFamily: mono, fontSize: 14, letterSpacing: '0.1em', color: 'rgba(255,255,255,0.85)' }}>•••• •••• •••• {last4}</div>}
        </>
      )}
      <div style={{ position: 'absolute', left: 22, right: 96, bottom: 20, fontSize: 14, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.92)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {holder || (single ? 'Single use card' : 'Virtual Card')}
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
