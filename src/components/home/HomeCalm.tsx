import type { ElementType } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ArrowLeftRight, Banknote, ChevronDown, ChevronRight, Plus, Send } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM } from './shared'
import { HomeHeader } from './HomeHeader'
import { InsightCards, type Bar, type Insight, type Period } from './InsightCards'
import { TransactionsPreview } from './TransactionsPreview'
import { ExchangeRates } from './ExchangeRates'
import { BusinessHome } from './BusinessHome'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { Flag } from '../ui/Flag'
import { WrappedBanner } from './WrappedBanner'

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
  /** The one dropdown after the amount: the flag and code of what is shown. It opens the supported currencies (the accounts list). */
  currencyChip?: { flag: string; code: string }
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
  /** Opens the card with the ways to send money. */
  onSend: () => void
  onAddName: () => void
  /** Opens the pay link card: the person's link when they have a Nαn name, a claim button when not. */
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
  incomeChange?: number | null
  spendChange?: number | null
  /** Formats a transaction amount in the same currency as the balance. */
  incomeBars?: Bar[]
  spendBars?: Bar[]
  formatTx?: (i: ActivityItem) => string
  /** The same amount in the currency of the balance, when the transaction was in another one. */
  equivTx?: (i: ActivityItem) => string | null
  /** One button on a bank tab that has no account yet: how to create it. */
  bankAction?: { label: string; onClick: () => void }
  /** Set while the business account is open: Home names it, and the shortcuts become business ones. */
  business?: { name: string; /** The business has passed identity checks (shown as a badge). */ verified?: boolean; /** The business has its own wallet, so it can exchange USDC and EURC. */ canExchange?: boolean }
  /** Opens the Switch workspace sheet (tap on the profile). */
  onWorkspace?: () => void
  /** Opens the same sheet with the move-money step showing. */
  onMoveMoney?: () => void
  /** Formats a dollar amount in the currency the balance is shown in (business overview). */
  formatUsd?: (usd: number) => string
  /** One place for money held for the person (card withdrawals, refunds, bank deposits turned into USDC): the amount to show, and how to open it. */
  held?: { amount: string; onOpen: () => void }
  /** Label of the first round action ("Add money", or "Fund" on a bank account). */
  addLabel?: string
}


/** One action tile inside the white card: icon above the label. Send, Add money and Trade are all solid blue. The size follows the screen, so it fits a small phone and a tall one. */
function Pill({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, height: 'clamp(54px, 8dvh, 66px)', borderRadius: 16, border: 'none', background: C.blue, color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '0 4px', fontFamily: F, fontSize: 'clamp(11.5px, 3.4vw, 13.5px)', fontWeight: 600, whiteSpace: 'nowrap' }}>
      <Icon size={19} strokeWidth={1.8} /> {label}
    </button>
  )
}

/**
 * Desktop only: the balance on its own, with no blue header. The name, support and notification buttons and the workspace switcher
 * are in the top bar already, so they are not repeated here. The phone keeps the blue header.
 */
function DesktopBalance({ p }: { p: Props }) {
  const { C } = p
  return (
    <section aria-label="Balance" style={{ padding: '22px 20px 6px', fontFamily: F }}>
      <div style={{ fontSize: 13, color: C.t2, display: 'flex', alignItems: 'center', gap: 8 }}>
        {p.balanceLabel ?? (p.business ? 'Available balance' : 'Unified balance')}
        {p.business && p.business.verified && <span style={{ fontSize: 11, fontWeight: 600, color: C.blue, background: C.blueDim, borderRadius: 10, padding: '2px 8px' }}>Verified</span>}
      </div>
      <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div key={p.currencyCode} className="nan-fade-in" aria-live="polite" style={{ minWidth: 0, fontSize: 38, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, color: C.text, overflowWrap: 'anywhere', ...NUM }}>
          {p.isLoading ? <span style={{ display: 'inline-block', width: 150, height: 36, borderRadius: 8, background: C.surf2, verticalAlign: 'middle' }} /> : p.hidden ? '••••••' : `${p.symbol}${p.headline}`}
        </div>
        <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Open supported currencies" style={{ flexShrink: 0, minHeight: 0, height: 28, padding: '0 10px', borderRadius: 14, border: `1px solid ${C.bdr}`, background: C.surf, color: C.text, display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: F, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
          {p.currencyChip && <span aria-hidden style={{ fontSize: 13 }}><Flag>{p.currencyChip.flag}</Flag></span>}{p.currencyChip?.code ?? p.currencyCode}<ChevronDown size={13} strokeWidth={2.2} />
        </button>
      </div>
      {!p.isLoading && !p.hidden && p.subline && <div style={{ marginTop: 4, fontSize: 13, color: C.t2, ...NUM }}>{p.subline}</div>}
      {p.hydrated && !p.hasWallet && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
          <div style={{ fontSize: 12, color: C.t2, marginBottom: 8 }}>Connect a wallet to see your balance</div>
          <ConnectKitButton />
        </div>
      )}
    </section>
  )
}

