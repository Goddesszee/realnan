import { useId } from 'react'

/** A smooth line with a soft fill under it. `points` are plain numbers, oldest first. */
export function AreaChart({ points, color = 'var(--nan-blue)', format, labels }: { points: number[]; color?: string; format: (n: number) => string; labels?: string[] }) {
  const id = useId()
  const W = 300, H = 120, PX = 4, PY = 10
  const n = points.length
  const max = Math.max(1, ...points)
  const x = (i: number) => PX + (n <= 1 ? (W - 2 * PX) / 2 : (i / (n - 1)) * (W - 2 * PX))
  const y = (v: number) => H - PY - (v / max) * (H - 2 * PY)
  const line = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const area = n ? `${line} L${x(n - 1).toFixed(1)} ${H} L${x(0).toFixed(1)} ${H} Z` : ''
  const peak = points.indexOf(Math.max(...points))
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="auto" role="img" aria-label={n ? `Peak ${format(max)}` : 'No data'} style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map(g => <line key={g} x1={PX} x2={W - PX} y1={H - PY - g * (H - 2 * PY)} y2={H - PY - g * (H - 2 * PY)} stroke="var(--nan-bdr)" strokeWidth="1" strokeDasharray="3 4" />)}
        {n > 0 && <path d={area} fill={`url(#${id})`} />}
        {n > 0 && <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />}
        {n > 0 && max > 1 && <circle cx={x(peak)} cy={y(points[peak])} r="3.5" fill="var(--nan-surface)" stroke={color} strokeWidth="2" />}
      </svg>
      {labels && labels.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--nan-text3)', marginTop: 6 }}>
          <span>{labels[0]}</span><span>{labels[labels.length - 1]}</span>
        </div>
      )}
    </div>
  )
}

export interface DonutPart { label: string; value: number; color: string }

/** A ring split into parts, with the total in the middle and a legend underneath. */
export function Donut({ parts, centre }: { parts: DonutPart[]; centre: string }) {
  const R = 46, SW = 15, C = 2 * Math.PI * R
  const total = parts.reduce((a, p) => a + p.value, 0)
  let offset = 0
  return (
    <div>
      <div style={{ position: 'relative', width: 128, height: 128, margin: '4px auto 12px' }}>
        <svg viewBox="0 0 128 128" width="128" height="128" role="img" aria-label={parts.map(p => `${p.label} ${p.value}`).join(', ') || 'No data'}>
          <g transform="rotate(-90 64 64)" fill="none" strokeWidth={SW}>
            <circle cx="64" cy="64" r={R} stroke="var(--nan-surface2)" />
            {total > 0 && parts.filter(p => p.value > 0).map(p => {
              const len = (p.value / total) * C
              const gap = parts.filter(q => q.value > 0).length > 1 ? 3 : 0
              const el = <circle key={p.label} cx="64" cy="64" r={R} stroke={p.color} strokeDasharray={`${Math.max(0, len - gap)} ${C - Math.max(0, len - gap)}`} strokeDashoffset={-offset} />
              offset += len
              return el
            })}
          </g>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{centre}</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px 14px' }}>
        {parts.map(p => (
          <span key={p.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--nan-text2)' }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: p.color }} />{p.label} <b style={{ color: 'var(--nan-text)', fontWeight: 600 }}>{p.value}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
