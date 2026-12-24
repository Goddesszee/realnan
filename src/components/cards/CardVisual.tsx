/** The virtual card: flat dashboard blue, the Nαn logo with its tagline, a gold chip opposite it, the last four digits, the cardholder and the card network. */
import { Snowflake } from 'lucide-react'
import { NanMark } from '../NanMark'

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
export function CardVisual({ single, frozen, last4, available, reveal, holder }: { single?: boolean; frozen?: boolean; /** Kept for callers; the card looks the same either way. */ muted?: boolean; /** The cardholder, printed bottom left. */ holder?: string; last4?: string; /** What can be spent on the card now, in dollars. */ available?: number; reveal?: CardFace | null }) {
  const spaced = reveal?.number ? reveal.number.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim() : ''
  const SANS = "'DM Sans', -apple-system, sans-serif"
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: '1.586', borderRadius: 24, boxSizing: 'border-box', color: '#fff',
      background: '#1259F5', containerType: 'inline-size',
      boxShadow: '0 18px 36px rgba(18,89,245,0.32), inset 0 0 0 1px rgba(255,255,255,0.10)', fontFamily: SANS,
    }}>
      {/* a soft sheen and a wide arc, so the flat blue still feels like a printed card */}
      <span aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(115deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 38%, rgba(255,255,255,0) 70%, rgba(255,255,255,0.07) 100%)' }} />
      <span aria-hidden style={{ position: 'absolute', right: '-22%', bottom: '-48%', width: '78%', aspectRatio: '1', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.14)' }} />

      {/* the logo and its tagline, top left */}
      <div style={{ position: 'absolute', left: '7%', top: '8%', width: '34%' }}>
        <NanMark height={0} color="#fff" style={{ width: '100%', height: 'auto' }} />
        <div style={{ marginTop: '9%', fontSize: 'clamp(8px, 3.5cqw, 13px)', fontWeight: 500, letterSpacing: '0.03em', color: 'rgba(255,255,255,0.92)', whiteSpace: 'nowrap' }}>Borderless payment</div>
      </div>

      {/* the gold chip, top right, opposite the logo */}
      <div aria-hidden style={{ position: 'absolute', right: '7%', top: '9%', width: '15%', aspectRatio: '42 / 32', borderRadius: '16%', background: 'linear-gradient(135deg, #D8AE45 0%, #F8DA85 38%, #F3D27A 62%, #CFA03A 100%)', boxShadow: '0 2px 6px rgba(0,0,0,0.22), inset 0 0 0 1px rgba(110,76,8,0.30)', overflow: 'hidden' }}>
        <svg viewBox="0 0 42 32" width="100%" height="100%" style={{ display: 'block' }} preserveAspectRatio="none">
          <g stroke="rgba(110,76,8,0.62)" strokeWidth="1.1" fill="none"><path d="M0 11 H13 M29 11 H42 M0 21 H13 M29 21 H42 M21 0 V9 M21 23 V32" /><rect x="13" y="9" width="16" height="14" rx="4" /></g>
        </svg>
      </div>
      {single && <div style={{ position: 'absolute', right: '7%', top: 'calc(9% + 15% * 32 / 42 + 8px)', fontSize: 10.5, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.88)' }}>Single use</div>}

      {reveal ? (
        <div style={{ position: 'absolute', left: '7%', right: '7%', top: '47%' }}>
          <div style={{ fontFamily: MONO, fontSize: 'clamp(16px, 5.4vw, 21px)', fontWeight: 600, letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{spaced || '•••• •••• •••• ••••'}</div>
          <div style={{ display: 'flex', gap: 26, marginTop: 8, fontFamily: MONO, fontSize: 14 }}>
            <span><span style={{ fontFamily: SANS, fontSize: 9, letterSpacing: '0.1em', opacity: 0.7, marginRight: 6 }}>EXP</span>{reveal.expiry || '--/--'}</span>
            <span><span style={{ fontFamily: SANS, fontSize: 9, letterSpacing: '0.1em', opacity: 0.7, marginRight: 6 }}>CVV</span>{reveal.cvv || '---'}</span>
          </div>
        </div>
      ) : (
        <>
          {available !== undefined && (
            <div style={{ position: 'absolute', left: '7%', top: '47%' }}>
              <div style={{ fontSize: 9.5, fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.75)' }}>Available to spend</div>
              <div style={{ fontSize: 'clamp(22px, 8cqw, 32px)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>${available.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            </div>
          )}
          {/* •••• •••• •••• 5764 */}
          <div style={{ position: 'absolute', left: '7%', bottom: holder ? '22%' : '11%', display: 'flex', alignItems: 'center', gap: '5cqw', fontSize: 'clamp(15px, 6.4cqw, 24px)', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
            {[0, 1, 2].map(i => (
              <span key={i} aria-hidden style={{ display: 'inline-flex', gap: '1.1cqw' }}>
                {[0, 1, 2, 3].map(j => <span key={j} style={{ width: '1.9cqw', height: '1.9cqw', minWidth: 4, minHeight: 4, borderRadius: '50%', background: '#fff' }} />)}
              </span>
            ))}
            <span aria-label={`Card ending ${last4 ?? ''}`} style={{ letterSpacing: '0.04em' }}>{last4 ?? '••••'}</span>
          </div>
        </>
      )}

      {holder && <div style={{ position: 'absolute', left: '7%', bottom: '9%', right: '30%', fontSize: 'clamp(10px, 4cqw, 15px)', fontWeight: 500, letterSpacing: '0.04em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{holder}</div>}
      <div style={{ position: 'absolute', right: '6%', bottom: '8%' }}><Mastercard /></div>
      {frozen && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,24,74,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 600, fontSize: 16 }}>
          <Snowflake size={20} color="#fff" /> Frozen
        </div>
      )}
    </div>
  )
}
