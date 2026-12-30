import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Banknote, ChevronRight, Coins, Gift, Globe, Layers, RefreshCw } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import { RoundBack } from '../ui/RoundBack'
import { FlagBadge } from '../ui/FlagBadge'
import { TokenLogo } from '../ui/TokenLogo'
import { BalanceChart } from './BalanceChart'
import { MethodCard } from './MethodCard'
import { F, NUM } from './shared'

export interface OverviewAction { label: string; onClick: () => void }
export interface OverviewRow {
  id: string
  label: string
  sub?: string
  /** Dollar value, for the totals and the "about" line. */
  usd: number
  /** The balance in its own currency, already formatted. */
  amountText: string
  token?: 'USDC' | 'EURC'
  flagCode?: string
  /** Formats an amount of this currency for the chart. */
  fmt: (n: number) => string
  actions?: OverviewAction[]
}
export interface OverviewExtra { id: string; label: string; sub: string; amountText: string; onClick: () => void }

type Level = { t: 'home' } | { t: 'group'; g: 'stables' | 'currencies' } | { t: 'asset'; id: string } | { t: 'rewards' }

/**
 * The full-page balance. The top shows the unified balance, then a row of boxes (stablecoins, currencies, naira, rewards), then every asset down the page.
 * Tapping a box or an asset opens its own full page with the balance in that currency and its chart, and back steps up one page at a time.
 */
