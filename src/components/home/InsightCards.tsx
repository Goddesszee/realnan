import { ArrowDown, ArrowDownLeft, ArrowRight, ArrowUp, ArrowUpRight } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM, ellipsis } from './shared'

export type Period = 'week' | 'month'
export type InsightTone = 'income' | 'spend'

export interface Insight {
  id: string
  tone: InsightTone
  label: string
  value: string
  /** Second line, e.g. who the money came from or how many payments. */
  sub?: string
}

export interface Bar { label: string; value: number; active?: boolean }

interface Props {
  C: NanTheme
  period: Period
  onPeriod: (p: Period) => void
  /** "Dec 12 – Dec 18" for the week, "December" for the month. */
  rangeLabel: string
  hidden: boolean
  /** Received first, then spent. */
  insights: Insight[]
  /** How much each changed against the period before, in percent. Null when there is nothing to compare with. */
  incomeChange?: number | null
  spendChange?: number | null
  /** One bar per day (week) or per week (month): the money that moved. */
  bars?: Bar[]
  /** Opens the full activity list. */
  onDetails?: () => void
}

const GOOD = (dark: boolean) => (dark ? '#3DD68C' : '#159B59')
const BAD = (dark: boolean) => (dark ? '#FF7A85' : '#EF4444')

/** "+12%" or "-8%" with an arrow. Green when it is good news for the person, red when not. */
function Change({ C, pct, upIsGood }: { C: NanTheme; pct: number | null | undefined; upIsGood: boolean }) {
  if (pct == null) return <div style={{ height: 16, marginTop: 4 }} />
  const up = pct >= 0
  const good = up === upIsGood
  const color = pct === 0 ? C.t3 : good ? GOOD(C.isDark) : BAD(C.isDark)
  const Arrow = up ? ArrowUp : ArrowDown
  return (
    <div style={{ marginTop: 4, height: 16, display: 'flex', alignItems: 'center', gap: 3, fontSize: 12, fontWeight: 500, color, ...NUM }}>
      <Arrow size={13} strokeWidth={2.2} aria-hidden />{up ? '+' : ''}{pct}%
    </div>
  )
}

export function InsightCard({ C, insight, hidden, pct, compact }: { C: NanTheme; insight: Insight; hidden: boolean; pct?: number | null; /** Shorter card without the change line. */ compact?: boolean }) {
  const income = insight.tone === 'income'
  const Icon = income ? ArrowDownLeft : ArrowUpRight
  const tint = income ? (C.isDark ? 'rgba(18,89,245,0.16)' : '#E8EFFD') : (C.isDark ? C.surf2 : '#F5F6F8')
  const circle = income ? (C.isDark ? 'rgba(18,89,245,0.35)' : '#CFDDFB') : (C.isDark ? 'rgba(239,68,68,0.2)' : '#FADADD')
  const arrow = income ? C.blue : BAD(C.isDark)
  return (
    <article
      aria-label={`${insight.label}: ${hidden ? 'hidden' : insight.value}`}
      style={{ minWidth: 0, boxSizing: 'border-box', padding: compact ? '10px 12px' : '12px 14px', borderRadius: 22, background: tint, fontFamily: F }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, background: circle, color: arrow, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={18} strokeWidth={2.2} />
        </span>
        <div style={{ fontSize: 12, fontWeight: 400, color: C.t2, lineHeight: '16px' }}>{insight.label}</div>
      </div>
      <div style={{ marginTop: compact ? 6 : 8, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: C.text, ...NUM, ...ellipsis }}>{hidden ? '••••' : insight.value}</div>
      {!compact && <Change C={C} pct={hidden ? null : pct} upIsGood={income} />}
    </article>
  )
}

/** Financial overview: what came in and went out, how that changed, and a bar for each day (or week). Every figure comes from confirmed activity. */
export function InsightCards({ C, period, onPeriod, rangeLabel, hidden, insights, incomeChange, spendChange, bars = [], onDetails }: Props) {
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  const max = Math.max(...bars.map(b => b.value), 0)
  const MAXH = 84
  const soft = C.isDark ? C.surf2 : '#F5F6F8'
  return (
    <section aria-label="Financial overview" style={{ marginBottom: 6, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <h2 title={period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel} style={{ margin: 0, fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>
          Financial overview
        </h2>
        <div role="tablist" aria-label="Period" style={{ display: 'inline-flex', padding: 3, gap: 2, borderRadius: 18, background: soft, flexShrink: 0 }}>
          {tabs.map(({ key, label }) => {
            const active = period === key
            return (
              <button key={key} role="tab" aria-selected={active} onClick={() => onPeriod(key)} className="nan-home-hit"
                style={{ height: 30, minHeight: 30, padding: '0 14px', borderRadius: 15, border: 'none', fontFamily: F, fontSize: 12.5, fontWeight: 500, color: active ? '#fff' : C.t2, background: active ? C.blue : 'transparent' }}>
                {label}
              </button>
            )
          })}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {insights.map(i => <InsightCard key={i.id} C={C} insight={i} hidden={hidden} pct={i.tone === 'income' ? incomeChange : spendChange} />)}
      </div>

      <div style={{ marginTop: 10, padding: '18px 16px 14px', borderRadius: 22, background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.bdr}` }}>
        <div role="img" aria-label={`${period === 'week' ? 'Money moved each day' : 'Money moved each week'}`} style={{ height: MAXH + 8, display: 'flex', alignItems: 'flex-end', gap: 8, borderBottom: `1px solid ${C.bdr}` }}>
          {bars.map(b => {
            const h = max > 0 && b.value > 0 ? Math.max(8, Math.round((b.value / max) * MAXH)) : 4
            return (
              <div key={b.label} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                <div style={{ width: '70%', maxWidth: 34, height: h, borderRadius: '8px 8px 0 0', background: b.active ? `linear-gradient(180deg, #1259F5 0%, ${C.blue} 100%)` : C.isDark ? 'rgba(18,89,245,0.35)' : 'linear-gradient(180deg, #A9C3FB 0%, #D5E2FD 100%)', opacity: b.value > 0 ? 1 : 0.5 }} />
              </div>
            )
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {bars.map(b => (
            <div key={b.label} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 11.5, fontWeight: b.active ? 600 : 400, color: b.active ? C.blue : C.t3 }}>{b.label}</div>
          ))}
        </div>
        {onDetails && (
          <button onClick={onDetails} className="nan-home-hit"
            style={{ width: '100%', height: 44, marginTop: 14, padding: '0 16px', borderRadius: 22, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.text, fontFamily: F, fontSize: 13.5, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            View details <ArrowRight size={18} strokeWidth={1.8} />
          </button>
        )}
      </div>
    </section>
  )
}
