import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from '../home/shared'

export interface FlowBar { label: string; in: number; out: number }

const W = 340, H = 196, TOP = 14, BOTTOM = 26

/**
 * Cashflow chart: money in rises above the line, money out falls below it, and a line follows the net result of each part of the period.
 * Everything is drawn from the figures it is given.
 */
export function CashflowChart({ C, bars, fmt }: { C: NanTheme; bars: FlowBar[]; fmt: (usd: number) => string }) {
  const maxIn = Math.max(...bars.map(b => b.in), 0)
  const maxOut = Math.max(...bars.map(b => b.out), 0)
  const total = maxIn + maxOut
  const plotH = H - TOP - BOTTOM
  // One scale for both sides, with the zero line placed so each side keeps at least a fifth of the height.
  const share = total > 0 ? Math.min(0.8, Math.max(0.2, maxIn / total)) : 0.5
  const zeroY = TOP + plotH * share
  const up = total > 0 ? (zeroY - TOP) / (maxIn || 1) : 0
  const down = total > 0 ? (TOP + plotH - zeroY) / (maxOut || 1) : 0
  const scale = Math.min(maxIn > 0 ? up : Infinity, maxOut > 0 ? down : Infinity)
  const k = Number.isFinite(scale) ? scale : 0
  const slot = W / Math.max(bars.length, 1)
  const bw = Math.min(30, slot * 0.5)
  const cx = (i: number) => slot * i + slot / 2
  const clampY = (y: number) => Math.min(TOP + plotH, Math.max(TOP, y))
  const pts = bars.map((b, i) => ({ x: cx(i), y: clampY(zeroY - (b.in - b.out) * k), neg: b.out > b.in }))
  const line = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const grid = C.isDark ? 'rgba(255,255,255,0.12)' : '#E6E9F0'
  const label = { fontSize: 9.5, fill: C.t3, fontFamily: F, ...NUM } as const
  const inTop = '#6F9BFA', inBottom = 'rgba(111,155,250,0.28)'
  const outTop = C.isDark ? '#3B4B8F' : '#2B3A7A', outBottom = C.isDark ? '#1A2352' : '#0F1A4A'
  const gid = `flow-${bars.length}`

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Money in above the line, money out below it, and the net result as a line" style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <linearGradient id={`${gid}-in`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={inTop} /><stop offset="1" stopColor={inBottom} /></linearGradient>
          <linearGradient id={`${gid}-out`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={outTop} /><stop offset="1" stopColor={outBottom} /></linearGradient>
        </defs>
        {/* Gridlines and what they stand for */}
        <line x1="0" x2={W} y1={TOP} y2={TOP} stroke={grid} strokeDasharray="2 4" />
        <line x1="0" x2={W} y1={TOP + plotH} y2={TOP + plotH} stroke={grid} strokeDasharray="2 4" />
        <line x1="0" x2={W} y1={zeroY} y2={zeroY} stroke={C.isDark ? 'rgba(255,255,255,0.3)' : '#C9CFDB'} />
        {maxIn > 0 && <text x="2" y={TOP - 3} style={label}>{fmt(maxIn)}</text>}
        <text x="2" y={zeroY - 3} style={label}>0</text>
        {maxOut > 0 && <text x="2" y={TOP + plotH + 11} style={label}>−{fmt(maxOut)}</text>}

        {bars.map((b, i) => (
          <g key={b.label}>
            {b.in > 0 && <rect x={cx(i) - bw / 2} y={zeroY - b.in * k} width={bw} height={Math.max(2, b.in * k)} rx="6" fill={`url(#${gid}-in)`} />}
            {b.out > 0 && <rect x={cx(i) - bw / 2} y={zeroY} width={bw} height={Math.max(2, b.out * k)} rx="6" fill={`url(#${gid}-out)`} />}
            <text x={cx(i)} y={H - 8} textAnchor="middle" style={label}>{b.label}</text>
          </g>
        ))}

        {total > 0 && bars.length > 1 && <polyline points={line} fill="none" stroke={C.blue} strokeWidth="1.6" strokeLinejoin="round" />}
        {total > 0 && pts.map((p, i) => <circle key={bars[i].label} cx={p.x} cy={p.y} r="3.2" fill={C.isDark ? C.bg : '#fff'} stroke={p.neg ? '#E5484D' : C.blue} strokeWidth="1.6" />)}
        {total === 0 && <text x={W / 2} y={zeroY - 8} textAnchor="middle" style={{ ...label, fontSize: 12 }}>No confirmed payments in this period</text>}
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 8, fontSize: 12, color: C.t2, fontFamily: F }}>
        <span><span aria-hidden style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: inTop, marginRight: 6 }} />Money in</span>
        <span><span aria-hidden style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 3, background: outTop, marginRight: 6 }} />Money out</span>
        <span><span aria-hidden style={{ display: 'inline-block', width: 14, height: 2, background: C.blue, marginRight: 6, verticalAlign: 'middle' }} />Net</span>
      </div>
    </div>
  )
}
