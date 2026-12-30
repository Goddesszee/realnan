import { useId } from 'react'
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
  /** The money that came in, one point per day (week) or per week (month). */
  incomeBars?: Bar[]
  /** The money that went out, one point per day (week) or per week (month). */
  spendBars?: Bar[]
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

const W = 300
const H = 84
const PAD = 6

/** A smooth line through the points (Catmull-Rom turned into curves), kept inside the box. */
function curve(pts: Array<[number, number]>): string {
  if (pts.length === 0) return ''
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
    const c1y = Math.min(H - 1, Math.max(1, p1[1] + (p2[1] - p0[1]) / 6))
    const c2y = Math.min(H - 1, Math.max(1, p2[1] - (p3[1] - p1[1]) / 6))
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${c1y} ${p2[0] - (p3[0] - p1[0]) / 6},${c2y} ${p2[0]},${p2[1]}`
  }
  return d
}

/** One flow (money in, or money out): the total, how it changed, and a soft area chart with a point for each day (or week). */
function FlowCard({ C, insight, hidden, pct, bars, caption }: { C: NanTheme; insight: Insight; hidden: boolean; pct?: number | null; bars: Bar[]; caption: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const income = insight.tone === 'income'
  const tone = income ? GOOD(C.isDark) : BAD(C.isDark)
  const Icon = income ? ArrowDownLeft : ArrowUpRight
  const max = Math.max(...bars.map(b => b.value), 0)
  const n = bars.length
  const pts: Array<[number, number]> = bars.map((b, i) => [n > 1 ? (i / (n - 1)) * W : W / 2, max > 0 ? H - PAD - (b.value / max) * (H - PAD * 2) : H - PAD])
  const line = curve(pts)
  const area = pts.length > 1 ? `${line} L${W},${H} L0,${H} Z` : ''
  const activeAt = bars.findIndex(b => b.active)
  const active = activeAt >= 0 ? pts[activeAt] : null
  // Green is good news for money in; for money out, going up is shown red.
  const up = (pct ?? 0) >= 0
  const good = up === income
  const pill = pct == null || hidden ? null : { text: `${up ? '+' : ''}${pct}%`, color: pct === 0 ? C.t3 : good ? GOOD(C.isDark) : BAD(C.isDark) }
  const soft = C.isDark ? C.surf2 : '#F5F6F8'
  return (
    <article aria-label={`${insight.label}: ${hidden ? 'hidden' : insight.value}`} style={{ padding: '14px 14px 10px', borderRadius: 22, background: soft, fontFamily: F, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, background: C.isDark ? C.bg : '#FFFFFF', color: tone, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={2.2} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 500, color: C.text, lineHeight: '17px' }}>{insight.label}</div>
          <div style={{ fontSize: 11.5, color: C.t3, lineHeight: '15px', ...ellipsis }}>{caption}</div>
        </div>
        {pill && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, height: 24, padding: '0 9px', borderRadius: 12, fontSize: 12, fontWeight: 600, color: pill.color, background: C.isDark ? C.bg : '#FFFFFF', ...NUM }}>
            {up ? <ArrowUp size={12} strokeWidth={2.4} aria-hidden /> : <ArrowDown size={12} strokeWidth={2.4} aria-hidden />}{pill.text}
          </span>
        )}
      </div>
      <div style={{ marginTop: 10, fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, ...NUM, ...ellipsis }}>{hidden ? '••••' : insight.value}</div>
      <div role="img" aria-label={`${insight.label}, ${caption}`} style={{ position: 'relative', marginTop: 6, height: H }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} style={{ display: 'block', overflow: 'visible' }}>
          <defs>
            <linearGradient id={`fo${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tone} stopOpacity={C.isDark ? 0.32 : 0.3} />
              <stop offset="100%" stopColor={tone} stopOpacity="0" />
            </linearGradient>
          </defs>
          {area && <path d={area} fill={`url(#fo${uid})`} />}
          {line && <path d={line} fill="none" stroke={tone} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        {active && max > 0 && (
          <span aria-hidden style={{ position: 'absolute', left: `${(active[0] / W) * 100}%`, top: active[1], width: 10, height: 10, margin: '-5px 0 0 -5px', borderRadius: 5, background: tone, border: `2px solid ${soft}`, boxSizing: 'border-box' }} />
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4, marginTop: 4 }}>
        {bars.map(b => <span key={b.label} style={{ flex: 1, minWidth: 0, textAlign: n > 1 ? 'center' : 'left', fontSize: 11, fontWeight: b.active ? 600 : 400, color: b.active ? C.text : C.t3 }}>{b.label}</span>)}
      </div>
    </article>
  )
}

/** Financial overview: money in and money out, each with its own total, change against the period before, and chart. Every figure comes from confirmed activity. */
export function InsightCards({ C, period, onPeriod, rangeLabel, hidden, insights, incomeChange, spendChange, incomeBars = [], spendBars = [], onDetails }: Props) {
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  const soft = C.isDark ? C.surf2 : '#F5F6F8'
  const caption = period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel
  const income = insights.find(i => i.tone === 'income')
  const spend = insights.find(i => i.tone === 'spend')
  return (
    <section aria-label="Financial overview" style={{ marginBottom: 6, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>Financial overview</h2>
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

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {income && <FlowCard C={C} insight={income} hidden={hidden} pct={incomeChange} bars={incomeBars} caption={caption} />}
        {spend && <FlowCard C={C} insight={spend} hidden={hidden} pct={spendChange} bars={spendBars} caption={caption} />}
      </div>

      {onDetails && (
        <button onClick={onDetails} className="nan-home-hit"
          style={{ width: '100%', height: 44, marginTop: 10, padding: '0 16px', borderRadius: 22, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.text, fontFamily: F, fontSize: 13.5, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          View details <ArrowRight size={18} strokeWidth={1.8} />
        </button>
      )}
    </section>
  )
}
