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

// NAN blue, emerald, burnt orange, teal and navy. Every start colour keeps white text readable. No purple.
const TONES: Record<InsightTone, { bg: string; Icon: ElementType; accent: string }> = {
  income: { bg: 'linear-gradient(155deg, #036B4C 0%, #059669 100%)', Icon: ArrowDownLeft, accent: '#059669' },
  spend:  { bg: 'linear-gradient(155deg, #A83F08 0%, #D65A10 100%)', Icon: ArrowUpRight,  accent: '#C2410C' },
  net:    { bg: 'linear-gradient(155deg, #0B52C4 0%, #1677FF 100%)', Icon: TrendingUp,    accent: '#1677FF' },
  from:   { bg: 'linear-gradient(155deg, #0A6279 0%, #0C8CAB 100%)', Icon: User,          accent: '#0C8CAB' },
  to:     { bg: 'linear-gradient(155deg, #090F1C 0%, #22314A 100%)', Icon: Send,          accent: '#22314A' },
}

function InsightCard({ insight, hidden }: { insight: Insight; hidden: boolean }) {
  const t = TONES[insight.tone]
  return (
    <article
      aria-label={`${insight.label}: ${hidden ? 'hidden' : insight.value}${insight.sub ? `, ${insight.sub}` : ''}`}
      style={{
        position: 'relative', overflow: 'hidden', flexShrink: 0, width: 168, minHeight: 176, boxSizing: 'border-box',
        padding: 14, borderRadius: 20, background: t.bg, color: '#fff', fontFamily: F,
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', scrollSnapAlign: 'start',
        boxShadow: '0 6px 16px rgba(9,15,28,0.14)',
      }}
    >
      {/* soft decorative rings */}
      <span aria-hidden style={{ position: 'absolute', top: -34, right: -34, width: 112, height: 112, borderRadius: '50%', background: 'rgba(255,255,255,0.10)' }} />
      <span aria-hidden style={{ position: 'absolute', top: 30, right: -58, width: 96, height: 96, borderRadius: '50%', background: 'rgba(255,255,255,0.07)' }} />

      <span style={{ position: 'relative', width: 38, height: 38, borderRadius: 19, background: '#fff', color: t.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 6px rgba(0,0,0,0.14)' }}>
        <t.Icon size={19} strokeWidth={2.2} />
      </span>

      <div style={{ position: 'relative', minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.3, color: 'rgba(255,255,255,0.88)' }}>{insight.label}</div>
        <div style={{ marginTop: 4, fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.15, overflowWrap: 'anywhere', ...NUM }}>
          {hidden ? '••••' : insight.value}
        </div>
        {insight.sub && (
          <div style={{ marginTop: 4, fontSize: 12, fontWeight: 500, color: 'rgba(255,255,255,0.82)', ...ellipsis }}>{insight.sub}</div>
        )}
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
        {insights.map(i => <InsightCard key={i.id} insight={i} hidden={hidden} />)}
      </div>
    </section>
  )
}
