/** Past bank transfers, newest first. Tap one to see where it stands. */
import { BrandLockup } from '../BrandLockup'
import { phaseLabel, type RampOrder, type RampPhase } from '../../lib/naira-ramp'
import { useBankLogos } from '../../lib/bank-logos'
import { BankLogo } from './BankLogo'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)', BDR = 'var(--nan-bdr)', TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const tone = (p: RampPhase) => (p === 'paid' ? '#10B981' : p === 'refunded' || p === 'expired' || p === 'failed' || p === 'refunding' ? '#EF4444' : 'var(--nan-blue)')
const fmt0 = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 0 })

export function HistoryPage({ orders, onOpen }: { orders: RampOrder[]; onOpen: (o: RampOrder) => void }) {
  const logoOf = useBankLogos()
  const sorted = [...orders].sort((a, b) => b.createdAt - a.createdAt)
  const dayOf = (o: RampOrder) => new Date(o.createdAt).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })
  return (
    <div style={{ fontFamily: F }}>
      {sorted.length > 0 && (() => {
        // How your own transfers went: finished ones only, so a payment still on its way is not counted against anyone.
        const done = sorted.filter(o => o.phase === 'paid' || o.phase === 'failed' || o.phase === 'refunded')
        const paid = done.filter(o => o.phase === 'paid').length
        return done.length ? <div style={{ margin: '0 2px 4px', fontSize: 13, color: T2 }}><b style={{ color: tone('paid') }}>{Math.round((paid / done.length) * 100)}%</b> of your transfers went through ({paid} of {done.length})</div> : null
      })()}
      {sorted.length === 0 && <div style={{ padding: '40px 0', textAlign: 'center', fontSize: 14, color: T3 }}><div style={{ marginBottom: 16 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={38} /></div>No transfers yet</div>}
      {sorted.map((o, i) => {
        const header = i === 0 || dayOf(sorted[i - 1]) !== dayOf(o) ? dayOf(o) : ''
        return (
          <div key={o.id}>
            {header && <div style={{ fontSize: 13, color: T3, margin: '14px 2px 8px' }}>{header}</div>}
            <button onClick={() => onOpen(o)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px', marginBottom: 8, borderRadius: 16, border: `1px solid ${BDR}`, background: SURF, cursor: 'pointer', fontFamily: F }}>
              <BankLogo name={o.bankName || 'Bank'} src={logoOf({ code: o.institution, name: o.bankName })} size={40} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.accountName}</span>
                <span style={{ display: 'block', fontSize: 13, color: T2, marginTop: 2 }}>{o.bankName || 'Bank'} ••{o.accountLast4}</span>
                <span style={{ display: 'block', fontSize: 12, color: tone(o.phase), marginTop: 3 }}>{phaseLabel(o.phase)}</span>
              </span>
              <span style={{ textAlign: 'right', flexShrink: 0 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: TEXT }}>-₦{fmt0(parseFloat(o.naira))}</span>
                <span style={{ display: 'block', fontSize: 12, color: T3, marginTop: 2 }}>{new Date(o.createdAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
