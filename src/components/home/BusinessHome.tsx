import { useMemo, type ElementType } from 'react'
import { CalendarSync, ChartColumn, ChevronDown, FileText, Users } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { F, NUM } from './shared'
import { TransactionRow } from './TransactionRow'
import type { Insight, Period } from './InsightCards'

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

/** One outlined figure card: a small label over a large value. */
function Stat({ C, label, value, hidden, onClick }: { C: NanTheme; label: string; value: string; hidden: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="nan-home-hit"
      aria-label={`${label}: ${hidden ? 'hidden' : value}`}
      style={{ minWidth: 0, textAlign: 'left', padding: '14px 14px 16px', borderRadius: 20, border: `1px solid ${C.bdr2}`, background: 'transparent', fontFamily: F, cursor: onClick ? 'pointer' : 'default' }}
    >
      <span style={{ display: 'block', fontSize: 13.5, color: C.t2, lineHeight: '18px' }}>{label}</span>
      <span style={{ display: 'block', marginTop: 8, fontSize: 'clamp(20px, 5.6vw, 24px)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15, color: C.text, overflowWrap: 'anywhere', ...NUM }}>{hidden ? '••••' : value}</span>
    </button>
  )
}

/** A soft square shortcut with a line icon and its name underneath. */
function Tile({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F }}>
      <span style={{ width: 56, height: 56, borderRadius: 18, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={23} strokeWidth={1.5} />
      </span>
      <span style={{ fontSize: 12.5, fontWeight: 500, lineHeight: 1.25, color: C.text, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

/** The business Home below the blue header: overview figures, management shortcuts and recent transactions. */
export function BusinessHome({ C, hidden, insights, period, onPeriod, formatUsd, recent, formatTx, go, onSeeAll, onSelectTx }: Props) {
  const invoices = useAppStore(s => s.invoices)
  const tasks = useAppStore(s => s.recurringTasks)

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
      <div aria-hidden style={{ height: 1, background: C.bdr, margin: '18px -16px 16px' }} />

      <section aria-label="Business overview" style={{ fontFamily: F }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Business overview</h2>
          <label style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 4, height: 32, color: C.t2, fontSize: 14, cursor: 'pointer' }}>
            {period === 'week' ? 'This week' : 'This month'}
            <ChevronDown size={16} aria-hidden />
            <select
              aria-label="Overview period"
              value={period}
              onChange={e => onPeriod(e.target.value as Period)}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: 16 }}
            >
              <option value="week">This week</option>
              <option value="month">This month</option>
            </select>
          </label>
        </div>
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Stat C={C} label="Money in" value={moneyIn} hidden={hidden} onClick={onSeeAll} />
          <Stat C={C} label="Money out" value={moneyOut} hidden={hidden} onClick={onSeeAll} />
          <Stat C={C} label="Unpaid invoices" value={String(unpaid)} hidden={hidden} onClick={() => go('invoices')} />
          <Stat C={C} label="Upcoming payments" value={formatUsd(upcoming)} hidden={hidden} onClick={() => go('recurring')} />
        </div>
      </section>

      <section aria-label="Manage business" style={{ marginTop: 22, fontFamily: F }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Manage business</h2>
        <div role="group" aria-label="Business shortcuts" style={{ marginTop: 14, display: 'flex', gap: 8 }}>
          <Tile C={C} Icon={FileText} label="Invoices" onClick={() => go('invoices')} />
          <Tile C={C} Icon={Users} label="Payroll" onClick={() => go('payroll')} />
          <Tile C={C} Icon={CalendarSync} label="Recurring" onClick={() => go('recurring')} />
          <Tile C={C} Icon={ChartColumn} label="Reports" onClick={() => go('exports')} />
        </div>
      </section>

      <div aria-hidden style={{ height: 1, background: C.bdr, margin: '18px -16px 16px' }} />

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