/** Home: a blue header with the balance, a white sheet with three black actions, four shortcuts and recent activity. */
export function HomeCalm(p: Props) {
  const { C } = p
  const sheet = C.isDark ? C.bg : '#FFFFFF'
  const desktop = useIsDesktop()
  // The three actions sit on one white card that straddles the blue header on the phone.
  const cardMode = !p.hideActions && !desktop
  return (
    <div style={{ background: sheet, margin: '-6px -16px -20px', display: 'flex', flexDirection: 'column', fontFamily: F, boxSizing: 'border-box' }}>
      {/* Blue header on the phone: hello, balance. On desktop the balance stands alone. */}
      {desktop ? <DesktopBalance p={p} /> : (
      <div style={{ position: 'relative', overflow: 'hidden', padding: p.business ? '10px 16px 56px' : cardMode ? '12px 16px clamp(50px, 7dvh, 60px)' : '12px 16px clamp(48px, 7dvh, 60px)', background: '#1259F5', color: '#fff' }}>
        <span aria-hidden style={{ position: 'absolute', top: -90, right: -70, width: 300, height: 300, background: 'rgba(255,255,255,0.05)', transform: 'rotate(45deg)', borderRadius: 24 }} />
        <span aria-hidden style={{ position: 'absolute', top: 60, left: -150, width: 300, height: 300, background: 'rgba(255,255,255,0.04)', transform: 'rotate(45deg)', borderRadius: 24 }} />
        <div style={{ position: 'relative' }}>
          <HomeHeader C={C} hello business={p.business} name={p.name} onProfile={() => (p.onWorkspace ? p.onWorkspace() : p.go('profile'))} onAddName={p.onAddName} />
          <section aria-label="Balance" style={{ marginTop: p.business ? 14 : 'clamp(18px, 3dvh, 26px)' }}>
            <div style={{ fontSize: 13, fontWeight: 400, color: 'rgba(255,255,255,0.88)' }}>{p.balanceLabel ?? 'Unified balance'}</div>
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
              <div key={p.currencyCode} className="nan-fade-in" aria-live="polite" style={{ minWidth: 0, fontSize: p.compactHeadline ? 'clamp(18px, 5vw, 20px)' : p.business ? 'clamp(28px, 8vw, 34px)' : 'clamp(24px, 6.5vw, 26px)', fontWeight: 600, letterSpacing: p.compactHeadline ? '0.02em' : '-0.025em', lineHeight: 1.15, overflowWrap: 'anywhere', ...NUM }}>
                {p.isLoading ? <span style={{ display: 'inline-block', width: 100, height: 28, borderRadius: 8, background: 'rgba(255,255,255,0.2)', verticalAlign: 'middle' }} /> : p.hidden ? '••••••' : `${p.symbol}${p.headline}`}
              </div>
              {p.currencyChip ? (
                <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Open supported currencies" style={{ flexShrink: 0, minHeight: 0, height: 22, padding: 0, borderRadius: 0, border: 'none', background: 'transparent', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: F, fontSize: 11.5, fontWeight: 600, lineHeight: 1 }}>
                  <span aria-hidden style={{ fontSize: 11 }}><Flag>{p.currencyChip.flag}</Flag></span>{p.currencyChip.code}<ChevronDown size={11} strokeWidth={2.4} />
                </button>
              ) : (
              <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Open all accounts" style={{ flexShrink: 0, minHeight: 0, width: 22, height: 22, padding: 0, borderRadius: 11, border: 'none', background: 'rgba(255,255,255,0.28)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ChevronDown size={14} strokeWidth={2.2} />
                </button>
              )}
            </div>
            {!p.isLoading && !p.hidden && p.subline && <div style={{ marginTop: 2, fontSize: 12.5, color: 'rgba(255,255,255,0.8)', ...NUM }}>{p.subline}</div>}
            {p.hydrated && !p.hasWallet && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.88)', marginBottom: 8 }}>Connect a wallet to see your balance</div>
                <ConnectKitButton />
              </div>
            )}
          </section>
        </div>
      </div>
      )}

      {/* White sheet */}
      <div style={{ position: 'relative', flex: 1, marginTop: desktop || cardMode ? 0 : -26, background: sheet, borderRadius: desktop || cardMode ? 0 : '30px 30px 0 0', padding: cardMode ? '0 16px 16px' : '14px 16px 16px' }}>
        {!p.hideActions && (
          <div role="group" aria-label="Quick actions" style={{ position: 'relative', zIndex: 1, display: 'flex', gap: 8, padding: 8, marginTop: cardMode ? -40 : 0, borderRadius: 24, background: C.isDark ? C.surf : '#FFFFFF', border: desktop || C.isDark ? `1px solid ${C.bdr}` : 'none', boxShadow: desktop || C.isDark ? 'none' : '0 10px 30px rgba(9,11,16,0.12)' }}>
            <Pill C={C} Icon={Send} label="Send" onClick={p.onSend} />
            <Pill C={C} Icon={Plus} label={p.addLabel ?? 'Add money'} onClick={p.onAddMoney} />
            {(!p.business || p.business.canExchange) && <Pill C={C} Icon={ArrowLeftRight} label="Trade" onClick={() => p.go('trade')} />}
          </div>
        )}
        {p.hideActions && p.bankAction && (
          <button onClick={p.bankAction.onClick} className="nan-home-hit" style={{ width: '100%', height: 44, borderRadius: 22, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 13.5, fontWeight: 500 }}>{p.bankAction.label}</button>
        )}

        {p.held && (
          <button onClick={p.held.onOpen} className="nan-home-hit" aria-label="Held money" style={{ marginTop: 14, width: '100%', minHeight: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 18, border: 'none', background: C.isDark ? C.surf : '#F5F6F8', color: C.text, fontFamily: F, cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ width: 36, height: 36, borderRadius: 18, background: C.isDark ? C.bg : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Banknote size={18} strokeWidth={1.6} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>Held money</span>
              <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 1 }}>Card withdrawals and refunds wait here</span>
            </span>
            <span style={{ fontSize: 15, fontWeight: 600, ...NUM }}>{p.held.amount}</span>
            <ChevronRight size={16} color={C.t3} />
          </button>
        )}

        {p.business ? (
          <BusinessHome C={C} hidden={p.hidden} insights={p.insights} period={p.period} onPeriod={p.onPeriod} formatUsd={p.formatUsd ?? (usd => `$${usd.toFixed(2)}`)} recent={p.recent} formatTx={p.formatTx} equivTx={p.equivTx} go={p.go} onSeeAll={p.onSeeAll} onSelectTx={p.onSelectTx} />
        ) : (
          <>
            <WrappedBanner go={p.go} />
            <div style={{ marginTop: 14 }} />
            <TransactionsPreview C={C} fmt={p.formatTx} equiv={p.equivTx} items={p.recent} standalone onSeeAll={p.onSeeAll} onSelect={p.onSelectTx} />

            <div style={{ marginTop: 14 }}>
              <InsightCards C={C} period={p.period} onPeriod={p.onPeriod} rangeLabel={p.rangeLabel} hidden={p.hidden} insights={p.insights} incomeChange={p.incomeChange} spendChange={p.spendChange} incomeBars={p.incomeBars} spendBars={p.spendBars} />
            </div>

            <ExchangeRates C={C} base={p.currencyCode} onAll={() => p.go('rates')} />
          </>
        )}
      </div>
    </div>
  )
}
