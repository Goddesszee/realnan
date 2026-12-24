/** The virtual card: NAN blue, the NAN logo, the balance you can spend, the last four digits and the card network. */
import { Snowflake } from 'lucide-react'
import NanLogo from '../ui/Logo'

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

const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

/**
 * The virtual card. It shows the balance and the last four digits. The full number, expiry and CVV are drawn on the face only
 * while `reveal` is set, which the Cards page does after the person enters their PIN.
 */
export function CardVisual({ single, frozen, last4, available, reveal }: { single?: boolean; frozen?: boolean; /** Kept for callers; the card looks the same either way. */ muted?: boolean; /** Kept for callers; the name is shown in the card list, not on the card. */ holder?: string; last4?: string; /** What can be spent on the card now, in dollars. */ available?: number; reveal?: CardFace | null }) {
  const spaced = reveal?.number ? reveal.number.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim() : ''
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: '1.586', borderRadius: 24, boxSizing: 'border-box', color: '#fff',
      background: 'linear-gradient(150deg, #0B5CEB 0%, #0B4FE0 48%, #0838A6 100%)',
      boxShadow: '0 14px 28px rgba(11,79,224,0.28)', fontFamily: "'DM Sans', -apple-system, sans-serif",
    }}>
      {/* soft shapes, like a printed card */}
      <span aria-hidden style={{ position: 'absolute', right: '-18%', top: '-30%', width: '66%', aspectRatio: '1', borderRadius: '50%', background: 'rgba(255,255,255,0.10)' }} />
      <span aria-hidden style={{ position: 'absolute', left: '34%', top: '-20%', width: '16%', height: '150%', background: 'rgba(255,255,255,0.05)', transform: 'rotate(22deg)' }} />

      <div style={{ position: 'absolute', left: '7%', top: '9%' }}>
        <NanLogo size={28} color="rgba(255,255,255,0.20)" textColor="#FFFFFF" />
      </div>
      {/* the gold chip */}
      <div aria-hidden style={{ position: 'absolute', right: '7%', top: '9%', width: 42, height: 32, borderRadius: 7, background: 'linear-gradient(135deg, #F6DD8B 0%, #D4A83A 45%, #F3D77C 100%)', border: '1px solid rgba(120,85,10,0.55)', boxSizing: 'border-box', overflow: 'hidden' }}>
        <svg viewBox="0 0 42 32" width="42" height="32" style={{ display: 'block' }}>
          <g stroke="rgba(110,76,8,0.55)" strokeWidth="1" fill="none"><path d="M0 11 H42 M0 21 H42 M15 0 V32 M27 0 V32" /><rect x="13" y="9" width="16" height="14" rx="3" /></g>
        </svg>
      </div>
      {single && <div style={{ position: 'absolute', right: 'calc(7% + 54px)', top: 'calc(9% + 8px)', fontSize: 10.5, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.85)' }}>Single use</div>}

      {reveal ? (
        <div style={{ position: 'absolute', left: '7%', right: '7%', top: '40%' }}>
          <div style={{ fontFamily: MONO, fontSize: 'clamp(16px, 5.4vw, 21px)', fontWeight: 600, letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{spaced || '•••• •••• •••• ••••'}</div>
          <div style={{ display: 'flex', gap: 26, marginTop: 8, fontFamily: MONO, fontSize: 14 }}>
            <span><span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 9, letterSpacing: '0.1em', opacity: 0.7, marginRight: 6 }}>EXP</span>{reveal.expiry || '--/--'}</span>
            <span><span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 9, letterSpacing: '0.1em', opacity: 0.7, marginRight: 6 }}>CVV</span>{reveal.cvv || '---'}</span>
          </div>
        </div>
      ) : available !== undefined && (
        <div style={{ position: 'absolute', left: '7%', top: '36%' }}>
          <div style={{ fontSize: 10, fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.72)' }}>Available to spend</div>
          <div style={{ fontSize: 'clamp(28px, 9vw, 36px)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>${available.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
      )}

      {!reveal && (
        <div style={{ position: 'absolute', left: '7%', bottom: '9%', fontFamily: MONO, fontSize: 14, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.88)' }}>
          •••• •••• •••• {last4 ?? '••••'}
        </div>
      )}
      <div style={{ position: 'absolute', right: '6%', bottom: '8%' }}><Mastercard /></div>
      {frozen && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,24,74,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 600, fontSize: 16 }}>
          <Snowflake size={20} color="#fff" /> Frozen
        </div>
      )}
    </div>
  )
}
