import { ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpRight } from 'lucide-react'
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
  /** The amount in dollars, so the overview can size its ring. */
  raw?: number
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
  /** The two amounts added up, already formatted: shown in the middle of the ring. */
  totalText?: string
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

const R = 38
const SW = 9
const CIRC = 2 * Math.PI * R

/** Financial overview: one card with a ring of what came in against what went out, and the two amounts beside it. Every figure comes from confirmed activity. */
export function InsightCards({ C, period, onPeriod, rangeLabel, hidden, insights, incomeChange, spendChange, totalText }: Props) {
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  const soft = C.isDark ? C.surf2 : '#F5F6F8'
  const income = insights.find(i => i.tone === 'income')
  const spend = insights.find(i => i.tone === 'spend')
  const inV = Math.max(0, income?.raw ?? 0), outV = Math.max(0, spend?.raw ?? 0)
  const total = inV + outV
  const gap = inV > 0 && outV > 0 ? 4 : 0
  const inLen = total > 0 ? Math.max(0, (inV / total) * CIRC - gap) : 0
  const outLen = total > 0 ? Math.max(0, (outV / total) * CIRC - gap) : 0
  const inColor = C.blue
  const outColor = C.isDark ? '#FF7A85' : '#EF4444'
  const track = C.isDark ? C.bg : '#E6E9EF'
  const pctOf = (v: number) => (total > 0 ? `${Math.round((v / total) * 100)}%` : '0%')
  const legend = [
    { ins: income, color: inColor, v: inV, change: incomeChange, upIsGood: true },
    { ins: spend, color: outColor, v: outV, change: spendChange, upIsGood: false },
  ]
  return (
    <section aria-label="Financial overview" style={{ marginBottom: 6, fontFamily: F }}>
      <div style={{ padding: '10px 12px 12px', borderRadius: 20, background: soft }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <h2 title={period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel} style={{ margin: 0, fontSize: 14.5, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>Financial overview</h2>
          <div role="tablist" aria-label="Period" style={{ display: 'inline-flex', padding: 2, gap: 2, borderRadius: 15, background: C.isDark ? C.bg : '#FFFFFF', flexShrink: 0 }}>
            {tabs.map(({ key, label }) => {
              const active = period === key
              return (
                <button key={key} role="tab" aria-selected={active} onClick={() => onPeriod(key)} className="nan-home-hit"
                  style={{ height: 24, minHeight: 24, padding: '0 10px', borderRadius: 12, border: 'none', fontFamily: F, fontSize: 11.5, fontWeight: 500, color: active ? '#fff' : C.t2, background: active ? C.blue : 'transparent' }}>
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 8 }}>
          <div style={{ position: 'relative', width: 100, height: 100, flexShrink: 0 }}>
            <svg width="100" height="100" viewBox="0 0 100 100" role="img" aria-label={hidden ? 'Financial overview hidden' : `Received ${income?.value ?? ''}, spent ${spend?.value ?? ''}`}>
              <g transform="rotate(-90 50 50)" fill="none" strokeWidth={SW}>
                <circle cx="50" cy="50" r={R} stroke={track} />
                {inLen > 0 && <circle cx="50" cy="50" r={R} stroke={inColor} strokeDasharray={`${inLen} ${CIRC - inLen}`} />}
                {outLen > 0 && <circle cx="50" cy="50" r={R} stroke={outColor} strokeDasharray={`${outLen} ${CIRC - outLen}`} strokeDashoffset={-(inLen + gap)} />}
              </g>
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 16px', textAlign: 'center' }}>
              <span style={{ fontSize: 10, color: C.t3 }}>Total moved</span>
              <span style={{ marginTop: 1, maxWidth: '100%', fontSize: 12, fontWeight: 600, letterSpacing: '-0.01em', color: C.text, ...NUM, ...ellipsis }}>{hidden ? '••••' : (totalText ?? '')}</span>
            </div>
          </div>

          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {legend.map(({ ins, color, v, change, upIsGood }) => ins && (
              <div key={ins.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
                <span aria-hidden style={{ width: 9, height: 9, borderRadius: 5, background: color, flexShrink: 0, marginTop: 4 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 12, color: C.t2, whiteSpace: 'nowrap' }}>{ins.label}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: C.text, ...NUM }}>{hidden ? '' : pctOf(v)}</span>
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 600, letterSpacing: '-0.01em', color: C.text, lineHeight: '19px', ...NUM, ...ellipsis }}>{hidden ? '••••' : ins.value}</div>
                  {!hidden && change != null && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 11, fontWeight: 500, lineHeight: '14px', color: change === 0 ? C.t3 : (change >= 0) === upIsGood ? GOOD(C.isDark) : BAD(C.isDark), ...NUM }}>
                      {change >= 0 ? <ArrowUp size={11} strokeWidth={2.4} aria-hidden /> : <ArrowDown size={11} strokeWidth={2.4} aria-hidden />}{change >= 0 ? '+' : ''}{change}%
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
