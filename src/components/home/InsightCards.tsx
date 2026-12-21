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
  /** Shown instead of the cards when this period has no activity. */
  emptyText?: string
}

// Mixed tones like the reference: a light card, a charcoal card, a teal card, and a brand-blue card.
// Soft diagonal shading stands in for the photo depth. No purple.
const TONES: Record<InsightTone, { Icon: ElementType; icon: string; bg: string; fg: string; soft: string }> = {
  income: { Icon: ArrowDownLeft, icon: '#047857', bg: 'linear-gradient(155deg, #EDE7DB 0%, #D9CFBD 100%)', fg: '#1D1A14', soft: 'rgba(29,26,20,0.68)' },
  spend:  { Icon: ArrowUpRight,  icon: '#C2410C', bg: 'linear-gradient(155deg, #2B2B31 0%, #131316 100%)', fg: '#FFFFFF', soft: 'rgba(255,255,255,0.72)' },
  to:     { Icon: Send,          icon: '#0E6F77', bg: 'linear-gradient(155deg, #17808A 0%, #0B4F57 100%)', fg: '#FFFFFF', soft: 'rgba(255,255,255,0.78)' },
  from:   { Icon: User,          icon: '#1E4E79', bg: 'linear-gradient(155deg, #D4E1EE 0%, #B7CBDF 100%)', fg: '#0F2236', soft: 'rgba(15,34,54,0.68)' },
  net:    { Icon: TrendingUp,    icon: '#1677FF', bg: 'linear-gradient(155deg, #2A86FF 0%, #0F5FD6 100%)', fg: '#FFFFFF', soft: 'rgba(255,255,255,0.8)' },
}

function InsightCard({ insight, hidden }: { C: NanTheme; insight: Insight; hidden: boolean }) {
  const t = TONES[insight.tone]
  return (
    <article
      aria-label={`${insight.label}: ${hidden ? 'hidden' : insight.value}${insight.sub ? `, ${insight.sub}` : ''}`}
      style={{
        flexShrink: 0, width: 156, minHeight: 156, boxSizing: 'border-box', padding: 14, borderRadius: 18,
        background: t.bg, color: t.fg, fontFamily: F,
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', scrollSnapAlign: 'start',
      }}
    >
      <span style={{ width: 34, height: 34, borderRadius: 17, background: '#fff', color: t.icon, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 2px rgba(0,0,0,0.12)' }}>
        <t.Icon size={17} strokeWidth={2.2} />
      </span>

      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.3, color: t.soft }}>{insight.label}</div>
        <div style={{ marginTop: 4, fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, overflowWrap: 'anywhere', ...NUM }}>
          {hidden ? '••••' : insight.value}
        </div>
        {insight.sub && <div style={{ marginTop: 3, fontSize: 12, color: t.soft, ...ellipsis }}>{hidden ? '••••' : insight.sub}</div>}
      </div>
    </article>
  )
}

/** Swipeable insight cards for the last 7 days or the current month. Every figure comes from confirmed activity. */
export function InsightCards({ C, period, onPeriod, rangeLabel, hidden, insights, emptyText }: Props) {
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  return (
    <section aria-label="Insights" style={{ marginBottom: 10, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <h2 title={period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel} style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: C.text }}>
          {period === 'week' ? 'Weekly insights' : 'Monthly insights'}
        </h2>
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
                  fontWeight: active ? 600 : 500, color: active ? C.blue : C.t2,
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

      {insights.length === 0 ? (
        <div style={{ padding: '14px 16px', borderRadius: 14, background: C.surf2, fontSize: 13, color: C.t2 }}>{emptyText ?? 'No activity in this period yet.'}</div>
      ) : (
      <div
        style={{
          display: 'flex', flexWrap: 'nowrap', gap: 10, overflowX: 'auto', scrollSnapType: 'x proximity',
          scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch', paddingBottom: 4,
        }}
      >
        {insights.map(i => <InsightCard key={i.id} C={C} insight={i} hidden={hidden} />)}
      </div>
      )}
    </section>
  )
}
