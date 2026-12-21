import { useState, type ElementType } from 'react'
import { CalendarSync, ChevronRight, Gift, Landmark, HandCoins, Layers, ReceiptText, ShieldCheck } from 'lucide-react'
import { RewardsSheet } from './RewardsSheet'
import { PageShell } from '../ui/PageShell'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore } from '../../store/appStore'

interface Item { view: string; label: string; sub?: string; Icon: ElementType }

/** The three main selling tools sit on top as large tiles, like the shortcuts on the Me page. */
const TOOLS: Item[] = [
  { view: 'invoices', label: 'Invoices', Icon: ReceiptText },
  { view: 'payroll', label: 'Payroll', Icon: HandCoins },
  { view: 'safe-sale', label: 'Sell safely', Icon: ShieldCheck },
]

/** Everything else is one tidy list with dividers. */
const LIST: Item[] = [
  { view: 'accounts', label: 'Bank accounts', sub: 'Naira and global bank accounts', Icon: Landmark },
  { view: 'recurring', label: 'Recurring payments', sub: 'Pay on a schedule', Icon: CalendarSync },
  { view: 'gateway', label: 'Gateway', sub: 'Move money across networks', Icon: Layers },
]

/** Business tools and other things that are not needed every day. */
export function MorePage() {
  const C = useNanTheme()
  const goBack = useGoBack('more')
  const setActiveView = useAppStore(s => s.setActiveView)
  const [rewardsOpen, setRewardsOpen] = useState(false)
  const panel = { background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, boxSizing: 'border-box' as const }
  const open = (view: string) => (view === 'rewards' ? setRewardsOpen(true) : setActiveView(view))

  const row = ({ view, label, sub, Icon }: Item, last: boolean) => (
    <button key={view} onClick={() => open(view)} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px', border: 'none', borderBottom: last ? 'none' : `1px solid ${C.bdr}`, background: 'none', fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>
      <span style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={1.8} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text }}>{label}</span>
        {sub && <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 1 }}>{sub}</span>}
      </span>
      <ChevronRight size={16} color={C.t3} />
    </button>
  )

  return (
    <PageShell title="Business" subtitle="Tools for selling and getting paid" onBack={goBack} noBack>
      <div role="group" aria-label="Business tools" style={{ ...panel, display: 'flex', gap: 6, padding: '18px 8px', marginBottom: 12 }}>
        {TOOLS.map(({ view, label, Icon }) => (
          <button key={view} onClick={() => open(view)} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: 'var(--nan-font)', color: C.text }}>
            <span style={{ width: 52, height: 52, borderRadius: 16, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={24} strokeWidth={1.8} /></span>
            <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.2, textAlign: 'center' }}>{label}</span>
          </button>
        ))}
      </div>

      <div style={{ ...panel, overflow: 'hidden', marginBottom: 12 }}>
        {LIST.map((it, i) => row(it, i === LIST.length - 1))}
      </div>

      <div style={{ ...panel, overflow: 'hidden' }}>
        <button onClick={() => open('rewards')} className="nan-home-hit" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px', border: 'none', background: 'none', fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>
          <span style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Gift size={18} strokeWidth={1.8} /></span>
          <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: C.text }}>Rewards</span>
          <span style={{ fontSize: 13, color: C.t2 }}>Earn and claim</span>
          <ChevronRight size={16} color={C.t3} />
        </button>
      </div>
      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}
    </PageShell>
  )
}
