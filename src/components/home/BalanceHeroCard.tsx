import { useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { useIsBusiness } from '../../hooks/useIsBusiness'
import { onlyActivity } from '../../lib/scope'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from './shared'
import { flowBars } from './HomeHistoryPanel'

type Period = '7D' | '30D' | '6M'
const PERIODS: Period[] = ['7D', '30D', '6M']

/** A smooth line through the points (Catmull-Rom turned into curves), so the chart reads as a soft wave. */
function smooth(pts: Array<[number, number]>): string {
  if (pts.length < 2) return ''
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
    const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`
  }
  return d
}

/**
 * The top card of the Balance page in Nαn blue: the unified balance, what came in and the net move for the period, and a soft wave of the running
 * net of confirmed payments. The wave is drawn from your payments only; with none it stays a flat line instead of showing a made-up trend.
 */
export function BalanceHeroCard({ C, hidden, label, big, money }: { C: NanTheme; hidden: boolean; label: string; big: string; money: (usd: number) => string }) {
  const [period, setPeriod] = useState<Period>('30D')
  const biz = useIsBusiness()
  const activity = useAppStore(s => s.activity)
  const mine = useMemo(() => onlyActivity(activity, biz ? 'business' : 'personal'), [activity, biz])
  const bars = useMemo(() => flowBars(mine, period), [mine, period])
  const totalIn = bars.reduce((s, b) => s + b.in, 0)
  const net = bars.reduce((s, b) => s + b.in - b.out, 0)
  const mask = (s: string) => (hidden ? '••••' : s)

  const W = 340, H = 96
  const run: number[] = []
  bars.reduce((acc, b) => { const v = acc + b.in - b.out; run.push(v); return v }, 0)
  const lo = Math.min(...run, 0), hi = Math.max(...run, 0), span = hi - lo
  const y = (v: number) => (span === 0 ? H * 0.6 : 8 + (1 - (v - lo) / span) * (H - 22))
  const pts: Array<[number, number]> = run.map((v, i) => [Math.round((W / Math.max(run.length - 1, 1)) * i * 10) / 10, Math.round(y(v) * 10) / 10])
  const line = smooth(pts)
  const area = line ? `${line} L${W},${H} L0,${H} Z` : ''
  const up = net >= 0
  void C

  return (
    <section aria-label={label} style={{ position: 'relative', overflow: 'hidden', borderRadius: 28, color: '#fff', fontFamily: F, background: 'linear-gradient(150deg, #1259F5 0%, #0E47CC 100%)', boxShadow: '0 16px 32px rgba(18,89,245,0.22)' }}>
      <div style={{ padding: '18px 18px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 500, opacity: 0.88 }}>{label}</span>
          <div role="tablist" aria-label="Period" style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 15, background: 'rgba(255,255,255,0.16)' }}>
            {PERIODS.map(p => (
              <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)}
                style={{ minHeight: 0, height: 26, padding: '0 10px', borderRadius: 13, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12, fontWeight: 600, background: period === p ? '#fff' : 'transparent', color: period === p ? '#1259F5' : 'rgba(255,255,255,0.88)' }}>{p}</button>
            ))}
          </div>
        </div>
        <div key={big} className="nan-fade-in" aria-live="polite" style={{ fontSize: 'min(38px, 5.6dvh)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.15, margin: '6px 0 4px', ...NUM }}>{mask(big)}</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 13.5, ...NUM }}>
          <span style={{ opacity: 0.88 }}>{totalIn > 0 ? `${mask(money(totalIn))} in` : 'No payments in this period'}</span>
          {totalIn > 0 || net !== 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 600 }}>
              {up ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}{mask(money(Math.abs(net)))}
            </span>
          ) : null}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label="Net of confirmed payments over the period" style={{ display: 'block', marginTop: 6 }}>
        <defs>
          <linearGradient id="nan-hero-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.38" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        {area && <path d={area} fill="url(#nan-hero-fill)" />}
        {line && <path d={line} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      </svg>
    </section>
  )
}