export function BalanceOverview({ C, hidden, money, totalUsd, stables, currencies, naira, extras, rewards, footer, onRefresh, onClose }: {
  C: NanTheme
  hidden: boolean
  money: (usd: number) => string
  totalUsd: number
  stables: OverviewRow[]
  currencies: OverviewRow[]
  naira?: OverviewRow
  extras: OverviewExtra[]
  /** Omitted for a business, which has no rewards. */
  rewards?: { onOpen: () => void; uses?: number }
  footer?: ReactNode
  /** Reloads every balance; the circle arrow beside "Your assets". */
  onRefresh?: () => void
  onClose: () => void
}) {
  const [stack, setStack] = useState<Level[]>([{ t: 'home' }])
  const level = stack[stack.length - 1]
  const back = () => (stack.length > 1 ? setStack(s => s.slice(0, -1)) : onClose())
  const open = (l: Level) => setStack(s => [...s, l])
  useCloseOnNav(onClose)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') back() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const mask = (s: string) => (hidden ? '••••' : s)
  const all: OverviewRow[] = [...stables, ...currencies, ...(naira ? [naira] : [])]
  const sum = (rows: OverviewRow[]) => rows.reduce((n, r) => n + r.usd, 0)
  const byId = (id: string) => all.find(r => r.id === id)
  const icon = (r: Pick<OverviewRow, 'token' | 'flagCode' | 'id'>, size: number) => r.token ? <TokenLogo symbol={r.token} size={size} /> : <FlagBadge code={r.flagCode ?? r.id} size={size} />

  const hero = (label: string, big: string, sub?: string) => (
    <div style={{ textAlign: 'center', padding: '2px 0 16px' }}>
      <div style={{ fontSize: 13.5, color: C.t3 }}>{label}</div>
      <div key={label + big} className="nan-fade-in" aria-live="polite" style={{ fontSize: 'min(46px, 6.6dvh)', fontWeight: 500, letterSpacing: '-0.035em', lineHeight: 1.12, color: C.text, margin: '4px 0 2px', ...NUM }}>{mask(big)}</div>
      {sub && <div style={{ fontSize: 14, color: C.t2, ...NUM }}>{mask(sub)}</div>}
    </div>
  )

  const row = (r: OverviewRow) => (
    <button key={r.id} onClick={() => open({ t: 'asset', id: r.id })} className="nan-home-hit" aria-label={`${r.label} ${r.amountText}`}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, minHeight: 66, padding: '8px 0', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text, cursor: 'pointer' }}>
      {icon(r, 44)}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16.5, fontWeight: 600 }}>{r.label}</span>
        {r.sub && <span style={{ display: 'block', fontSize: 13, color: C.t3 }}>{r.sub}</span>}
      </span>
      <span style={{ textAlign: 'right', ...NUM }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{mask(r.amountText)}</span>
        {r.usd > 0 && r.id !== 'USDC' && <span style={{ display: 'block', fontSize: 12.5, color: C.t3 }}>{mask(money(r.usd))}</span>}
      </span>
    </button>
  )

  const box = (key: string, Icon: typeof Coins, label: string, value: string, onClick: () => void) => (
    <button key={key} onClick={onClick} className="nan-home-hit" aria-label={`${label} ${value}`}
      style={{ flex: '0 0 auto', width: 152, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14, padding: 14, borderRadius: 22, border: `1px solid ${C.bdr}`, background: C.bg, fontFamily: F, color: C.text, textAlign: 'left', cursor: 'pointer', scrollSnapAlign: 'start' }}>
      <span style={{ width: 38, height: 38, borderRadius: 19, background: 'var(--nan-blue-dim)', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={19} strokeWidth={2} /></span>
      <span>
        <span style={{ display: 'block', fontSize: 13.5, color: C.t3 }}>{label}</span>
        <span style={{ display: 'block', fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 2, ...NUM }}>{mask(value)}</span>
      </span>
    </button>
  )

  let title = 'Balance'
  let content: ReactNode = null
  if (level.t === 'home') {
    content = (
      <>
        {hero('Unified balance', money(totalUsd))}
        {/* The Nαn card, tilted, with the next card waiting at its side and the boxes lying over its lower edge */}
        <div style={{ position: 'relative', height: 150, margin: '0 -16px', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 16, top: 6 }}>
            <MethodCard look="blue" Icon={Layers} title="Unified balance" kind="Wallet · Arc network" width={300} style={{ transform: 'rotate(-3deg)', transformOrigin: 'left top' }} />
          </div>
          <button onClick={() => open({ t: 'group', g: 'stables' })} aria-label="Stablecoins" className="nan-home-hit"
            style={{ position: 'absolute', left: 340, top: 22, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}>
            <MethodCard look="black" Icon={Coins} title="Stablecoins" kind={mask(money(sum(stables)))} width={300} style={{ transform: 'rotate(-3deg)', transformOrigin: 'left top' }} />
          </button>
        </div>
        <div role="group" aria-label="Balance groups" style={{ position: 'relative', zIndex: 1, display: 'flex', gap: 10, overflowX: 'auto', scrollbarWidth: 'none', scrollSnapType: 'x proximity', margin: '-26px -16px 0', padding: '2px 16px 4px' }}>
          {box('stables', Coins, 'Stablecoins', money(sum(stables)), () => open({ t: 'group', g: 'stables' }))}
          {box('currencies', Globe, 'Currencies', money(sum(currencies)), () => open({ t: 'group', g: 'currencies' }))}
          {naira && box('naira', Banknote, 'Naira', naira.amountText, () => open({ t: 'asset', id: naira.id }))}
          {rewards && box('rewards', Gift, 'Rewards', 'View', () => open({ t: 'rewards' }))}
        </div>
        {/* Every asset, on its own soft panel */}
        <div style={{ margin: '18px -16px 0', padding: '16px 16px 28px', background: C.isDark ? C.surf : '#F5F6F8', borderRadius: '28px 28px 0 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 14.5, fontWeight: 600, color: C.t2, marginBottom: 6 }}>
            Your assets
            {onRefresh && <button onClick={onRefresh} aria-label="Refresh balances" style={{ width: 28, height: 28, borderRadius: 14, border: 'none', background: 'transparent', color: C.t3, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><RefreshCw size={15} /></button>}
          </div>
          {all.map(row)}
          {extras.map(x => (
            <button key={x.id} onClick={x.onClick} className="nan-home-hit"
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, padding: '8px 0', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text, cursor: 'pointer' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{x.label}</span>
                <span style={{ display: 'block', fontSize: 13, color: C.t3 }}>{x.sub}</span>
              </span>
              <span style={{ fontSize: 15.5, fontWeight: 600, ...NUM }}>{mask(x.amountText)}</span>
              <ChevronRight size={18} color={C.t3} />
            </button>
          ))}
          {footer}
        </div>
      </>
    )
  } else if (level.t === 'group') {
    const rows = level.g === 'stables' ? stables : currencies
    title = level.g === 'stables' ? 'Stablecoins' : 'Currencies'
    content = (
      <>
        {hero(`Total ${title.toLowerCase()}`, money(sum(rows)))}
        {rows.length ? <div>{rows.map(row)}</div> : <div style={{ textAlign: 'center', fontSize: 14, color: C.t3, padding: '24px 0' }}>Nothing here yet.</div>}
      </>
    )
  } else if (level.t === 'asset') {
    const r = byId(level.id)
    if (!r) { content = null } else {
      title = r.label
      content = (
        <>
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 6 }}>{icon(r, 56)}</div>
          {hero(`${r.label} balance`, r.amountText, r.id !== 'USDC' && r.usd > 0 ? `about ${money(r.usd)}` : undefined)}
          {r.actions && r.actions.length > 0 && (
            <div style={{ display: 'flex', gap: 10, margin: '0 0 16px' }}>
              {r.actions.map((a, i) => (
                <button key={a.label} onClick={a.onClick} className="nan-home-hit"
                  style={{ flex: 1, height: 48, borderRadius: 24, border: 'none', background: i === 0 ? C.blue : C.isDark ? C.surf2 : '#F1F3F6', color: i === 0 ? '#fff' : C.text, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>{a.label}</button>
              ))}
            </div>
          )}
          <BalanceChart C={C} hidden={hidden} id={r.id} token={r.token} label={r.label} fmt={r.fmt} />
        </>
      )
    }
  } else {
    title = 'Rewards'
    content = (
      <div style={{ textAlign: 'center', padding: '28px 0' }}>
        <span style={{ width: 64, height: 64, borderRadius: 32, background: 'var(--nan-blue-dim)', color: C.blue, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Gift size={30} /></span>
        <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, margin: '16px 0 4px' }}>Rewards</div>
        <div style={{ fontSize: 14.5, color: C.t2 }}>{rewards?.uses ? `${rewards.uses} ${rewards.uses === 1 ? 'friend has' : 'friends have'} joined with your link.` : 'Earn USDC when friends join with your link.'}</div>
        <button onClick={rewards?.onOpen} className="nan-home-hit" style={{ width: '100%', height: 54, marginTop: 24, borderRadius: 27, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Open rewards</button>
      </div>
    )
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title}
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, paddingBottom: 'var(--nan-nav-h, 0px)', boxSizing: 'border-box', zIndex: 1000, background: C.bg, color: C.text, fontFamily: F, overflowY: 'auto' }}>
      <div style={{ padding: '12px 16px 8px' }}>
        <div style={{ maxWidth: 560, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 12, height: 44 }}>
          <RoundBack onClick={back} />
          {level.t !== 'home' && <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</h1>}
        </div>
      </div>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: level.t === 'home' ? '4px 16px 0' : '4px 16px max(40px, env(safe-area-inset-bottom, 0px))' }}>{content}</div>
    </div>,
    document.body,
  )
}
