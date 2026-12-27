import { useEffect, useMemo, useRef, useState, type ElementType } from 'react'
import { BellRing, CalendarSync, Check, ChartColumn, ChevronDown, FileText, UserRound, Users } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { F, NUM } from './shared'
import { TransactionRow } from './TransactionRow'
import type { Insight, Period } from './InsightCards'
import { RemindersSheet, invoicesNeedingReminder } from './RemindersSheet'

interface Props {
  C: NanTheme
  hidden: boolean
  /** Money in first, then money out, for the open period. */
  insights: Insight[]
  period: Period
  onPeriod: (p: Period) => void
  /** Formats a dollar amount in the currency the balance is shown in. */
  formatUsd: (usd: number) => string
  recent: ActivityItem[]
  formatTx?: (i: ActivityItem) => string
  go: (view: string) => void
  onSeeAll: () => void
  onSelectTx: (i: ActivityItem) => void
}

const UNPAID = new Set(['sent', 'viewed', 'partially_paid', 'overdue'])
const DAY = 86_400_000
const RECENT_ROWS = 5

/** The soft Nαn-blue wash used on the overview cards and shortcuts. */
const tint = (C: NanTheme) => ({ background: C.isDark ? 'rgba(18,89,245,0.10)' : '#F5F8FF', border: `1px solid ${C.isDark ? 'rgba(18,89,245,0.28)' : '#DCE6FB'}` })

