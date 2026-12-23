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
      style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '22px 14px', minHeight: 92, borderRadius: 20, background: C.isDark ? C.surf2 : '#F5F6F8', fontFamily: F, display: 'flex', alignItems: 'center', gap: 10 }}
    >
      <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: '#0B0D12', color: t.icon, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <t.Icon size={17} strokeWidth={2} />
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11.5, fontWeight: 400, lineHeight: '16px', color: C.t3, ...ellipsis }}>{insight.label}</div>
        <div style={{ fontSize: 14, fontWeight: 500, lineHeight: '19px', color: C.text, ...NUM, ...ellipsis }}>{hidden ? '••••' : insight.value}</div>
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <h2 title={period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel} style={{ margin: 0, fontSize: 13, fontWeight: 500, color: C.text }}>
          Financial overview
        </h2>
        <div role="tablist" aria-label="Period" style={{ display: 'inline-flex', padding: 2, gap: 2, borderRadius: 16, background: C.isDark ? C.surf2 : '#F5F6F8', flexShrink: 0 }}>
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
                  height: 26, minHeight: 26, padding: '0 12px', borderRadius: 13, border: 'none', fontFamily: F, fontSize: 12,
                  fontWeight: 500, color: active ? '#fff' : C.t2,
                  background: active ? '#0B0D12' : 'transparent',
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      {insights.length === 0 ? (
        <div style={{ padding: '12px 14px', borderRadius: 20, background: C.isDark ? C.surf2 : '#F5F6F8', fontSize: 12.5, color: C.t2 }}>{emptyText ?? 'No activity in this period yet.'}</div>
      ) : (
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, insights.length)}, minmax(0, 1fr))`, gap: 8 }}
      >
        {insights.map(i => <InsightCard key={i.id} C={C} insight={i} hidden={hidden} />)}
      </div>
      )}
      {total > 0 && !hidden && (
        <div style={{ marginTop: 10 }}>
          <div aria-hidden style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: C.surf2 }}>
            <span style={{ width: `${(received / total) * 100}%`, background: C.isDark ? '#3DD68C' : '#159B59', transition: 'width .4s ease' }} />
            <span style={{ flex: 1, background: C.isDark ? '#FF7A85' : '#DC4652' }} />
          </div>
          <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.t3, ...NUM }}>
            <span>{period === 'week' ? 'This week' : 'This month'}</span>
            <span style={{ fontWeight: 500, color: netUp ? (C.isDark ? '#3DD68C' : '#159B59') : (C.isDark ? '#FF7A85' : '#DC4652') }}>{netUp ? 'Saved' : 'Overspent'} {netText}</span>
          </div>
        </div>
      )}
    </section>
  )
}
