import type { ElementType } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ArrowLeftRight, AtSign, ChevronDown, ChevronRight, Eye, EyeOff, Briefcase, Plus, Send, SlidersHorizontal } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, GAP, NUM, PAD, cardBox } from './shared'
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
  /** Label for the quick switch between dollars and the local currency, e.g. "Show in USD". */
  toggleLabel: string
  onToggleCurrency: () => void
  nanHandle: string
  recent: ActivityItem[]
  /** 'empty' when the balance is zero, 'low' when under $5, otherwise null. Makes Add money stand out. */
  lowBalance: 'empty' | 'low' | null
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
  /** Label of the first round action ("Add money", or "Fund" on a bank account). */
  addLabel?: string
}

/** Page background that fills the shell's side padding so the white cards stand out. */
const pageBg = (C: NanTheme) => (C.isDark ? C.bg : '#F1F4F9')

function Round({ C, Icon, label, onClick, primary }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void; primary?: boolean }) {
  const size = 'clamp(52px, 14vw, 58px)'
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: size, height: size, borderRadius: '50%', background: primary ? C.blue : C.surf, color: primary ? '#fff' : C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${primary ? C.blue : C.bdr}`, boxShadow: primary ? `0 4px 12px ${C.blue}55` : C.isDark ? 'none' : '0 2px 6px rgba(16,24,40,0.06)' }}>
        <Icon size={24} strokeWidth={1.8} />
      </span>
      <span style={{ fontSize: 13.5, fontWeight: primary ? 700 : 500, letterSpacing: '-0.005em', color: primary ? C.text : C.t2, whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/**
 * Calmer Home layout: grey page, centered balance with no card around it, large round actions,
 * quiet shortcut tiles, and one white card per topic. Same data as the current Home.
 */
export function HomeCalm(p: Props) {
  const { C } = p
  const card = { ...cardBox(C), marginBottom: GAP, padding: PAD }
  const HERO = 'rgba(255,255,255,'
  return (
    <div style={{ background: pageBg(C), margin: '-6px -16px -20px', minHeight: '100%', fontFamily: F, boxSizing: 'border-box' }}>
      {/* Blue hero: greeting and total balance */}
      <div style={{ padding: '10px 16px clamp(34px, 4.5dvh, 44px)', background: `radial-gradient(120% 90% at 88% -10%, ${HERO}0.20) 0%, ${HERO}0) 55%), linear-gradient(165deg, #1677FF 0%, #0B5BE0 100%)`, color: '#fff' }}>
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
                    style={{ flexShrink: 0, minHeight: 0, height: 34, padding: 0, border: 'none', background: 'none', color: '#fff', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: on ? 17 : 14, fontWeight: on ? 700 : 500, letterSpacing: on ? '-0.02em' : 0, opacity: on ? 1 : it.dim ? 0.45 : 0.75, borderBottom: `2px solid ${on ? '#fff' : 'transparent'}`, ...NUM }}>
                    {it.flag && <span aria-hidden style={{ fontSize: on ? 18 : 15, lineHeight: 1 }}>{it.flag}</span>}
                    {it.label}
                  </button>
                )
              })}
            </div>
          </div>
        } />

        <section aria-label="Total balance" style={{ textAlign: 'center', padding: `clamp(6px, 1.4dvh, 14px) 0 0` }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, color: `${HERO}0.82)` }}>
            {p.balanceLabel ?? 'Total balance'}
            <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Show accounts" style={{ minHeight: 0, height: 28, padding: '0 10px', borderRadius: 14, border: 'none', background: `${HERO}0.20)`, color: '#fff', fontFamily: F, fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {p.currencyCode} <ChevronDown size={14} />
            </button>
            <button onClick={p.onToggleHidden} className="nan-home-hit" aria-pressed={p.hidden} aria-label={p.hidden ? 'Show balance' : 'Hide balance'} style={{ minHeight: 0, width: 28, height: 28, padding: 0, border: 'none', background: 'none', color: `${HERO}0.9)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {p.hidden ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <div style={{ position: 'relative' }}>
            <div key={p.currencyCode} className="nan-fade-in" aria-live="polite" style={{ marginTop: 6, fontSize: 'clamp(36px, 11vw, 46px)', fontWeight: 700, letterSpacing: '-0.035em', lineHeight: 1.1, color: '#fff', ...NUM }}>
              {p.isLoading ? <span style={{ display: 'inline-block', width: 150, height: 40, borderRadius: 10, background: `${HERO}0.22)`, verticalAlign: 'middle' }} /> : p.hidden ? '••••••' : `${p.symbol}${p.headline}`}
            </div>
            <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-label="Open all accounts" style={{ position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)', minHeight: 0, width: 36, height: 36, padding: 0, border: 'none', background: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChevronRight size={28} /></button>
          </div>
          {!p.isLoading && !p.hidden && (
            <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              {p.subline && <span style={{ fontSize: 13, color: `${HERO}0.78)`, ...NUM }}>{p.subline}</span>}
              {p.toggleLabel && <button onClick={p.onToggleCurrency} className="nan-home-hit" aria-label={p.toggleLabel} style={{ minHeight: 0, height: 26, padding: '0 11px', borderRadius: 13, border: `1px solid ${HERO}0.35)`, background: 'transparent', color: '#fff', fontFamily: F, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ArrowLeftRight size={12} /> {p.toggleLabel}
              </button>}
            </div>
          )}
          {p.hydrated && !p.hasWallet && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ fontSize: 13, color: `${HERO}0.85)`, marginBottom: 8 }}>Connect a wallet to see your balance</div>
              <ConnectKitButton />
            </div>
          )}
        </section>
      </div>

      {/* Content sheet slides up over the hero */}
      <div style={{ position: 'relative', marginTop: -24, padding: `clamp(14px, 2.2dvh, 20px) 16px 24px`, background: pageBg(C), borderRadius: '28px 28px 0 0' }}>
      {/* Main actions */}
      <div role="group" aria-label="Quick actions" style={{ display: 'flex', gap: 6, padding: `0 4px ${GAP}` }}>
        <Round C={C} Icon={Plus} label={p.addLabel ?? 'Add money'} onClick={p.onAddMoney} primary={!!p.lowBalance} />
        <Round C={C} Icon={Send} label="Send" onClick={() => p.go('send')} />
        <Round C={C} Icon={ArrowLeftRight} label="Trade" onClick={() => p.go('trade')} />
      </div>

      {p.lowBalance && (
        <button onClick={p.onAddMoney} className="nan-home-hit" style={{ display: 'block', margin: `-4px auto ${GAP}`, padding: '4px 12px', minHeight: 0, border: 'none', background: 'none', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue }}>
          {p.lowBalance === 'empty' ? 'Add your first dollars' : 'Running low? Add money in seconds'}
        </button>
      )}

      {/* NAN name: a quiet row until claimed, then the pay link */}
      {p.nanHandle ? (
        <PayLinkCard C={C} nanHandle={p.nanHandle} onGetName={() => p.go('nan-name')} />
      ) : (
        <button onClick={() => p.go('nan-name')} className="nan-home-hit" aria-label="Claim your NAN name" style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '10px 10px 10px 14px', marginTop: 4, background: C.isDark ? C.blueDim : '#EAF2FF', border: `1px solid ${C.blue}33`, boxShadow: 'none' }}>
          <span style={{ width: 38, height: 38, borderRadius: 12, flexShrink: 0, background: C.surf, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AtSign size={18} strokeWidth={2.2} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>Claim your NAN name</span>
            <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 1 }}>Your own pay link, like @you</span>
          </span>
          <span aria-hidden style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 2, height: 32, padding: '0 8px 0 14px', borderRadius: 16, background: C.blue, color: '#fff', fontSize: 13, fontWeight: 600 }}>
            Claim <ChevronRight size={14} />
          </span>
        </button>
      )}

      {/* One quiet row for business tools and things that are not needed every day */}
      <button onClick={() => p.go('more')} className="nan-home-hit" aria-label="Business" style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 16px' }}>
        <span style={{ width: 46, height: 46, borderRadius: 23, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Briefcase size={20} strokeWidth={1.9} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: C.text }}>Business</span>
          <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Rewards · Invoices · Payroll</span>
        </span>
        <ChevronRight size={16} color={C.t3} />
      </button>

      {/* History */}
      <div style={card}>
        <TransactionsPreview C={C} items={p.recent} standalone onSeeAll={p.onSeeAll} onSelect={p.onSelectTx} />
      </div>

      {/* Insights keep their original design */}
      <InsightCards C={C} period={p.period} onPeriod={p.onPeriod} rangeLabel={p.rangeLabel} hidden={p.hidden} insights={p.insights} />
      </div>
    </div>
  )
}
