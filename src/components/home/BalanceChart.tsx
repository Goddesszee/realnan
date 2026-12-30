import { useMemo, useState } from 'react'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { useIsBusiness } from '../../hooks/useIsBusiness'
import { onlyActivity } from '../../lib/scope'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from './shared'
import { flowBars } from './HomeHistoryPanel'

type Period = '7D' | '30D' | '6M'
const PERIODS: Period[] = ['7D', '30D', '6M']

/** The activity that belongs to one currency, with each amount in that currency. "unified" counts everything in dollars. */
function itemsFor(all: ActivityItem[], id: string, token?: 'USDC' | 'EURC'): ActivityItem[] {
  if (id === 'unified') return all
  if (token) return all.filter(a => !a.fiat && (a.token ?? 'USDC') === token)
  return all.filter(a => a.fiat?.code === id).map(a => ({ ...a, amount: a.fiat?.amount ?? a.amount }))
}

/**
 * Bar chart of the money that moved in one currency, with 7D / 30D / 6M switches. The busiest part is solid Nαn blue, the rest pale blue.
 * It is drawn only from that currency's confirmed payments, so with none it says so instead of showing made-up bars.
 */
export function BalanceChart({ C, hidden, id, token, label, fmt }: { C: NanTheme; hidden: boolean; id: string; token?: 'USDC' | 'EURC'; label: string; fmt: (n: number) => string }) {
  const [period, setPeriod] = useState<Period>('7D')
  const biz = useIsBusiness()
  const activity = useAppStore(s => s.activity)
  const mine = useMemo(() => onlyActivity(activity, biz ? 'business' : 'personal'), [activity, biz])
  const bars = useMemo(() => flowBars(itemsFor(mine, id, token), period).map(x => ({ label: x.label, total: x.in + x.out, in: x.in, out: x.out })), [mine, id, token, period])
  const volume = bars.reduce((s, b) => s + b.total, 0)
  const top = Math.max(...bars.map(b => b.total), 0)
  const mask = (s: string) => (hidden ? '••••' : s)

  const W = 340, H = 150, PAD_T = 12, PAD_B = 24, plot = H - PAD_T - PAD_B
  const slot = W / Math.max(bars.length, 1), bw = Math.min(24, slot * 0.46)
  const grid = C.isDark ? 'rgba(255,255,255,0.1)' : '#E6E9F0'
  const idle = C.isDark ? 'rgba(255,255,255,0.14)' : '#DCE5FB'
  const hi = bars.findIndex(b => b.total === top && top > 0)

  return (
    <div style={{ borderRadius: 24, background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.bdr}`, padding: '14px 14px 10px', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, color: C.t3 }}>Money moved</div>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, ...NUM, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mask(fmt(volume))}</div>
        </div>
        <div role="tablist" aria-label="Period" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 16, background: C.isDark ? C.surf2 : '#F1F3F6', flexShrink: 0 }}>
          {PERIODS.map(p => (
            <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)}
              style={{ minHeight: 0, height: 28, padding: '0 11px', borderRadius: 14, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12.5, fontWeight: 600, background: period === p ? C.blue : 'transparent', color: period === p ? '#fff' : C.t2 }}>{p}</button>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${label} money in and out`} style={{ display: 'block', marginTop: 10 }}>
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
          <span>In <strong style={{ color: C.text }}>{mask(fmt(bars.reduce((s, b) => s + b.in, 0)))}</strong></span>
          <span>Out <strong style={{ color: C.text }}>{mask(fmt(bars.reduce((s, b) => s + b.out, 0)))}</strong></span>
        </div>
      )}
    </div>
  )
}
