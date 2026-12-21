/** A virtual card drawn like a real one: name, last four digits, balance and a frozen overlay. */
import { Snowflake, Wifi } from 'lucide-react'
import { money } from '../../lib/proxim-customer'

export function CardVisual({ name, last4, balance, frozen, single, muted }: { name?: string; last4?: string; balance?: number; frozen?: boolean; single?: boolean; muted?: boolean }) {
  return (
    <div style={{
      position: 'relative', overflow: 'hidden', borderRadius: 20, padding: '18px 20px', minHeight: 168, boxSizing: 'border-box', color: '#fff',
      background: muted ? 'linear-gradient(135deg, #64748B 0%, #94A3B8 100%)' : 'linear-gradient(135deg, #0B5FFF 0%, #1677FF 45%, #5AA2FF 100%)',
      boxShadow: '0 10px 24px rgba(22,119,255,0.25)', fontFamily: "'Inter', -apple-system, sans-serif",
      display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 12, opacity: 0.85, letterSpacing: '0.04em' }}>{single ? 'Single use' : 'Virtual USD card'}</div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || 'NAN card'}</div>
        </div>
        <Wifi size={22} style={{ transform: 'rotate(90deg)', opacity: 0.9 }} />
      </div>
      <div>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '0.18em', fontFamily: "'JetBrains Mono', 'SF Mono', Menlo, monospace" }}>•••• •••• •••• {last4 ?? '••••'}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 10 }}>
          <div>
            <div style={{ fontSize: 11, opacity: 0.8 }}>Balance</div>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{balance === undefined ? '$0.00' : money(balance)}</div>
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, fontStyle: 'italic', opacity: 0.95 }}>USD</div>
        </div>
      </div>
      {frozen && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
          <Snowflake size={18} /> Frozen
        </div>
      )}
    </div>
  )
}
