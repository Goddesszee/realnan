import type { ElementType } from 'react'
import { ArrowDownLeft, ArrowUpRight, Send, TrendingUp, User } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM, ellipsis } from './shared'

export type Period = 'week' | 'month'
export type InsightTone = 'income' | 'spend' | 'net' | 'from' | 'to'

export interface Insight {
  id: string
  tone: InsightTone
  label: string
  value: string
  /** Second line, e.g. who the money came from or how many payments. */
  sub?: string
}

interface Props {
  C: NanTheme
  period: Period
  onPeriod: (p: Period) => void
  /** "Dec 12 – Dec 18" for the week, "December" for the month. */
  rangeLabel: string
  hidden: boolean
  insights: Insight[]
}

// One soft tint per card. No purple, no gradients, no decoration: quiet by default.
const TONES: Record<InsightTone, { Icon: ElementType; light: { bg: string; icon: string }; dark: { bg: string; icon: string } }> = {
  income: { Icon: ArrowDownLeft, light: { bg: '#E8F6EF', icon: '#059669' }, dark: { bg: 'rgba(16,185,129,0.13)', icon: '#34D399' } },
  spend:  { Icon: ArrowUpRight,  light: { bg: '#FBEFE5', icon: '#C2410C' }, dark: { bg: 'rgba(234,88,12,0.14)',  icon: '#FB923C' } },
  net:    { Icon: TrendingUp,    light: { bg: '#E7F0FF', icon: '#1677FF' }, dark: { bg: 'rgba(22,119,255,0.15)', icon: '#5AA2FF' } },
  from:   { Icon: User,          light: { bg: '#E3F2F6', icon: '#0C8CAB' }, dark: { bg: 'rgba(12,140,171,0.17)', icon: '#38BDF8' } },
  to:     { Icon: Send,          light: { bg: '#ECEFF4', icon: '#334155' }, dark: { bg: 'rgba(148,163,184,0.12)', icon: '#CBD5E1' } },
}

function InsightCard({ C, insight, hidden }: { C: NanTheme; insight: Insight; hidden: boolean }) {
  const t = TONES[insight.tone]
  const k = C.isDark ? t.dark : t.light
  return (
    <article
      aria-label={`${insight.label}: ${hidden ? 'hidden' : insight.value}${insight.sub ? `, ${insight.sub}` : ''}`}
      style={{
        flexShrink: 0, width: 152, minHeight: 148, boxSizing: 'border-box', padding: 14, borderRadius: 18,
        background: k.bg, color: C.text, fontFamily: F,
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', scrollSnapAlign: 'start',
      }}
    >
      <span style={{ width: 34, height: 34, borderRadius: 17, background: C.isDark ? 'rgba(255,255,255,0.08)' : '#fff', color: k.icon, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <t.Icon size={17} strokeWidth={2.2} />
      </span>

      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.3, color: C.t2 }}>{insight.label}</div>
        <div style={{ marginTop: 4, fontSize: 20, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.15, overflowWrap: 'anywhere', ...NUM }}>
          {hidden ? '••••' : insight.value}
        </div>
        {insight.sub && <div style={{ marginTop: 3, fontSize: 12, color: C.t2, ...ellipsis }}>{insight.sub}</div>}
      </div>
    </article>
  )
}

/** Swipeable insight cards for the last 7 days or the current month. Every figure comes from confirmed activity. */
export function InsightCards({ C, period, onPeriod, rangeLabel, hidden, insights }: Props) {
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  return (
    <section aria-label="Insights" style={{ marginBottom: 12, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>{period === 'week' ? 'Weekly insights' : 'Monthly insights'}</h2>
          <div style={{ fontSize: 12, color: C.t2, marginTop: 2, ...ellipsis }}>{period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel}</div>
        </div>
        <div role="tablist" aria-label="Period" style={{ display: 'inline-flex', padding: 3, gap: 2, borderRadius: 10, background: C.surf2, flexShrink: 0 }}>
          {tabs.map(({ key, label }) => {
            const active = period === key
            return (
              <button
                key={key}
                role="tab"
                aria-selected={active}
                onClick={() => onPeriod(key)}
                className="nan-home-hit"
                style={{
                  height: 30, minHeight: 30, padding: '0 12px', borderRadius: 8, border: 'none', fontFamily: F, fontSize: 13,
                  fontWeight: active ? 600 : 500, color: active ? C.text : C.t2,
                  background: active ? (C.isDark ? C.surf3 : C.surf) : 'transparent',
                  boxShadow: active && !C.isDark ? '0 1px 2px rgba(16,24,40,0.10)' : 'none',
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      <div
        style={{
          display: 'flex', flexWrap: 'nowrap', gap: 10, overflowX: 'auto', scrollSnapType: 'x proximity',
          scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch', paddingBottom: 4,
        }}
      >
        {insights.map(i => <InsightCard key={i.id} C={C} insight={i} hidden={hidden} />)}
      </div>
    </section>
  )
}
