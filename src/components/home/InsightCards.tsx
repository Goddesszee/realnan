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
  /** Totals for the bar under the cards, in dollars, with the net change already formatted. */
  received?: number
  spent?: number
  netText?: string
  /** Shown instead of the cards when this period has no activity. */
  emptyText?: string
}

// Money in is green, money out is red, the net change is brand blue: a soft tint with strong text.
// Each tone has a light and a dark version so the cards sit naturally on either background.
interface Tone { Icon: ElementType; light: { icon: string; bg: string; fg: string; soft: string }; dark: { icon: string; bg: string; fg: string; soft: string } }
const GREEN = { light: { icon: '#159B59', bg: '#E5F7ED', fg: '#159B59', soft: 'rgba(21,155,89,0.82)' }, dark: { icon: '#3DD68C', bg: 'rgba(34,197,94,0.14)', fg: '#3DD68C', soft: 'rgba(61,214,140,0.85)' } }
const RED = { light: { icon: '#DC4652', bg: '#FCEAEC', fg: '#DC4652', soft: 'rgba(220,70,82,0.82)' }, dark: { icon: '#FF7A85', bg: 'rgba(239,68,68,0.14)', fg: '#FF7A85', soft: 'rgba(255,122,133,0.85)' } }
const GREEN_DEEP = { light: { icon: '#0F7A44', bg: '#CDEFDC', fg: '#0F7A44', soft: 'rgba(15,122,68,0.85)' }, dark: { icon: '#2FBF7A', bg: 'rgba(34,197,94,0.22)', fg: '#2FBF7A', soft: 'rgba(47,191,122,0.85)' } }
const RED_DEEP = { light: { icon: '#B3303C', bg: '#F7D3D7', fg: '#B3303C', soft: 'rgba(179,48,60,0.85)' }, dark: { icon: '#F0525F', bg: 'rgba(239,68,68,0.22)', fg: '#F0525F', soft: 'rgba(240,82,95,0.85)' } }
const BLUE = { light: { icon: '#0B4FE0', bg: '#E8F1FF', fg: '#0B4FE0', soft: 'rgba(11,79,224,0.82)' }, dark: { icon: '#3E78F0', bg: 'rgba(11,79,224,0.16)', fg: '#3E78F0', soft: 'rgba(90,162,255,0.85)' } }
const TONES: Record<InsightTone, Tone> = {
  income: { Icon: ArrowDownLeft, ...GREEN },
  from:   { Icon: User,          ...GREEN_DEEP },
  spend:  { Icon: ArrowUpRight,  ...RED },
  to:     { Icon: Send,          ...RED_DEEP },
  net:    { Icon: TrendingUp,    ...BLUE },
}

function InsightCard({ C, insight, hidden }: { C: NanTheme; insight: Insight; hidden: boolean }) {
  const tone = TONES[insight.tone]
  const t = { Icon: tone.Icon, ...(C.isDark ? tone.dark : tone.light) }
  return (
    <article
      aria-label={`${insight.label}: ${hidden ? 'hidden' : insight.value}${insight.sub ? `, ${insight.sub}` : ''}`}
      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: 'clamp(26px, 5.2dvh, 40px) 14px', minHeight: 118, borderRadius: 20, background: t.bg, color: t.fg, fontFamily: F, display: 'flex', alignItems: 'center', gap: 10 }}
    >
      <span style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: C.isDark ? C.surf : '#fff', color: t.icon, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(0,0,0,0.10)' }}>
        <t.Icon size={19} strokeWidth={2.2} />
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, lineHeight: 1.2, color: t.soft, ...ellipsis }}>{insight.label}</div>
        <div style={{ marginTop: 2, fontSize: 21, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2, ...NUM, ...ellipsis }}>{hidden ? '••••' : insight.value}</div>
      </div>
    </article>
  )
}

/** Swipeable insight cards for the last 7 days or the current month. Every figure comes from confirmed activity. */
export function InsightCards({ C, period, onPeriod, rangeLabel, hidden, insights, emptyText, received = 0, spent = 0, netText }: Props) {
  const total = received + spent
  const netUp = received >= spent
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  return (
    <section aria-label="Insights" style={{ marginBottom: 6, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 'clamp(8px, 1.4dvh, 12px)' }}>
        <h2 title={period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel} style={{ margin: 0, fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em', color: C.text }}>
          Financial overview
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
                  height: 28, minHeight: 28, padding: '0 12px', borderRadius: 8, border: 'none', fontFamily: F, fontSize: 13,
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
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, insights.length)}, minmax(0, 1fr))`, gap: 10 }}
      >
        {insights.map(i => <InsightCard key={i.id} C={C} insight={i} hidden={hidden} />)}
      </div>
      )}
      {total > 0 && !hidden && (
        <div style={{ marginTop: 'clamp(8px, 1.4dvh, 12px)' }}>
          <div aria-hidden style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: C.surf2 }}>
            <span style={{ width: `${(received / total) * 100}%`, background: C.isDark ? '#3DD68C' : '#159B59', transition: 'width .4s ease' }} />
            <span style={{ flex: 1, background: C.isDark ? '#FF7A85' : '#DC4652' }} />
          </div>
          <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', fontSize: 13, color: C.t2, ...NUM }}>
            <span>{period === 'week' ? 'This week' : 'This month'}</span>
            <span style={{ fontWeight: 600, color: netUp ? (C.isDark ? '#3DD68C' : '#159B59') : (C.isDark ? '#FF7A85' : '#DC4652') }}>{netUp ? 'Saved' : 'Overspent'} {netText}</span>
          </div>
        </div>
      )}
    </section>
  )
}
