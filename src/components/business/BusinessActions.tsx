/**
 * BusinessActions - everything a business does day to day, in one grid on the business account page.
 * Tools that need the partner's bank rails stay closed (and say why) until the company check is approved.
 */
import type { ReactNode } from 'react'
import { ArrowLeftRight, ChartColumn, CreditCard, FileDown, FileText, Globe, Landmark, Link2, Repeat, ShieldCheck, UserRound, Users } from 'lucide-react'
import { nairaRampVisible } from '../../lib/naira-ramp'
import type { BusinessCheck } from '../../hooks/useBusinessVerified'
import { BDR, BLUE, F, SURF, T2, T3, TEXT } from '../cards/ui'

interface Tool { view: string; label: string; sub: string; icon: ReactNode; needsCheck?: boolean; hidden?: boolean }

function tools(): Tool[] {
  const s = 18
  return [
    { view: 'invoices', label: 'Invoices', sub: 'Bill customers', icon: <FileText size={s} /> },
    { view: 'payment-requests', label: 'Payment links', sub: 'Ask for a payment', icon: <Link2 size={s} /> },
    { view: 'payroll', label: 'Payroll', sub: 'Pay your team', icon: <Users size={s} /> },
    { view: 'recurring', label: 'Recurring', sub: 'Repeat payments', icon: <Repeat size={s} /> },
    { view: 'business-customers', label: 'Customers', sub: 'And saved payees', icon: <UserRound size={s} /> },
    { view: 'business-report', label: 'Reports', sub: 'Cashflow and insights', icon: <ChartColumn size={s} /> },
    { view: 'cards', label: 'Business cards', sub: 'Company spending', icon: <CreditCard size={s} />, needsCheck: true },
    { view: 'cashout', label: 'Pay a bank', sub: 'Naira payouts', icon: <Landmark size={s} />, needsCheck: true, hidden: !nairaRampVisible() },
    { view: 'send-abroad', label: 'Send abroad', sub: 'Pay suppliers', icon: <Globe size={s} />, needsCheck: true },
    { view: 'trade', label: 'Exchange', sub: 'Swap USDC and EURC', icon: <ArrowLeftRight size={s} /> },
    { view: 'exports', label: 'Statements', sub: 'PDF, CSV, JSON', icon: <FileDown size={s} /> },
    { view: 'safe-sale', label: 'Sell safely', sub: 'Protected orders', icon: <ShieldCheck size={s} /> },
  ]
}

export function BusinessActions({ check, onOpen }: { check: BusinessCheck; onOpen: (view: string) => void }) {
  const locked = check !== 'verified' && check !== 'na'
  return (
    <section aria-label="Run your business" style={{ marginBottom: 14, fontFamily: F }}>
      <h2 style={{ margin: '0 2px 10px', fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em', color: TEXT }}>Run your business</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {tools().filter(t => !t.hidden).map(t => {
          const off = locked && t.needsCheck
          return (
            <button key={t.view} onClick={() => { if (!off) onOpen(t.view) }} disabled={off} aria-disabled={off}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 12px', minHeight: 64, textAlign: 'left', borderRadius: 18, border: `1px solid ${BDR}`, background: SURF, fontFamily: F, cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.55 : 1 }}>
              <span aria-hidden style={{ width: 38, height: 38, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(18,89,245,0.12)', color: BLUE }}>{t.icon}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em' }}>{t.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: off ? T3 : T2, marginTop: 1 }}>{off ? 'After company check' : t.sub}</span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
