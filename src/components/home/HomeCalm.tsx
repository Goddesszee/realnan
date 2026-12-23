import type { ElementType } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ArrowLeftRight, ArrowRight, AtSign, ChevronRight, Eye, EyeOff, Gift, Plus, Send, SlidersHorizontal } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, cardBox } from './shared'
import { HomeHeader } from './HomeHeader'
import { InsightCards, type Insight, type Period } from './InsightCards'
import { PayLinkCard } from './PayLinkCard'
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
  /** Opens the referral rewards sheet. */
  onReferrals: () => void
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

/** Page background that fills the shell's side padding so the white cards stand out. */
const pageBg = (C: NanTheme) => (C.isDark ? C.bg : '#F7F6F2')

/** A round action that sits on the blue header: translucent white, with the main one solid white. */
function Round({ Icon, label, onClick, primary }: { Icon: ElementType; label: string; onClick: () => void; primary?: boolean }) {
  const size = 'clamp(46px, 12.5vw, 52px)'
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: size, height: size, borderRadius: '50%', background: primary ? '#fff' : 'rgba(255,255,255,0.2)', color: primary ? '#0839B5' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${primary ? '#fff' : 'rgba(255,255,255,0.28)'}`, boxShadow: primary ? '0 6px 16px rgba(4,30,90,0.28)' : 'none' }}>
        <Icon size={22} strokeWidth={1.9} />
      </span>
      <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.005em', color: '#fff', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/**
 * Calmer Home layout: grey page, centered balance with no card around it, large round actions,
 * quiet shortcut tiles, and one white card per topic. Same data as the current Home.
 */
export function HomeCalm(p: Props) {
  const { C } = p
  const card = { ...cardBox(C), marginBottom: 'clamp(8px, 1.4dvh, 14px)', padding: 'clamp(12px, 1.8dvh, 16px)' }
  const HERO = 'rgba(255,255,255,'
  return (
    <div style={{ background: pageBg(C), margin: '-6px -16px -20px', display: 'flex', flexDirection: 'column', fontFamily: F, boxSizing: 'border-box', transition: 'background-color .25s ease' }}>
      {/* Blue hero: greeting and total balance */}
      <div style={{ padding: '10px 16px clamp(38px, 5.4dvh, 48px)', background: `radial-gradient(120% 90% at 88% -10%, ${HERO}0.20) 0%, ${HERO}0) 55%), linear-gradient(165deg, #0B4FE0 0%, #0839B5 100%)`, color: '#fff' }}>
        <HomeHeader C={C} onBlue name={p.name} onProfile={() => p.go('profile')} onAddName={p.onAddName} onScan={p.onScan} onMyCode={p.onMyCode} center={
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Supported currencies" style={{ flexShrink: 0, minHeight: 0, width: 36, height: 36, padding: 0, borderRadius: 18, border: 'none', background: `${HERO}0.18)`, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <SlidersHorizontal size={18} />
            </button>
            <div role="tablist" aria-label="Currencies" style={{ flex: 1, minWidth: 0, display: 'flex', gap: 16, overflowX: 'auto', scrollbarWidth: 'none', whiteSpace: 'nowrap', padding: '0 8px' }}>
              {(p.strip ?? []).map(it => {
                const on = it.id === p.stripSel
                return (
                  <button key={it.id} role="tab" aria-selected={on} onClick={() => p.onStrip?.(it.id)} className="nan-home-hit"
                    style={{ flexShrink: 0, minHeight: 0, height: 34, padding: 0, border: 'none', background: 'none', color: '#fff', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: on ? 17 : 14, fontWeight: on ? 700 : 500, letterSpacing: on ? '-0.02em' : 0, opacity: on ? 1 : it.dim ? 0.65 : 0.9, borderBottom: `2px solid ${on ? '#fff' : 'transparent'}`, ...NUM }}>
                    {it.flag && <span aria-hidden style={{ fontSize: on ? 18 : 15, lineHeight: 1 }}>{it.flag}</span>}
                    {it.label}
                  </button>
                )
              })}
            </div>
          </div>
        } />

        <section aria-label="Total balance" style={{ textAlign: 'center', padding: `clamp(4px, 1.2dvh, 10px) 0 0` }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, color: `${HERO}0.82)` }}>
            {p.balanceLabel ?? 'Unified balance'}
            <button onClick={p.onToggleHidden} className="nan-home-hit" aria-pressed={p.hidden} aria-label={p.hidden ? 'Show balance' : 'Hide balance'} style={{ minHeight: 0, width: 28, height: 28, padding: 0, border: 'none', background: 'none', color: `${HERO}0.9)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {p.hidden ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <div style={{ position: 'relative' }}>
            <div key={p.currencyCode} className="nan-fade-in" aria-live="polite" style={{ marginTop: 0, fontSize: p.compactHeadline ? 'clamp(26px, 7.5vw, 32px)' : 'clamp(34px, 10vw, 42px)', fontWeight: 700, letterSpacing: p.compactHeadline ? '0.02em' : '-0.035em', lineHeight: 1.1, color: '#fff', overflowWrap: 'anywhere', paddingRight: 36, paddingLeft: 36, ...NUM }}>
              {p.isLoading ? <span style={{ display: 'inline-block', width: 150, height: 40, borderRadius: 10, background: `${HERO}0.22)`, verticalAlign: 'middle' }} /> : p.hidden ? '••••••' : `${p.symbol}${p.headline}`}
            </div>
            <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-label="Open all accounts" style={{ position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)', minHeight: 0, width: 36, height: 36, padding: 0, border: 'none', background: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChevronRight size={28} /></button>
          </div>
          {!p.isLoading && p.subline && (p.compactHeadline || !p.hidden) && <div style={{ margin: '4px auto 0', maxWidth: 300, fontSize: 13, lineHeight: 1.4, color: `${HERO}0.78)`, ...NUM }}>{p.subline}</div>}
          {p.hydrated && !p.hasWallet && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ fontSize: 13, color: `${HERO}0.85)`, marginBottom: 8 }}>Connect a wallet to see your balance</div>
              <ConnectKitButton />
            </div>
          )}
        </section>

        {/* Main actions live in the blue header */}
        {!p.hideActions && (
          <div role="group" aria-label="Quick actions" style={{ display: 'flex', gap: 6, padding: '0 8px', marginTop: 'clamp(10px, 2dvh, 18px)', maxWidth: 380, marginLeft: 'auto', marginRight: 'auto' }}>
            <Round Icon={Plus} label={p.addLabel ?? 'Add money'} onClick={p.onAddMoney} primary />
            <Round Icon={Send} label="Send" onClick={() => p.go('send')} />
            <Round Icon={ArrowLeftRight} label="Trade" onClick={() => p.go('trade')} />
          </div>
        )}
        {p.hideActions && p.bankAction && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 'clamp(14px, 2dvh, 18px)' }}>
            <button onClick={p.bankAction.onClick} className="nan-home-hit" style={{ minHeight: 44, padding: '0 22px', borderRadius: 22, border: 'none', background: '#fff', color: '#0839B5', fontFamily: F, fontSize: 15, fontWeight: 700, boxShadow: '0 6px 16px rgba(4,30,90,0.28)' }}>{p.bankAction.label}</button>
          </div>
        )}
      </div>

      {/* Content sheet slides up over the hero */}
      <div style={{ position: 'relative', flex: 1, marginTop: -24, padding: `clamp(12px, 1.8dvh, 18px) 16px 16px`, background: pageBg(C), borderRadius: '28px 28px 0 0', boxShadow: C.isDark ? '0 -10px 30px rgba(0,0,0,0.35)' : '0 -8px 24px rgba(11,91,224,0.10)', transition: 'background-color .25s ease' }}>
      {/* NAN name: a quiet row until claimed, then the pay link */}
      {p.nanHandle ? (
        <PayLinkCard C={C} nanHandle={p.nanHandle} onGetName={() => p.go('nan-name')} />
      ) : (
        <button onClick={() => p.go('nan-name')} className="nan-home-hit" aria-label="Claim your Nαn name" style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '12px 12px 12px 14px', marginTop: 0 }}>
          <span aria-hidden style={{ width: 44, height: 44, borderRadius: 22, flexShrink: 0, background: C.isDark ? 'rgba(76,154,255,0.16)' : '#E8EFFD', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AtSign size={22} strokeWidth={2.2} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: C.text }}>Claim your Nαn name</span>
            <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 2 }}>Get a pay link like @you</span>
          </span>
          <span aria-hidden style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 2, height: 36, padding: '0 10px 0 16px', borderRadius: 18, background: C.blue, color: '#fff', fontSize: 14, fontWeight: 700 }}>
            Claim <ChevronRight size={16} />
          </span>
        </button>
      )}

      {/* History */}
      <div style={card}>
        <TransactionsPreview C={C} fmt={p.formatTx} items={p.recent} standalone onSeeAll={p.onSeeAll} onSelect={p.onSelectTx} />
      </div>

      {/* Insights come after the history */}
      <div style={{ marginTop: 'clamp(4px, 1dvh, 10px)' }}>
        <InsightCards C={C} period={p.period} onPeriod={p.onPeriod} rangeLabel={p.rangeLabel} hidden={p.hidden} insights={p.insights} received={p.received} spent={p.spent} netText={p.netText} />
      </div>

      {/* Refer and earn */}
      <section aria-label="Refer and earn" style={{ position: 'relative', overflow: 'hidden', marginTop: 'clamp(8px, 1.4dvh, 14px)', borderRadius: 22, padding: '18px 16px', background: 'linear-gradient(135deg, #0B2A8A 0%, #0839B5 55%, #0B4FE0 100%)', color: '#fff', boxShadow: '0 8px 22px rgba(8,57,181,0.28)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
              <Gift size={20} color="#FFC83D" aria-hidden /> Refer &amp; Earn
            </div>
            <div style={{ margin: '8px 0 14px', fontSize: 13.5, lineHeight: 1.45, color: 'rgba(255,255,255,0.86)' }}>
              Share your referral link with friends and earn USDC when they join.
            </div>
            <button onClick={p.onReferrals} className="nan-home-hit" style={{ minHeight: 40, padding: '0 16px', borderRadius: 20, border: 'none', background: '#fff', color: '#0839B5', fontFamily: F, fontSize: 14, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              View referrals <ArrowRight size={16} />
            </button>
          </div>
          <span aria-hidden style={{ width: 76, height: 76, borderRadius: 38, flexShrink: 0, background: 'rgba(255,255,255,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Gift size={36} strokeWidth={1.7} />
          </span>
        </div>
      </section>

      </div>
    </div>
  )
}
