import type { ElementType } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ArrowDownToLine, ArrowLeftRight, AtSign, Bot, ChevronDown, ChevronRight, Eye, EyeOff, FileText, Repeat, Send, Users } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, cardBox } from './shared'
import { HomeHeader } from './HomeHeader'
import { PayLinkCard } from './PayLinkCard'
import { TransactionsPreview } from './TransactionsPreview'

interface Props {
  C: NanTheme
  name: string
  avatarUrl?: string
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
  nanHandle: string
  recent: ActivityItem[]
  weekIncome: string
  weekSpent: string
  weekLabel: string
  go: (view: string) => void
  onAddMoney: () => void
  onSeeAll: () => void
  onSelectTx: (i: ActivityItem) => void
  onSwitchOld: () => void
}

/** Page background that fills the shell's side padding so the white cards stand out. */
const pageBg = (C: NanTheme) => (C.isDark ? C.bg : '#F1F4F9')

function Round({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: 56, height: 56, borderRadius: 28, background: C.surf, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.06)', border: C.isDark ? `1px solid ${C.bdr}` : 'none' }}>
        <Icon size={22} strokeWidth={1.9} />
      </span>
      <span style={{ fontSize: 13, fontWeight: 500, color: C.text, whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

function Tile({ C, Icon, label, color, onClick }: { C: NanTheme; Icon: ElementType; label: string; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: 52, height: 52, borderRadius: 16, background: `${color}1A`, color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={22} strokeWidth={1.9} />
      </span>
      <span style={{ fontSize: 12.5, fontWeight: 500, color: C.text, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/**
 * Calmer Home layout: grey page, centered balance with no card around it, large round actions,
 * quiet shortcut tiles, and one white card per topic. Same data as the current Home.
 */
export function HomeCalm(p: Props) {
  const { C } = p
  const card = { ...cardBox(C), marginBottom: 12, padding: 16 }
  return (
    <div style={{ background: pageBg(C), margin: '-6px -16px -20px', padding: '6px 16px 24px', minHeight: '100%', fontFamily: F, boxSizing: 'border-box' }}>
      <HomeHeader C={C} name={p.name} avatarUrl={p.avatarUrl} onProfile={() => p.go('profile')} onSearch={() => p.go('search')} />

      {/* Balance, no card */}
      <section aria-label="Total balance" style={{ textAlign: 'center', padding: '14px 0 18px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, color: C.t2 }}>
          Total balance
          <button onClick={p.onOpenAccounts} className="nan-home-hit" aria-haspopup="dialog" aria-label="Show accounts" style={{ minHeight: 0, height: 28, padding: '0 10px', borderRadius: 14, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {p.currencyCode} <ChevronDown size={14} />
          </button>
          <button onClick={p.onToggleHidden} className="nan-home-hit" aria-pressed={p.hidden} aria-label={p.hidden ? 'Show balance' : 'Hide balance'} style={{ minHeight: 0, width: 28, height: 28, padding: 0, border: 'none', background: 'none', color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {p.hidden ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        <div aria-live="polite" style={{ marginTop: 6, fontSize: 'clamp(34px, 11vw, 44px)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, color: C.text, ...NUM }}>
          {p.isLoading ? <span style={{ display: 'inline-block', width: 150, height: 40, borderRadius: 10, background: C.surf2, verticalAlign: 'middle' }} /> : p.hidden ? '••••••' : `${p.symbol}${p.headline}`}
        </div>
        {!p.isLoading && !p.hidden && p.subline && <div style={{ marginTop: 4, fontSize: 13, color: C.t3, ...NUM }}>{p.subline}</div>}
        {p.hydrated && !p.hasWallet && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: 13, color: C.t2, marginBottom: 8 }}>Connect a wallet to see your balance</div>
            <ConnectKitButton />
          </div>
        )}
      </section>

      {/* Main actions */}
      <div role="group" aria-label="Quick actions" style={{ display: 'flex', gap: 8, padding: '0 4px 20px' }}>
        <Round C={C} Icon={ArrowDownToLine} label="Add money" onClick={p.onAddMoney} />
        <Round C={C} Icon={Send} label="Send" onClick={() => p.go('send')} />
        <Round C={C} Icon={ArrowLeftRight} label="Swap" onClick={() => p.go('swap')} />
        <Round C={C} Icon={Bot} label="NAN AI" onClick={() => p.go('agent')} />
      </div>

      {/* NAN name: a quiet row until claimed, then the pay link */}
      {p.nanHandle ? (
        <PayLinkCard C={C} nanHandle={p.nanHandle} onGetName={() => p.go('nan-name')} />
      ) : (
        <button onClick={() => p.go('nan-name')} className="nan-home-hit" aria-label="Claim your NAN name" style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '12px 14px' }}>
          <span style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AtSign size={18} strokeWidth={2.2} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>Claim your NAN name</span>
            <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 1 }}>Your own pay link, like @you</span>
          </span>
          <ChevronRight size={16} color={C.t3} />
        </button>
      )}

      {/* History */}
      <div style={card}>
        <TransactionsPreview C={C} items={p.recent} standalone onSeeAll={p.onSeeAll} onSelect={p.onSelectTx} />
      </div>

      {/* Shortcuts */}
      <section aria-label="Shortcuts" style={card}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>Shortcuts</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <Tile C={C} Icon={FileText} label="Invoices" color="#1677FF" onClick={() => p.go('invoices')} />
          <Tile C={C} Icon={Repeat} label="Recurring" color="#12A150" onClick={() => p.go('recurring')} />
          <Tile C={C} Icon={Users} label="Payroll" color="#F08A24" onClick={() => p.go('payroll')} />
          <Tile C={C} Icon={ArrowLeftRight} label="Bridge" color="#7A5AF8" onClick={() => p.go('bridge')} />
        </div>
      </section>

      {/* This week */}
      <section aria-label="This week" style={card}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>This week</h2>
          <span style={{ fontSize: 12.5, color: C.t3 }}>{p.weekLabel}</span>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, padding: '12px 14px', borderRadius: 14, background: C.surf2 }}>
            <div style={{ fontSize: 12.5, color: C.t2 }}>Received</div>
            <div style={{ marginTop: 2, fontSize: 17, fontWeight: 600, color: C.green, ...NUM }}>{p.hidden ? '••••' : p.weekIncome}</div>
          </div>
          <div style={{ flex: 1, minWidth: 0, padding: '12px 14px', borderRadius: 14, background: C.surf2 }}>
            <div style={{ fontSize: 12.5, color: C.t2 }}>Spent</div>
            <div style={{ marginTop: 2, fontSize: 17, fontWeight: 600, color: C.text, ...NUM }}>{p.hidden ? '••••' : p.weekSpent}</div>
          </div>
        </div>
      </section>

      <button onClick={p.onSwitchOld} style={{ display: 'block', margin: '4px auto 0', minHeight: 0, padding: '8px 12px', border: 'none', background: 'none', fontFamily: F, fontSize: 12.5, color: C.t3, textDecoration: 'underline' }}>
        Switch back to the current look
      </button>
    </div>
  )
}
