import type { ElementType } from 'react'
import { Briefcase, CalendarSync, ChevronRight, Layers } from 'lucide-react'
import { PageShell } from '../ui/PageShell'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore } from '../../store/appStore'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { BusinessTools } from '../home/BusinessTools'
import { PersonalMore } from './PersonalMore'

interface Item { view: string; label: string; sub?: string; Icon: ElementType }

/** Everything else is one tidy list with dividers. */
const LIST: Item[] = [
  { view: 'business-account', label: 'Business account', sub: 'Company balance and bank accounts', Icon: Briefcase },
  { view: 'recurring', label: 'Recurring payments', sub: 'Pay on a schedule', Icon: CalendarSync },
  { view: 'gateway', label: 'Gateway', sub: 'Move money across networks', Icon: Layers },
]

/** Business tools and other things that are not needed every day. */
export function MorePage() {
  const C = useNanTheme()
  const goBack = useGoBack('more')
  const setActiveView = useAppStore(s => s.setActiveView)
  // Gateway uses the personal wallet, so it is not offered while the business is open. Sell safely works from the business wallet.
  const { business } = useBusinessMode()
  const personalOnly = new Set(['gateway'])
  // In business the tools are Manage business, and what is left of the list is the account itself (recurring payments moved into the tools; the Business account row was removed from this page).
  const list = business ? LIST.filter(t => !personalOnly.has(t.view) && t.view !== 'recurring' && t.view !== 'business-account') : LIST
  const panel = { background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, boxSizing: 'border-box' as const }
  const open = (view: string) => setActiveView(view)

  const row = ({ view, label, Icon }: Item, last: boolean) => (
    <button key={view} onClick={() => open(view)} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '9px 14px', minHeight: 54, boxSizing: 'border-box', border: 'none', borderBottom: last ? 'none' : `1px solid ${C.bdr}`, background: 'none', fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>
      <span style={{ width: 36, height: 36, borderRadius: 18, border: `1px solid ${C.bdr}`, boxSizing: 'border-box', flexShrink: 0, background: C.surf2, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={17} strokeWidth={1.8} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 500, color: C.text }}>{label}</span>
      </span>
      <ChevronRight size={16} color={C.t3} />
    </button>
  )

  if (business) {
    return (
      <PageShell title="More" onBack={goBack} noBack>
        <BusinessTools C={C} go={open} />
        {list.length > 0 && (
          <div style={{ ...panel, overflow: 'hidden', margin: '22px 0 12px' }}>
            {list.map((it, i) => row(it, i === list.length - 1))}
          </div>
        )}
      </PageShell>
    )
  }

  // A personal account gets its own More: Pay link, Split bill, Nαn AI, Rewards, Held money and Gateway.
  return <PersonalMore />
}
