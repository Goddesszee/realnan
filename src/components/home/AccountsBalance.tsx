import { useMemo, useState } from 'react'
import { Layers } from 'lucide-react'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { useIsBusiness } from '../../hooks/useIsBusiness'
import { onlyActivity } from '../../lib/scope'
import type { NanTheme } from '../../hooks/useNanTheme'
import { FlagBadge } from '../ui/FlagBadge'
import { TokenLogo } from '../ui/TokenLogo'
import { F, NUM } from './shared'
import { UnifiedBreakdown, type UnifiedPart } from './GlobalBalances'
import { flowBars } from './HomeHistoryPanel'

type Period = '7D' | '30D' | '6M'
const PERIODS: Period[] = ['7D', '30D', '6M']

export interface BalanceOption {
  id: string
  label: string
  /** Shows a round flag for this currency code. */
  flagCode?: string
  /** Shows the coin logo instead. */
  token?: 'USDC' | 'EURC'
  /** The balance as shown for this one, already formatted. */
  headline: string
  sub?: string
  /** Formats an amount of this currency for the chart. */
  fmt: (n: number) => string
}

/** The activity that belongs to one currency, with each amount in that currency. Unified counts everything in dollars. */
function itemsFor(all: ActivityItem[], opt: BalanceOption): ActivityItem[] {
  if (opt.id === 'unified') return all
  if (opt.token) return all.filter(a => !a.fiat && (a.token ?? 'USDC') === opt.token)
  return all.filter(a => a.fiat?.code === opt.id).map(a => ({ ...a, amount: a.fiat?.amount ?? a.amount }))
}

/**
 * The balance at the top of Accounts, for one currency at a time: pick Unified, a coin or a bank currency and the balance and its chart change with it.
 * The chart is drawn from that currency's confirmed payments only, so a currency with no payments says so instead of showing made-up bars.
 */
export function AccountsBalance({ C, hidden, options, totalUsd, parts, money }: {
  C: NanTheme
  hidden: boolean
  options: BalanceOption[]
  totalUsd: number
  parts: UnifiedPart[]
  money: (usd: number) => string
}) {
  const [sel, setSel] = useState('unified')
  const [period, setPeriod] = useState<Period>('7D')
  const biz = useIsBusiness()
  const activity = useAppStore(s => s.activity)
  const opt = options.find(o => o.id === sel) ?? options[0]
  const mine = useMemo(() => onlyActivity(activity, biz ? 'business' : 'personal'), [activity, biz])
  const bars = useMemo(() => {
    const b = flowBars(itemsFor(mine, opt), period)
    return b.map(x => ({ label: x.label, total: x.in + x.out, in: x.in, out: x.out }))
  }, [mine, opt, period])
  const volume = bars.reduce((s, b) => s + b.total, 0)
  const top = Math.max(...bars.map(b => b.total), 0)
  const mask = (s: string) => (hidden ? '••••' : s)

  const W = 340, H = 150, PAD_T = 12, PAD_B = 24, plot = H - PAD_T - PAD_B
  const slot = W / Math.max(bars.length, 1), bw = Math.min(24, slot * 0.46)
  const grid = C.isDark ? 'rgba(255,255,255,0.1)' : '#E6E9F0'
  const idle = C.isDark ? 'rgba(255,255,255,0.14)' : '#DCE5FB'
  const hi = bars.findIndex(b => b.total === top && top > 0)

  return (
    <section aria-label="Balance by currency" style={{ fontFamily: F }}>
      {/* Pick the currency: the balance and the chart below follow it */}
      <div role="tablist" aria-label="Currency" style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none', margin: '0 -2px 12px', padding: '2px' }}>
        {options.map(o => {
          const on = o.id === opt.id
          return (
            <button key={o.id} role="tab" aria-selected={on} onClick={() => setSel(o.id)}
              style={{ flexShrink: 0, height: 40, padding: o.id === 'unified' ? '0 14px 0 12px' : '0 14px 0 6px', borderRadius: 20, border: 'none', display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer', background: on ? C.blue : C.isDark ? C.surf2 : '#F1F3F6', color: on ? '#fff' : C.text }}>
              {o.id === 'unified' ? <Layers size={17} /> : o.token ? <TokenLogo symbol={o.token} size={28} /> : <FlagBadge code={o.flagCode ?? o.id} size={28} />}
              {o.label}
            </button>
          )
        })}
      </div>

      {/* The balance, in Nαn blue */}
      {opt.id === 'unified' ? (
        <UnifiedBreakdown C={C} hidden={hidden} money={money} totalUsd={totalUsd} parts={parts} />
      ) : (
        <div style={{ borderRadius: 24, background: C.blue, color: '#fff', padding: '18px 18px 16px' }}>
          <div style={{ fontSize: 13.5, fontWeight: 500, opacity: 0.82 }}>{opt.label} balance</div>
          <div key={opt.id} className="nan-fade-in" aria-live="polite" style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.15, margin: '2px 0 0', ...NUM }}>{mask(opt.headline)}</div>
          {opt.sub && <div style={{ fontSize: 12.5, opacity: 0.78, marginTop: 4 }}>{opt.sub}</div>}
        </div>
      )}

      {/* The chart for this currency */}
      <div style={{ marginTop: 12, borderRadius: 24, background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.bdr}`, padding: '14px 14px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12.5, color: C.t3 }}>Money moved</div>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, ...NUM, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mask(opt.fmt(volume))}</div>
          </div>
          <div role="tablist" aria-label="Period" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 16, background: C.isDark ? C.surf2 : '#F1F3F6', flexShrink: 0 }}>
            {PERIODS.map(p => (
              <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)}
                style={{ minHeight: 0, height: 28, padding: '0 11px', borderRadius: 14, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12.5, fontWeight: 600, background: period === p ? C.blue : 'transparent', color: period === p ? '#fff' : C.t2 }}>{p}</button>
            ))}
          </div>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${opt.label} money in and out`} style={{ display: 'block', marginTop: 10 }}>
          {[0, 0.5, 1].map(f => <line key={f} x1="0" x2={W} y1={PAD_T + plot * (1 - f)} y2={PAD_T + plot * (1 - f)} stroke={grid} strokeDasharray={f === 0 ? undefined : '2 4'} />)}
          {bars.map((b, i) => {
            const h = top > 0 ? Math.max(3, (b.total / top) * plot) : 0
            return (
              <g key={`${b.label}${i}`}>
                {h > 0 && <rect x={slot * i + (slot - bw) / 2} y={PAD_T + plot - h} width={bw} height={h} rx="7" fill={i === hi ? C.blue : idle} />}
                <text x={slot * i + slot / 2} y={H - 7} textAnchor="middle" style={{ fontSize: 10, fill: C.t3, fontFamily: F }}>{b.label}</text>
              </g>
            )
          })}
          {top === 0 && <text x={W / 2} y={PAD_T + plot / 2} textAnchor="middle" style={{ fontSize: 12.5, fill: C.t3, fontFamily: F }}>No confirmed payments yet</text>}
        </svg>
        {top > 0 && (
          <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: C.t2, margin: '2px 2px 4px', ...NUM }}>
            <span>In <strong style={{ color: C.text }}>{mask(opt.fmt(bars.reduce((s, b) => s + b.in, 0)))}</strong></span>
            <span>Out <strong style={{ color: C.text }}>{mask(opt.fmt(bars.reduce((s, b) => s + b.out, 0)))}</strong></span>
          </div>
        )}
      </div>
    </section>
  )
}
