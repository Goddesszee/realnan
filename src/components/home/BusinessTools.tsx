import { CalendarSync, ChartColumn, FileText, UserRound, Users } from 'lucide-react'
import type { ElementType } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

/** The soft Nαn-blue wash used on the business overview cards and shortcuts. */
export const tint = (C: NanTheme) => ({ background: C.isDark ? 'rgba(18,89,245,0.10)' : '#F5F8FF', border: `1px solid ${C.isDark ? 'rgba(18,89,245,0.28)' : '#DCE6FB'}` })

/** The views that belong to Manage business. The More tab stays lit while any of them is open. */
export const BUSINESS_TOOL_VIEWS = ['more', 'invoices', 'payroll', 'recurring', 'business-customers', 'business-report', 'business-account']

function Tile({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F, cursor: 'pointer' }}>
      <span style={{ width: 58, height: 58, borderRadius: 18, ...tint(C), boxSizing: 'border-box', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={24} strokeWidth={1.5} />
      </span>
      <span style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.2, color: C.text, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/** Manage business: invoices, payroll, recurring payments, customers and reports. Lives on the More tab while the business is open. */
export function BusinessTools({ C, go }: { C: NanTheme; go: (view: string) => void }) {
  return (
    <section aria-label="Manage business" style={{ fontFamily: F }}>
      <h2 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Manage business</h2>
      <div role="group" aria-label="Business shortcuts" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', rowGap: 18, columnGap: 8 }}>
        <Tile C={C} Icon={FileText} label="Invoices" onClick={() => go('invoices')} />
        <Tile C={C} Icon={Users} label="Payroll" onClick={() => go('payroll')} />
        <Tile C={C} Icon={CalendarSync} label="Recurring" onClick={() => go('recurring')} />
        <Tile C={C} Icon={UserRound} label="Customers" onClick={() => go('business-customers')} />
        <Tile C={C} Icon={ChartColumn} label="Reports" onClick={() => go('business-report')} />
      </div>
    </section>
  )
}
