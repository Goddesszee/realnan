import type { ElementType } from 'react'
import { CalendarSync, ChevronRight, HandCoins, Layers, ReceiptText, ShieldCheck } from 'lucide-react'
import { PageShell } from '../ui/PageShell'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore } from '../../store/appStore'

const ITEMS: Array<{ view: string; label: string; sub: string; Icon: ElementType }> = [
  { view: 'invoices', label: 'Invoices', sub: 'Create and send invoices', Icon: ReceiptText },
  { view: 'recurring', label: 'Recurring payments', sub: 'Pay on a schedule', Icon: CalendarSync },
  { view: 'payroll', label: 'Payroll', sub: 'Pay several people at once', Icon: HandCoins },
  { view: 'safe-sale', label: 'Sell safely', sub: 'Get paid with payment protection', Icon: ShieldCheck },
  { view: 'gateway', label: 'Gateway', sub: 'One USDC balance across networks', Icon: Layers },
]

/** The extra features that used to be Home shortcuts, in one calm list. */
export function MorePage() {
  const C = useNanTheme()
  const goBack = useGoBack('more')
  const setActiveView = useAppStore(s => s.setActiveView)
  return (
    <PageShell title="More" subtitle="Tools for your payments" onBack={goBack}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {ITEMS.map(({ view, label, sub, Icon }) => (
          <button
            key={view}
            onClick={() => setActiveView(view)}
            className="nan-home-hit"
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px', borderRadius: 16, border: `1px solid ${C.bdr}`, background: C.isDark ? C.surf : '#F8F7F5', fontFamily: 'var(--nan-font)', cursor: 'pointer' }}
          >
            <span style={{ width: 42, height: 42, borderRadius: 12, flexShrink: 0, background: C.surf2, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} strokeWidth={1.75} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: C.text }}>{label}</span>
              <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 1 }}>{sub}</span>
            </span>
            <ChevronRight size={16} color={C.t3} />
          </button>
        ))}
      </div>
    </PageShell>
  )
}
