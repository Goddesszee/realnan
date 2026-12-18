import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM, R } from './shared'

interface Props {
  C: NanTheme
  /** Month name, e.g. "December". */
  month: string
  income: string
  spending: string
  /** Income minus spending, already formatted with its sign, e.g. "+$12.00". */
  net: string
  netPositive: boolean
  hidden: boolean
}

function Stat({ C, label, value, color, Icon, tint, hidden }: {
  C: NanTheme; label: string; value: string; color: string; Icon: typeof ArrowDownLeft; tint: string; hidden: boolean
}) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 28, height: 28, borderRadius: 14, flexShrink: 0, background: tint, color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={15} strokeWidth={2.2} />
        </span>
        <span style={{ fontSize: 13, fontWeight: 500, color: C.t2 }}>{label}</span>
      </div>
      <div style={{ marginTop: 8, fontSize: 20, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, color: label === 'Income' ? C.green : C.text, overflowWrap: 'anywhere', ...NUM }}>
        {hidden ? '••••' : value}
      </div>
    </div>
  )
}

/** Income and spending for the current month, computed from the wallet's confirmed activity. */
export function MonthSummary({ C, month, income, spending, net, netPositive, hidden }: Props) {
  return (
    <section
      aria-label={`${month} income and spending`}
      style={{
        background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, padding: 16, marginBottom: 12, fontFamily: F,
        boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>This month</h2>
        <span style={{ fontSize: 13, color: C.t2 }}>{month}</span>
      </div>

      <div style={{ display: 'flex', gap: 16 }}>
        <Stat C={C} label="Income" value={income} color={C.green} tint="rgba(16,185,129,0.12)" Icon={ArrowDownLeft} hidden={hidden} />
        <div aria-hidden style={{ width: 1, background: C.bdr, alignSelf: 'stretch' }} />
        <Stat C={C} label="Spending" value={spending} color={C.t2} tint={C.surf2} Icon={ArrowUpRight} hidden={hidden} />
      </div>

      <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.bdr}`, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
        <span style={{ color: C.t2 }}>Net this month</span>
        <span style={{ fontWeight: 600, color: netPositive ? C.green : C.text, ...NUM }}>{hidden ? '••••' : net}</span>
      </div>
    </section>
  )
}
