/** The virtual card: flat brand blue, the big Nαn logo with its tagline, a gold chip under it, the masked number ending in the last four digits, the cardholder and the Mastercard mark. */
import { Snowflake } from 'lucide-react'
import { NanMark } from '../NanMark'

/** Mastercard mark: two overlapping circles. The network shown on the card; change here if the issuer is different. */
export function Mastercard({ width = 54 }: { width?: number | string }) {
  return (
    <svg viewBox="0 0 48 30" width={width} style={{ display: 'block', height: 'auto' }} role="img" aria-label="Mastercard">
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
 * The virtual card. It shows the last four digits and the cardholder. The full number, expiry and CVV are drawn on the face only
 * while `reveal` is set, which the Cards page does after the person enters their PIN.
 * Everything is sized in `cqw` (1% of the card width) so the card keeps its proportions at any size.
 */
export function CardVisual({ single, frozen, last4, reveal, holder }: { single?: boolean; frozen?: boolean; /** Kept for callers; the card looks the same either way. */ muted?: boolean; /** The cardholder, printed bottom left. */ holder?: string; last4?: string; reveal?: CardFace | null }) {
  const spaced = reveal?.number ? reveal.number.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim() : ''
  const SANS = "'DM Sans', -apple-system, sans-serif"
  const left = '6.6cqw'
  return (
    <div style={{ width: '100%', containerType: 'inline-size' }}>
      <div style={{
        position: 'relative', overflow: 'hidden', width: '100%', aspectRatio: '1.586', borderRadius: '5.5cqw', boxSizing: 'border-box', color: '#fff',
        background: '#1259F5', boxShadow: '0 10px 24px rgba(18,89,245,0.22)', fontFamily: SANS,
      }}>
        {/* the logo, big, top left */}
        <NanMark height={0} color="#fff" style={{ position: 'absolute', left: '6.6cqw', top: '6.5cqw', width: '19cqw', height: 'auto' }} />
        {/* the tagline under the logo */}
        <div style={{ position: 'absolute', left: '6.6cqw', top: '20.6cqw', transform: 'translateY(-50%)', fontSize: '2.6cqw', fontWeight: 500, letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>Borderless payment</div>

        {/* the gold chip, left, under the tagline */}
        <div aria-hidden style={{ position: 'absolute', left, top: '26cqw', width: '13.5cqw', height: '10.3cqw', borderRadius: '2.1cqw', background: 'linear-gradient(135deg, #D8AE45 0%, #F8DA85 38%, #F3D27A 62%, #CFA03A 100%)', overflow: 'hidden' }}>
          <svg viewBox="0 0 42 32" width="100%" height="100%" style={{ display: 'block' }} preserveAspectRatio="none">
            <g stroke="rgba(110,76,8,0.75)" strokeWidth="1.1" fill="none"><path d="M0 11 H13 M29 11 H42 M0 21 H13 M29 21 H42 M21 0 V9 M21 23 V32" /><rect x="13" y="9" width="16" height="14" rx="4" /></g>
          </svg>
        </div>
        {single && <div style={{ position: 'absolute', right: '6.6cqw', top: '7cqw', fontSize: '2.6cqw', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.9)' }}>Single use</div>}

        {reveal ? (
          <>
            <div style={{ position: 'absolute', left, right: '6.6cqw', top: '45.5cqw', transform: 'translateY(-50%)', fontFamily: MONO, fontSize: '4.4cqw', fontWeight: 600, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{spaced || '•••• •••• •••• ••••'}</div>
            <div style={{ position: 'absolute', left, top: '50.8cqw', transform: 'translateY(-50%)', display: 'flex', gap: '5cqw', fontFamily: MONO, fontSize: '2.8cqw' }}>
              <span><span style={{ fontFamily: SANS, fontSize: '2cqw', letterSpacing: '0.1em', opacity: 0.7, marginRight: '1cqw' }}>EXP</span>{reveal.expiry || '--/--'}</span>
              <span><span style={{ fontFamily: SANS, fontSize: '2cqw', letterSpacing: '0.1em', opacity: 0.7, marginRight: '1cqw' }}>CVV</span>{reveal.cvv || '---'}</span>
            </div>
          </>
        ) : (
          /* •••• •••• •••• 5764 */
          <div style={{ position: 'absolute', left, top: '46cqw', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: '4.4cqw', fontSize: '5.4cqw', fontWeight: 500, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
            {[0, 1, 2].map(i => (
              <span key={i} aria-hidden style={{ display: 'inline-flex', gap: '0.6cqw' }}>
                {[0, 1, 2, 3].map(j => <span key={j} style={{ width: '1.4cqw', height: '1.4cqw', borderRadius: '50%', background: '#fff' }} />)}
              </span>
            ))}
            <span aria-label={`Card ending ${last4 ?? ''}`}>{last4 ?? '••••'}</span>
          </div>
        )}

        {holder && <div style={{ position: 'absolute', left, right: '24cqw', top: '56.4cqw', transform: 'translateY(-50%)', fontSize: '3.4cqw', fontWeight: 500, letterSpacing: '0.02em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{holder}</div>}
        <div style={{ position: 'absolute', right: '6.6cqw', bottom: '5.5cqw', width: '12cqw' }}><Mastercard width="100%" /></div>
        {frozen && (
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(6,24,74,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 600, fontSize: 16 }}>
            <Snowflake size={20} color="#fff" /> Frozen
          </div>
        )}
      </div>
    </div>
  )
}
