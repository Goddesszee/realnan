import { useState, type ElementType } from 'react'
import { CalendarSync, ChevronRight, Gift, Landmark, HandCoins, Layers, ReceiptText, ShieldCheck } from 'lucide-react'
import { RewardsSheet } from './RewardsSheet'
import { PageShell } from '../ui/PageShell'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore } from '../../store/appStore'

interface Item { view: string; label: string; sub: string; Icon: ElementType }

const SECTIONS: Array<{ title: string; items: Item[] }> = [
  {
    title: 'Business tools',
    items: [
      { view: 'invoices', label: 'Invoices', sub: 'Create and send invoices', Icon: ReceiptText },
      { view: 'payroll', label: 'Payroll', sub: 'Pay several people at once', Icon: HandCoins },
      { view: 'safe-sale', label: 'Sell safely', sub: 'Get paid with payment protection', Icon: ShieldCheck },
    ],
  },
  {
    title: 'Payments',
    items: [
      { view: 'accounts', label: 'Accounts', sub: 'Naira and global bank accounts', Icon: Landmark },
      { view: 'rewards', label: 'Rewards', sub: 'Earn and claim rewards', Icon: Gift },
      { view: 'recurring', label: 'Recurring payments', sub: 'Pay on a schedule', Icon: CalendarSync },
      { view: 'gateway', label: 'Gateway', sub: 'Move money across networks', Icon: Layers },
    ],
  },
]

/** Business tools and other things that are not needed every day, grouped in one calm list. */
export function MorePage() {
  const C = useNanTheme()
  const goBack = useGoBack('more')
  const setActiveView = useAppStore(s => s.setActiveView)
  const [rewardsOpen, setRewardsOpen] = useState(false)
  return (
    <PageShell title="Business" subtitle="Tools for selling and getting paid" onBack={goBack} noBack>
      {SECTIONS.map(section => (
        <section key={section.title} aria-label={section.title} style={{ marginBottom: 20 }}>
          <h2 style={{ margin: '0 0 8px 2px', fontSize: 14, fontWeight: 600, color: C.t2 }}>{section.title}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {section.items.map(({ view, label, sub, Icon }) => (
              <button
                key={view}
                onClick={() => (view === 'rewards' ? setRewardsOpen(true) : setActiveView(view))}
                className="nan-home-hit"
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px', borderRadius: 16, border: 'none', background: C.surf, fontFamily: 'var(--nan-font)', cursor: 'pointer', boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.05)' }}
              >
                <span style={{ width: 42, height: 42, borderRadius: 12, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} strokeWidth={1.75} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: C.text }}>{label}</span>
                  <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 1 }}>{sub}</span>
                </span>
                <ChevronRight size={16} color={C.t3} />
              </button>
            ))}
          </div>
        </section>
      ))}
      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}
    </PageShell>
  )
}