/** One figure card: a small label over a large value. */
function Stat({ C, label, value, hidden, onClick }: { C: NanTheme; label: string; value: string; hidden: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="nan-home-hit"
      aria-label={`${label}: ${hidden ? 'hidden' : value}`}
      style={{ minWidth: 0, textAlign: 'left', padding: '10px 14px 12px', borderRadius: 18, ...tint(C), fontFamily: F, cursor: onClick ? 'pointer' : 'default' }}
    >
      <span style={{ display: 'block', fontSize: 13, color: C.t2, lineHeight: '17px' }}>{label}</span>
      <span style={{ display: 'block', marginTop: 4, fontSize: 'clamp(18px, 5vw, 21px)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, color: C.text, overflowWrap: 'anywhere', ...NUM }}>{hidden ? '••••' : value}</span>
    </button>
  )
}

/** A soft square shortcut with a line icon and its name underneath. */
function Tile({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: 48, height: 48, borderRadius: 16, ...tint(C), boxSizing: 'border-box', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={21} strokeWidth={1.5} />
      </span>
      <span style={{ fontSize: 12, fontWeight: 500, lineHeight: 1.2, color: C.text, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}


const PERIODS: { key: Period; label: string }[] = [{ key: 'week', label: 'This week' }, { key: 'month', label: 'This month' }]

/** The "This week / This month" switch: a small button that opens a two-option menu. */
function PeriodMenu({ C, period, onPeriod }: { C: NanTheme; period: Period; onPeriod: (p: Period) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  return (
    <div ref={box} style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label="Overview period" className="nan-home-hit" style={{ height: 32, padding: 0, display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: C.t2, fontFamily: F, fontSize: 14 }}>
        {PERIODS.find(x => x.key === period)?.label}
        <ChevronDown size={16} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' }} />
      </button>
      {open && (
        <div role="listbox" aria-label="Overview period" style={{ position: 'absolute', right: 0, top: 36, zIndex: 20, minWidth: 150, padding: 6, borderRadius: 16, background: C.isDark ? C.surf3 : '#fff', border: `1px solid ${C.bdr2}`, boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
          {PERIODS.map(x => (
            <button key={x.key} role="option" aria-selected={x.key === period} onClick={() => { onPeriod(x.key); setOpen(false) }} className="nan-home-hit" style={{ width: '100%', height: 40, padding: '0 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: 'none', borderRadius: 10, background: x.key === period ? C.blueDim : 'transparent', color: x.key === period ? C.blue : C.text, fontFamily: F, fontSize: 14, fontWeight: 500 }}>
              {x.label}{x.key === period && <Check size={16} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The business Home below the blue header: overview figures, management shortcuts and recent transactions. */
export function BusinessHome({ C, hidden, insights, period, onPeriod, formatUsd, recent, formatTx, go, onSeeAll, onSelectTx }: Props) {
  const invoices = useAppStore(s => s.invoices)
  const tasks = useAppStore(s => s.recurringTasks)
  const [remindersOpen, setRemindersOpen] = useState(false)
  const needReminder = useMemo(() => invoicesNeedingReminder(invoices).length, [invoices])

  // Invoices sent to customers and not fully paid yet, in this business workspace only.
  const unpaid = useMemo(() => invoices.filter(i => i.workspace === 'business' && UNPAID.has(i.status)).length, [invoices])

  // Scheduled business payments (recurring) that fall due within the next 30 days.
  const upcoming = useMemo(() => {
    const now = new Date().getTime()
    return tasks.reduce((sum, t) => {
      if (t.workspace !== 'business' || !t.active || t.frequency === 'manual' || !t.nextRunAt) return sum
      const at = new Date(t.nextRunAt).getTime()
      const amt = Number(t.amount)
      return at >= now - DAY && at <= now + 30 * DAY && Number.isFinite(amt) ? sum + amt : sum
    }, 0)
  }, [tasks])

  const moneyIn = insights.find(i => i.tone === 'income')?.value ?? formatUsd(0)
  const moneyOut = insights.find(i => i.tone === 'spend')?.value ?? formatUsd(0)

  return (
    <>
      <div aria-hidden style={{ height: 1, background: C.bdr, margin: '12px -16px 12px' }} />

      <section aria-label="Business overview" style={{ fontFamily: F }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Business overview</h2>
          <PeriodMenu C={C} period={period} onPeriod={onPeriod} />
        </div>
        <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <Stat C={C} label="Money in" value={moneyIn} hidden={hidden} onClick={onSeeAll} />
          <Stat C={C} label="Money out" value={moneyOut} hidden={hidden} onClick={onSeeAll} />
          <Stat C={C} label="Unpaid invoices" value={String(unpaid)} hidden={hidden} onClick={() => go('invoices')} />
          <Stat C={C} label="Upcoming payments" value={formatUsd(upcoming)} hidden={hidden} onClick={() => go('recurring')} />
        </div>
      </section>

      {needReminder > 0 && (
        <button onClick={() => setRemindersOpen(true)} className="nan-home-hit" style={{ marginTop: 12, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 18, border: `1px solid ${C.bdr2}`, background: C.blueDim, color: C.text, fontFamily: F, fontSize: 13.5, textAlign: 'left', cursor: 'pointer' }}>
          <BellRing size={18} color={C.blue} aria-hidden />
          <span style={{ flex: 1 }}>{needReminder} {needReminder === 1 ? 'invoice needs' : 'invoices need'} a reminder</span>
          <span style={{ color: C.blue, fontWeight: 500 }}>Send</span>
        </button>
      )}
      {remindersOpen && <RemindersSheet C={C} invoices={invoices} onClose={() => setRemindersOpen(false)} />}

      <section aria-label="Manage business" style={{ marginTop: 16, fontFamily: F }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Manage business</h2>
        <div role="group" aria-label="Business shortcuts" style={{ marginTop: 10, display: 'flex', gap: 4 }}>
          <Tile C={C} Icon={FileText} label="Invoices" onClick={() => go('invoices')} />
          <Tile C={C} Icon={Users} label="Payroll" onClick={() => go('payroll')} />
          <Tile C={C} Icon={CalendarSync} label="Recurring" onClick={() => go('recurring')} />
          <Tile C={C} Icon={UserRound} label="Customers" onClick={() => go('business-customers')} />
          <Tile C={C} Icon={ChartColumn} label="Reports" onClick={() => go('business-report')} />
        </div>
      </section>

      <div aria-hidden style={{ height: 1, background: C.bdr, margin: '14px -16px 12px' }} />

      <section aria-label="Recent transactions" style={{ fontFamily: F }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Recent transactions</h2>
          <button onClick={onSeeAll} className="nan-home-hit" style={{ background: 'none', border: 'none', padding: '6px 0 6px 12px', fontFamily: F, fontSize: 14, fontWeight: 500, color: C.blue }}>View all</button>
        </div>
        {recent.length === 0 ? (
          <div style={{ marginTop: 12, padding: '18px 14px', borderRadius: 20, border: `1px dashed ${C.bdr2}`, fontSize: 13.5, color: C.t2, textAlign: 'center' }}>No transactions yet. Money in and out of the business shows up here.</div>
        ) : (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recent.slice(0, RECENT_ROWS).map(i => <TransactionRow key={i.id} C={C} compact fmt={formatTx} item={i} onClick={() => onSelectTx(i)} />)}
          </div>
        )}
      </section>
    </>
  )
}
