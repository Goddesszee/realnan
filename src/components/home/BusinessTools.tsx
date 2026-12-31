import type { NanTheme } from '../../hooks/useNanTheme'
import { F, MONO } from './shared'

/** The soft Nαn-blue wash used on the business overview cards and shortcuts. */
export const tint = (C: NanTheme) => ({ background: C.isDark ? 'rgba(18,89,245,0.10)' : '#F5F8FF', border: `1px solid ${C.isDark ? 'rgba(18,89,245,0.28)' : '#DCE6FB'}` })

/** The views that belong to Manage business. The More tab stays lit while any of them is open. */
export const BUSINESS_TOOL_VIEWS = ['more', 'payment-requests', 'invoices', 'payroll', 'recurring', 'business-customers', 'safe-sale', 'business-account']

function Tile({ C, emoji, label, onClick }: { C: NanTheme; emoji: string; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F, cursor: 'pointer' }}>
      <span aria-hidden style={{ width: 58, height: 58, borderRadius: 18, background: C.blue, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, lineHeight: 1, fontFamily: MONO }}>
        {emoji}
      </span>
      <span style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.2, color: C.text, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/** Manage business: payment requests, invoices, payroll, recurring payments, customers and Sell safely. Lives on the More tab while the business is open. */
export function BusinessTools({ C, go }: { C: NanTheme; go: (view: string) => void }) {
  return (
    <section aria-label="Manage business" style={{ fontFamily: F }}>
      <h2 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Manage business</h2>
      <div role="group" aria-label="Business shortcuts" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', rowGap: 18, columnGap: 8 }}>
        <Tile C={C} emoji="🔗" label="Requests" onClick={() => go('payment-requests')} />
        <Tile C={C} emoji="🧾" label="Invoices" onClick={() => go('invoices')} />
        <Tile C={C} emoji="👥" label="Payroll" onClick={() => go('payroll')} />
        <Tile C={C} emoji="🔁" label="Recurring" onClick={() => go('recurring')} />
        <Tile C={C} emoji="🧑‍💼" label="Customers" onClick={() => go('business-customers')} />
        <Tile C={C} emoji="🛡️" label="Sell safely" onClick={() => go('safe-sale')} />
      </div>
    </section>
  )
}
