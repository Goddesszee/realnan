import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM, cardBox } from './shared'

export type Period = 'week' | 'month'

interface Props {
  C: NanTheme
  period: Period
  onPeriod: (p: Period) => void
  /** "Dec 12 – Dec 18" for the week, "December" for the month. */
  rangeLabel: string
  income: string
  expenditure: string
  /** Income minus expenditure, already formatted with its sign, e.g. "+$12.00". */
  net: string
  netPositive: boolean
  hidden: boolean
}

function Stat({ C, label, value, color, tint, Icon, valueColor, hidden }: {
  C: NanTheme; label: string; value: string; color: string; tint: string; Icon: typeof ArrowDownLeft; valueColor: string; hidden: boolean
}) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 28, height: 28, borderRadius: 14, flexShrink: 0, background: tint, color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={15} strokeWidth={2.2} />
        </span>
        <span style={{ fontSize: 13, fontWeight: 500, color: C.t2 }}>{label}</span>
      </div>
      <div style={{ marginTop: 8, fontSize: 20, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, color: valueColor, overflowWrap: 'anywhere', ...NUM }}>
        {hidden ? '••••' : value}
      </div>
    </div>
  )
}

/** Income and expenditure for the last 7 days or the current month, from confirmed activity. */
export function PeriodSummary({ C, period, onPeriod, rangeLabel, income, expenditure, net, netPositive, hidden }: Props) {
  const tabs: { key: Period; label: string }[] = [{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]
  return (
    <section aria-label="Income and expenditure" style={cardBox(C)}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>Income &amp; expenditure</h2>
        <div role="tablist" aria-label="Period" style={{ display: 'inline-flex', padding: 3, gap: 2, borderRadius: 10, background: C.surf2, fontFamily: F }}>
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
      <div style={{ fontSize: 13, color: C.t2, marginBottom: 14 }}>{period === 'week' ? `Last 7 days · ${rangeLabel}` : rangeLabel}</div>

      <div style={{ display: 'flex', gap: 16 }}>
        <Stat C={C} label="Income" value={income} color={C.green} tint="rgba(16,185,129,0.12)" Icon={ArrowDownLeft} valueColor={C.green} hidden={hidden} />
        <div aria-hidden style={{ width: 1, background: C.bdr, alignSelf: 'stretch' }} />
        <Stat C={C} label="Expenditure" value={expenditure} color={C.t2} tint={C.surf2} Icon={ArrowUpRight} valueColor={C.text} hidden={hidden} />
      </div>

      <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.bdr}`, display: 'flex', justifyContent: 'space-between', fontSize: 13, fontFamily: F }}>
        <span style={{ color: C.t2 }}>Net</span>
        <span style={{ fontWeight: 600, color: netPositive ? C.green : C.text, ...NUM }}>{hidden ? '••••' : net}</span>
      </div>
    </section>
  )
}
