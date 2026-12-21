/** A virtual card drawn like a real one: black, with the NAN mark in NAN blue, balance, last four digits and the card network. */
import { Snowflake } from 'lucide-react'
import { money } from '../../lib/proxim-customer'

const NAN_BLUE = '#1677FF'

/** Mastercard mark: two overlapping circles. The network shown on the card; change here if the issuer is different. */
function Mastercard() {
  return (
    <svg viewBox="0 0 48 30" width={46} height={29} role="img" aria-label="Mastercard">
      <circle cx="17" cy="15" r="14" fill="#EB001B" />
      <circle cx="31" cy="15" r="14" fill="#F79E1B" />
      <path d="M24 3.7a14 14 0 0 1 0 22.6 14 14 0 0 1 0-22.6Z" fill="#FF5F00" />
    </svg>
  )
}

export function CardVisual({ name, last4, balance, frozen, muted }: { name?: string; last4?: string; balance?: number; frozen?: boolean; single?: boolean; muted?: boolean }) {
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', borderRadius: 20, padding: '18px 20px', minHeight: 176, boxSizing: 'border-box', color: '#fff',
      background: muted ? 'linear-gradient(135deg, #1F2937 0%, #374151 100%)' : 'linear-gradient(135deg, #000000 0%, #0B0B0F 55%, #15171C 100%)',
      border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 10px 24px rgba(0,0,0,0.30)', fontFamily: "'Inter', -apple-system, sans-serif",
      display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    }}>
      <div aria-hidden="true" style={{ position: 'absolute', right: -50, top: -50, width: 170, height: 170, borderRadius: '50%', background: `radial-gradient(circle, ${NAN_BLUE}40 0%, transparent 70%)` }} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: NAN_BLUE }}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 324 480" width={15} height={22} aria-hidden="true">
            <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill={NAN_BLUE} />
            <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill={NAN_BLUE} />
          </svg>
          <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: '0.05em' }}>NAN</span>
        </div>
        {name && <span style={{ fontSize: 12, opacity: 0.65, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>}
      </div>
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em' }}>{balance === undefined ? '$0.00' : money(balance)}</div>
          <div style={{ fontSize: 13, opacity: 0.65, marginTop: 2, letterSpacing: '0.08em' }}>•••• {last4 ?? '••••'}</div>
        </div>
        <Mastercard />
      </div>
      {frozen && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
          <Snowflake size={18} color={NAN_BLUE} /> Frozen
        </div>
      )}
    </div>
  )
}
