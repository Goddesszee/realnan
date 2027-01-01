/** Past bank transfers, newest first. Tap one to see where it stands. */
import { BrandLockup } from '../BrandLockup'
import type { RampOrder, RampPhase } from '../../lib/naira-ramp'
import { useBankLogos } from '../../lib/bank-logos'
import { BankLogo } from './BankLogo'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)', BDR = 'var(--nan-bdr)', TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const tone = (p: RampPhase) => (p === 'paid' ? '#10B981' : p === 'refunded' || p === 'expired' || p === 'failed' || p === 'refunding' || p === 'cancelled' ? '#EF4444' : 'var(--nan-blue)')
/** Sent is green, failed and refunded are red, anything still on its way is blue. */
const BADGE: Record<RampPhase, string> = { paid: 'Sent', processing: 'Paying', awaiting_deposit: 'Pending', refunding: 'Refunding', refunded: 'Refunded', expired: 'Expired', failed: 'Failed', cancelled: 'Cancelled' }
const fmt0 = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 0 })

export function HistoryPage({ orders, onOpen }: { orders: RampOrder[]; onOpen: (o: RampOrder) => void }) {
  const logoOf = useBankLogos()
  const sorted = [...orders].sort((a, b) => b.createdAt - a.createdAt)
  const dayOf = (o: RampOrder) => new Date(o.createdAt).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })
  return (
    <div style={{ fontFamily: F }}>
      {sorted.length === 0 && <div style={{ padding: '40px 0', textAlign: 'center', fontSize: 14, color: T3 }}><div style={{ marginBottom: 16 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={32} /></div>No transfers yet</div>}
      {sorted.map((o, i) => {
        const header = i === 0 || dayOf(sorted[i - 1]) !== dayOf(o) ? dayOf(o) : ''
        return (
          <div key={o.id}>
            {header && <div style={{ fontSize: 13, fontWeight: 600, color: T3, margin: '10px 2px 6px' }}>{header}</div>}
            <button onClick={() => onOpen(o)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '11px 14px', marginBottom: 8, borderRadius: 18, border: `1px solid ${BDR}`, background: SURF, cursor: 'pointer', fontFamily: F }}>
              <BankLogo name={o.bankName || 'Bank'} src={logoOf({ code: o.institution, name: o.bankName })} size={40} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.accountName}</span>
                <span style={{ display: 'block', fontSize: 13, color: T2, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.bankName || 'Bank'} ••{o.accountLast4} · {new Date(o.createdAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
              <span style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                <span style={{ fontSize: 15, fontWeight: 600, color: o.phase === 'paid' ? tone('paid') : o.phase === 'failed' ? tone('failed') : TEXT, fontVariantNumeric: 'tabular-nums' }}>-₦{fmt0(parseFloat(o.naira))}</span>
                <span style={{ fontSize: 11.5, fontWeight: 600, padding: '2px 9px', borderRadius: 999, color: tone(o.phase), background: `color-mix(in srgb, ${tone(o.phase)} 14%, transparent)` }}>{BADGE[o.phase]}</span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
