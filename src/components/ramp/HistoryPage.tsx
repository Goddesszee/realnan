/** Past bank transfers, newest first. Tap one to see where it stands. */
import { ArrowLeft } from 'lucide-react'
import { phaseLabel, type RampOrder, type RampPhase } from '../../lib/naira-ramp'

const F = "'Inter', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)', BDR = 'var(--nan-bdr)', TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const tone = (p: RampPhase) => (p === 'paid' ? '#10B981' : p === 'refunded' || p === 'expired' || p === 'failed' || p === 'refunding' ? '#EF4444' : 'var(--nan-blue)')
const fmt0 = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 0 })

export function HistoryPage({ orders, onBack, onOpen }: { orders: RampOrder[]; onBack: () => void; onOpen: (o: RampOrder) => void }) {
  const sorted = [...orders].sort((a, b) => b.createdAt - a.createdAt)
  const dayOf = (o: RampOrder) => new Date(o.createdAt).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })
  return (
    <div style={{ fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <button onClick={onBack} aria-label="Back" style={{ width: 36, height: 36, borderRadius: 10, border: `1px solid ${BDR}`, background: SURF, color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ArrowLeft size={17} /></button>
        <div style={{ fontSize: 18, fontWeight: 700, color: TEXT }}>Transfer history</div>
      </div>
      {sorted.length === 0 && <div style={{ padding: '40px 0', textAlign: 'center', fontSize: 14, color: T3 }}>No transfers yet</div>}
      {sorted.map((o, i) => {
        const header = i === 0 || dayOf(sorted[i - 1]) !== dayOf(o) ? dayOf(o) : ''
        return (
          <div key={o.id}>
            {header && <div style={{ fontSize: 13, color: T3, margin: '14px 2px 8px' }}>{header}</div>}
            <button onClick={() => onOpen(o)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px', marginBottom: 8, borderRadius: 16, border: `1px solid ${BDR}`, background: SURF, cursor: 'pointer', fontFamily: F }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.accountName}</span>
                <span style={{ display: 'block', fontSize: 13, color: T2, marginTop: 2 }}>{o.bankName || 'Bank'} ••{o.accountLast4}</span>
                <span style={{ display: 'block', fontSize: 12, color: tone(o.phase), marginTop: 3 }}>{phaseLabel(o.phase)}</span>
              </span>
              <span style={{ textAlign: 'right', flexShrink: 0 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: TEXT }}>-₦{fmt0(parseFloat(o.naira))}</span>
                <span style={{ display: 'block', fontSize: 12, color: T3, marginTop: 2 }}>{new Date(o.createdAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
