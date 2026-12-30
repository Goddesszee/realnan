import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, Clock, Gift, Info, RotateCcw } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { motionFor, movingCount, type MotionItem } from '../../lib/money-motion'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import { RoundBack } from '../ui/RoundBack'
import { FlagBadge } from '../ui/FlagBadge'
import { TokenLogo } from '../ui/TokenLogo'
import { BalanceChart } from './BalanceChart'
import { BalanceHeroCard } from './BalanceHeroCard'
import { AllocationDonut } from './AllocationDonut'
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
  /** A short line under the name when money is still on its way to this account (for example "+€5.00 clearing"). */
  pendingText?: string
  /** False for a currency the person has no account in yet. It is still listed, so every account is one tap away. */
  opened?: boolean
  /** Which account holds the money, one line each, when more than one does. */
  held?: Array<{ label: string; amountText: string; pendingText?: string }>
}
export interface OverviewExtra { id: string; label: string; sub: string; amountText: string; onClick: () => void }

type Level = { t: 'home' } | { t: 'group'; g: 'stables' | 'currencies' } | { t: 'asset'; id: string } | { t: 'rewards' }

/**
 * The full-page balance. The top shows the unified balance, then a row of boxes (stablecoins, currencies, naira, rewards), then every asset down the page.
 * Tapping a box or an asset opens its own full page with the balance in that currency and its chart, and back steps up one page at a time.
 */
