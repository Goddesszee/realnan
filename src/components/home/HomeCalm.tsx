import type { ElementType } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM } from './shared'
import { HomeHeader } from './HomeHeader'
import type { Insight, Period } from './InsightCards'
import { TransactionsPreview } from './TransactionsPreview'

interface Props {
  C: NanTheme
  name: string
  hidden: boolean
  onToggleHidden: () => void
  onOpenAccounts: () => void
  isLoading: boolean
  hasWallet: boolean
  hydrated: boolean
  /** Big number, already formatted (no currency symbol). */
  headline: string
  symbol: string
  currencyCode: string
  /** Small line under the amount, e.g. the USD equivalent. */
  subline: string | null
  /** Replaces "Total balance" while a bank account is selected. */
  balanceLabel?: string
  nanHandle: string
  recent: ActivityItem[]
  insights: Insight[]
  period: Period
  onPeriod: (p: Period) => void
  rangeLabel: string
  go: (view: string) => void
  onAddMoney: () => void
  onAddName: () => void
  onScan: () => void
  onMyCode: () => void
  onSeeAll: () => void
  onSelectTx: (i: ActivityItem) => void
  /** Currency strip above the balance: the wallet first, then every bank account currency. */
  strip?: Array<{ id: string; label: string; dim?: boolean; flag?: string }>
  stripSel?: string
  onStrip?: (id: string) => void
  /** A bank tab shows an account number, which needs a smaller headline than a money amount. */
  compactHeadline?: boolean
  /** Bank tabs have no Add money, Send or Trade: those belong to the unified balance. */
  hideActions?: boolean
  received?: number
  spent?: number
  netText?: string
  /** Formats a transaction amount in the same currency as the balance. */
  formatTx?: (i: ActivityItem) => string
  /** One button on a bank tab that has no account yet: how to create it. */
  bankAction?: { label: string; onClick: () => void }
  /** Label of the first round action ("Add money", or "Fund" on a bank account). */
  addLabel?: string
}

/** Page background that fills the shell's side padding under the sheet. */
const pageBg = (C: NanTheme) => (C.isDark ? C.bg : '#EDEEF2')

/** A round action on the blue panel: a white circle with a blue icon, the label under it. */
function Action({ Icon, label, onClick }: { Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: 'clamp(52px, 14.5vw, 60px)', height: 'clamp(52px, 14.5vw, 60px)', borderRadius: '50%', background: '#fff', color: '#0B4FE0', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 18px rgba(4,22,92,0.30)' }}>
        <Icon size={24} strokeWidth={2.2} />
      </span>
      <span style={{ fontSize: 13, fontWeight: 600, color: '#fff', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/** Home: navy header with the balance, a Nan blue panel with four actions, and the transactions sheet. */
export function HomeCalm(p: Props) {
  const { C } = p
  return (
    <div style={{ background: pageBg(C), margin: '-6px -16px -20px', display: 'flex', flexDirection: 'column', fontFamily: F, boxSizing: 'border-box' }}>
      <div style={{ padding: '10px 16px clamp(34px, 5dvh, 44px)', background: 'linear-gradient(180deg, #040B2B 0%, #0A1A60 100%)', color: '#fff' }}>
        <HomeHeader C={C} onBlue centered name={p.name} onProfile={() => p.go('profile')} onAddName={p.onAddName} onScan={p.onScan} onMyCode={p.onMyCode} onSettings={() => p.go('settings')} />
        <section aria-label="Balance" style={{ textAlign: 'center', paddingTop: 'clamp(8px, 2dvh, 18px)' }}>
          <div key={p.currencyCode} aria-live="polite" style={{ fontSize: p.compactHeadline ? 'clamp(26px, 7.5vw, 32px)' : 'clamp(40px, 12vw, 52px)', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1, overflowWrap: 'anywhere', ...NUM }}>
            {p.isLoading
              ? <span style={{ display: 'inline-block', width: 170, height: 46, borderRadius: 12, background: 'rgba(255,255,255,0.16)', verticalAlign: 'middle' }} />
              : <>{p.headline}{!p.compactHeadline && <span style={{ marginLeft: 8, fontSize: '0.62em', fontWeight: 700 }}>{p.currencyCode}</span>}</>}
          </div>
          <div style={{ marginTop: 10, fontSize: 13, fontWeight: 500, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.78)' }}>Balance</div>
        </section>
      </div>

      <div style={{ position: 'relative', marginTop: -22, borderRadius: '34px 34px 0 0', background: 'linear-gradient(180deg, #3C76F6 0%, #0B4FE0 100%)', padding: 'clamp(20px, 3dvh, 26px) 14px clamp(46px, 6.5dvh, 58px)', boxShadow: '0 -10px 30px rgba(3,10,48,0.35)' }}>
        <div role="group" aria-label="Quick actions" style={{ display: 'flex', gap: 4, maxWidth: 380, margin: '0 auto' }}>
          <Action Icon={Plus} label="Top Up" onClick={p.onAddMoney} />
          <Action Icon={ArrowUpRight} label="Send" onClick={() => p.go('send')} />
          <Action Icon={ArrowDownLeft} label="Request" onClick={() => p.go('receive')} />
          <Action Icon={ArrowLeftRight} label="Convert" onClick={() => p.go('trade')} />
        </div>
      </div>

      <div style={{ position: 'relative', flex: 1, marginTop: -30, padding: 'clamp(18px, 2.6dvh, 24px) 20px 16px', background: pageBg(C), borderRadius: '30px 30px 0 0', boxShadow: '0 -8px 24px rgba(8,57,181,0.16)' }}>
        <TransactionsPreview C={C} fmt={p.formatTx} items={p.recent} standalone onSeeAll={p.onSeeAll} onSelect={p.onSelectTx} />
      </div>
    </div>
  )
}
