import type { ElementType } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ArrowLeftRight, ArrowRight, AtSign, ChevronDown, CreditCard, Eye, EyeOff, Plus, QrCode, ScanLine } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM } from './shared'
import { HomeHeader } from './HomeHeader'
import { InsightCards, type Insight, type Period } from './InsightCards'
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
  /** Opens the pay link page when a name is claimed, the claim page when not. */
  onNanName: () => void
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

const BLACK = '#0B0D12'

/** A black pill on the white sheet: icon and label side by side. */
function Pill({ Icon, label, onClick }: { Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, border: 'none', background: BLACK, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '0 6px', fontFamily: F, fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap' }}>
      <Icon size={17} strokeWidth={1.8} /> {label}
    </button>
  )
}

/** A soft square shortcut with a line icon and its name underneath. */
function Tile({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: '100%', height: 52, borderRadius: 16, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={22} strokeWidth={1.4} />
      </span>
      <span style={{ fontSize: 12, fontWeight: 500, lineHeight: 1.25, color: C.text, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/** Home: a blue header with the balance, a white sheet with three black actions, four shortcuts and recent activity. */
export function HomeCalm(p: Props) {
  const { C } = p
  const sheet = C.isDark ? C.bg : '#FFFFFF'
  return (
    <div style={{ background: sheet, margin: '-6px -16px -20px', display: 'flex', flexDirection: 'column', fontFamily: F, boxSizing: 'border-box' }}>
      {/* Blue header: hello, balance */}
      <div style={{ position: 'relative', overflow: 'hidden', padding: '12px 16px clamp(48px, 7dvh, 60px)', background: 'linear-gradient(160deg, #0B5CEB 0%, #0B4FE0 55%, #0A43C6 100%)', color: '#fff' }}>
        <span aria-hidden style={{ position: 'absolute', top: -90, right: -70, width: 300, height: 300, background: 'rgba(255,255,255,0.05)', transform: 'rotate(45deg)', borderRadius: 24 }} />
        <span aria-hidden style={{ position: 'absolute', top: 60, left: -150, width: 300, height: 300, background: 'rgba(255,255,255,0.04)', transform: 'rotate(45deg)', borderRadius: 24 }} />
        <div style={{ position: 'relative' }}>
          <HomeHeader C={C} hello name={p.name} onProfile={() => p.go('profile')} onAddName={p.onAddName} onScan={p.onScan} onMyCode={p.onMyCode} />
          <section aria-label="Balance" style={{ marginTop: 'clamp(18px, 3dvh, 26px)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 400, color: 'rgba(255,255,255,0.88)' }}>
              {p.balanceLabel ?? 'Unified balance'}
              <button onClick={p.onToggleHidden} className="nan-home-hit" aria-pressed={p.hidden} aria-label={p.hidden ? 'Show balance' : 'Hide balance'} style={{ minHeight: 0, width: 24, height: 24, padding: 0, border: 'none', background: 'none', color: 'rgba(255,255,255,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {p.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <div style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 10 }}>
              <div key={p.currencyCode} className="nan-fade-in" aria-live="polite" style={{ minWidth: 0, fontSize: p.compactHeadline ? 'clamp(20px, 6vw, 24px)' : 'clamp(28px, 8vw, 32px)', fontWeight: 700, letterSpacing: p.compactHeadline ? '0.02em' : '-0.025em', lineHeight: 1.15, overflowWrap: 'anywhere', ...NUM }}>
                {p.isLoading ? <span style={{ display: 'inline-block', width: 120, height: 32, borderRadius: 10, background: 'rgba(255,255,255,0.2)', verticalAlign: 'middle' }} /> : p.hidden ? '••••••' : `${p.symbol}${p.headline}`}
              </div>
              <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Open all accounts" style={{ flexShrink: 0, minHeight: 0, width: 24, height: 24, padding: 0, borderRadius: 12, border: 'none', background: 'rgba(255,255,255,0.28)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ChevronDown size={15} strokeWidth={2.2} />
              </button>
            </div>
            {p.hydrated && !p.hasWallet && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.88)', marginBottom: 8 }}>Connect a wallet to see your balance</div>
                <ConnectKitButton />
              </div>
            )}
          </section>
        </div>
      </div>

      {/* White sheet */}
      <div style={{ position: 'relative', flex: 1, marginTop: -26, background: sheet, borderRadius: '30px 30px 0 0', padding: '18px 16px 16px' }}>
        {!p.hideActions && (
          <div role="group" aria-label="Quick actions" style={{ display: 'flex', gap: 8 }}>
            <Pill Icon={ArrowRight} label="Transfer" onClick={() => p.go('send')} />
            <Pill Icon={Plus} label={p.addLabel === 'Add money' || !p.addLabel ? 'Top up' : p.addLabel} onClick={p.onAddMoney} />
            <Pill Icon={ArrowLeftRight} label="Exchange" onClick={() => p.go('trade')} />
          </div>
        )}
        {p.hideActions && p.bankAction && (
          <button onClick={p.bankAction.onClick} className="nan-home-hit" style={{ width: '100%', height: 44, borderRadius: 22, border: 'none', background: BLACK, color: '#fff', fontFamily: F, fontSize: 13.5, fontWeight: 500 }}>{p.bankAction.label}</button>
        )}

        <div role="group" aria-label="Shortcuts" style={{ marginTop: 16, display: 'flex', gap: 8 }}>
          <Tile C={C} Icon={ScanLine} label="Scan to pay" onClick={p.onScan} />
          <Tile C={C} Icon={QrCode} label="My code" onClick={p.onMyCode} />
          <Tile C={C} Icon={AtSign} label="Nαn name" onClick={p.onNanName} />
          <Tile C={C} Icon={CreditCard} label="Cards" onClick={() => p.go('cards')} />
        </div>

        <div aria-hidden style={{ height: 1, background: C.bdr, margin: '18px -16px 14px' }} />

        <TransactionsPreview C={C} fmt={p.formatTx} items={p.recent} standalone onSeeAll={p.onSeeAll} onSelect={p.onSelectTx} />

        <div style={{ marginTop: 22 }}>
          <InsightCards C={C} period={p.period} onPeriod={p.onPeriod} rangeLabel={p.rangeLabel} hidden={p.hidden} insights={p.insights} received={p.received} spent={p.spent} netText={p.netText} />
        </div>
      </div>
    </div>
  )
}