export function BalanceOverview({ C, hidden, money, totalUsd, stables, currencies, extras, motion = [], rewards, footer, onReport, onClose }: {
  C: NanTheme
  hidden: boolean
  money: (usd: number) => string
  totalUsd: number
  stables: OverviewRow[]
  currencies: OverviewRow[]
  extras: OverviewExtra[]
  /** Money on its way to or from the accounts, and recent refunds. Already part of the total: it explains it. */
  motion?: MotionItem[]
  /** Omitted for a business, which has no rewards. */
  rewards?: { onOpen: () => void; uses?: number }
  footer?: ReactNode
  /** Opens the statement download. */
  onReport?: () => void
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
  const all: OverviewRow[] = [...stables, ...currencies]
  const sum = (rows: OverviewRow[]) => rows.reduce((n, r) => n + r.usd, 0)
  const byId = (id: string) => all.find(r => r.id === id)
  const icon = (r: Pick<OverviewRow, 'token' | 'flagCode' | 'id'>, size: number) => r.token ? <TokenLogo symbol={r.token} size={size} /> : <FlagBadge code={r.flagCode ?? r.id} size={size} />

  const hero = (label: string, big: string, sub?: string) => (
    <div style={{ textAlign: 'center', padding: '8px 0 14px' }}>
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
        {r.sub && <span style={{ display: 'block', fontSize: 13, color: C.t3 }}>{r.opened === false ? 'Not opened yet' : r.sub}</span>}
        {r.pendingText && <span style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: C.blue }}>{mask(r.pendingText)}</span>}
      </span>
      <span style={{ textAlign: 'right', ...NUM }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{mask(r.amountText)}</span>
        {r.usd > 0 && r.id !== 'USDC' && <span style={{ display: 'block', fontSize: 12.5, color: C.t3 }}>{mask(money(r.usd))}</span>}
      </span>
    </button>
  )

  /** Money on its way and refunds, as plain rows. Part of the total above, so nothing here adds to it. */
  const motionCard = (items: MotionItem[], heading: string) => {
    if (!items.length) return null
    return (
      <section aria-label={heading} style={{ marginTop: 14, borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px 4px', fontSize: 14, fontWeight: 600, color: C.text }}>{heading}</div>
        {items.map((m, i) => {
          const Icon = m.kind === 'refund' ? RotateCcw : m.tone === 'act' ? Info : Clock
          const color = m.kind === 'refund' ? '#16A34A' : m.tone === 'act' ? C.blue : '#D98200'
          return (
            <div key={m.id} style={{ display: 'flex', gap: 12, padding: '12px 16px', borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
              <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, background: C.isDark ? C.bg : '#fff', color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={17} /></span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>{mask(m.title)}</span>
                <span style={{ display: 'block', fontSize: 13, lineHeight: 1.45, color: C.t2, marginTop: 2 }}>{m.text}</span>
              </span>
            </div>
          )
        })}
        <div style={{ height: 6 }} />
      </section>
    )
  }
  /** The items still moving, then the finished refunds, each in its own card. */
  const motionCards = (items: MotionItem[]) => (
    <>
      {motionCard(items.filter(m => m.tone !== 'done'), `On the way (${movingCount(items)})`)}
      {motionCard(items.filter(m => m.tone === 'done'), 'Recent refunds')}
    </>
  )

  const ringBg = C.isDark ? C.surf : '#FFFFFF'
  const overlap = (items: ReactNode[]) => (
    <span aria-hidden style={{ display: 'flex', height: 36, alignItems: 'center' }}>
      {items.map((it, i) => <span key={i} style={{ marginLeft: i ? -9 : 0, display: 'flex', borderRadius: '50%', boxShadow: `0 0 0 2.5px ${ringBg}` }}>{it}</span>)}
    </span>
  )
  const box = (key: string, art: ReactNode, label: string, value: string, onClick: () => void) => (
    <button key={key} onClick={onClick} className="nan-home-hit" aria-label={`${label} ${value}`}
      style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16, padding: '14px 12px 12px', borderRadius: 22, border: `1px solid ${C.bdr}`, background: C.isDark ? C.surf : '#FFFFFF', fontFamily: F, color: C.text, textAlign: 'left', cursor: 'pointer' }}>
      {art}
      <span style={{ minWidth: 0, maxWidth: '100%' }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 500, lineHeight: 1.25 }}>{label}</span>
        <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...NUM }}>{mask(value)}</span>
      </span>
    </button>
  )
  const flagCodes = currencies.slice(0, 3).map(c => c.flagCode ?? c.id)

  let title = 'Balance'
  let content: ReactNode = null
  if (level.t === 'home') {
    content = (
      <>
        <BalanceHeroCard C={C} hidden={hidden} label="Unified balance" big={money(totalUsd)} money={money} />
        {motionCards(motion)}

        <h2 style={{ margin: '22px 2px 10px', fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>Quick access</h2>
        <div role="group" aria-label="Balance groups" style={{ display: 'grid', gridTemplateColumns: `repeat(${rewards ? 3 : 2}, minmax(0, 1fr))`, gap: 10 }}>
          {box('stables', overlap([<TokenLogo key="u" symbol="USDC" size={30} />, <TokenLogo key="e" symbol="EURC" size={30} />]), 'Stablecoins', money(sum(stables)), () => open({ t: 'group', g: 'stables' }))}
          {box('currencies', overlap(flagCodes.map(c => <FlagBadge key={c} code={c} size={30} />)), 'Currencies', money(sum(currencies)), () => open({ t: 'group', g: 'currencies' }))}
          {rewards && box('rewards', <span style={{ width: 36, height: 36, borderRadius: 18, background: 'var(--nan-blue-dim)', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Gift size={18} strokeWidth={2} /></span>, 'Rewards', 'View', () => open({ t: 'rewards' }))}
        </div>

        <div style={{ marginTop: 14 }}>
          <AllocationDonut C={C} hidden={hidden} slices={[
            { label: 'Stablecoins', usd: sum(stables) },
            { label: 'Currencies', usd: sum(currencies) },
          ]} />
        </div>

        <div style={{ height: 8 }} />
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
        {onReport && (
          <button onClick={onReport} className="nan-home-hit" style={{ width: '100%', height: 56, margin: '18px 0 20px', borderRadius: 28, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16.5, fontWeight: 600, cursor: 'pointer', boxShadow: '0 10px 22px rgba(18,89,245,0.28)' }}>Download statement</button>
        )}
      </>
    )
  } else if (level.t === 'group') {
    const rows = level.g === 'stables' ? stables : currencies
    title = level.g === 'stables' ? 'Stablecoins' : 'Currencies'
    content = (
      <>
        {hero(`Total ${title.toLowerCase()}`, money(sum(rows)))}
        {!rows.length && <div style={{ textAlign: 'center', fontSize: 14, color: C.t3, padding: '24px 0' }}>Nothing here yet.</div>}
        {level.g === 'currencies' && rows.some(r => r.opened === false) ? (
          <>
            <div style={{ margin: '4px 2px 0', fontSize: 13, fontWeight: 600, color: C.t3 }}>Your accounts</div>
            <div>{rows.filter(r => r.opened !== false).map(row)}</div>
            <div style={{ margin: '14px 2px 0', fontSize: 13, fontWeight: 600, color: C.t3 }}>Open another account</div>
            <div>{rows.filter(r => r.opened === false).map(row)}</div>
          </>
        ) : rows.length > 0 && <div>{rows.map(row)}</div>}
        {level.g === 'currencies' && motionCards(motion.filter(m => m.code !== 'USDC' && m.code !== 'EURC'))}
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
          {r.held && r.held.length > 1 && (
            <section aria-label="Where it is held" style={{ marginBottom: 14, borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', overflow: 'hidden' }}>
              <div style={{ padding: '14px 16px 4px', fontSize: 14, fontWeight: 600, color: C.text }}>Where it is held</div>
              {r.held.map((h, i) => (
                <div key={h.label} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>{h.label}</span>
                    {h.pendingText && <span style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: C.blue }}>{mask(h.pendingText)}</span>}
                  </span>
                  <span style={{ fontSize: 14.5, fontWeight: 600, color: C.text, ...NUM }}>{mask(h.amountText)}</span>
                </div>
              ))}
              <div style={{ height: 6 }} />
            </section>
          )}
          {motionCards(motionFor(motion, r.id))}
          <div style={{ height: 14 }} />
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

  return (
    <div role="dialog" aria-modal="true" aria-label={title}
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, paddingBottom: 'var(--nan-nav-h, 0px)', boxSizing: 'border-box', zIndex: 1000, background: C.bg, color: C.text, fontFamily: F, overflowY: 'auto' }}>
      <div style={{ padding: '8px 16px 0' }}>
        <div style={{ position: 'relative', maxWidth: 560, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 46 }}>
          <span style={{ position: 'absolute', left: 0 }}><RoundBack onClick={back} /></span>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</h1>
        </div>
      </div>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '6px 16px max(32px, env(safe-area-inset-bottom, 0px))' }}>{content}</div>
    </div>
  )
}
