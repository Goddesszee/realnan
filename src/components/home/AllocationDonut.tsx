import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from './shared'

export interface Slice { label: string; usd: number }

/** Where the balance sits, as a ring with a legend: stablecoins, currencies, naira. Drawn from the real balances; a zero slice is left out. */
export function AllocationDonut({ C, slices, hidden }: { C: NanTheme; slices: Slice[]; hidden: boolean }) {
  const shown = slices.filter(s => s.usd > 0.005)
  const total = shown.reduce((n, s) => n + s.usd, 0)
  const colors = [C.blue, '#6F9BFA', C.isDark ? '#3B4B8F' : '#0B2A7A', C.isDark ? '#4A5468' : '#C9D3E3']
  const R = 46, STROKE = 16, CIRC = 2 * Math.PI * R
  let offset = 0
  return (
    <section aria-label="Where your balance is" style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '16px 18px', borderRadius: 24, border: `1px solid ${C.bdr}`, background: C.isDark ? C.surf : '#FFFFFF', fontFamily: F }}>
      <svg viewBox="0 0 120 120" width="116" height="116" role="img" aria-label="Share of each part of your balance" style={{ flexShrink: 0, transform: 'rotate(-90deg)' }}>
        <circle cx="60" cy="60" r={R} fill="none" stroke={C.isDark ? 'rgba(255,255,255,0.08)' : '#EEF1F6'} strokeWidth={STROKE} />
        {total > 0 && shown.map((s, i) => {
          const len = (s.usd / total) * CIRC
          const el = <circle key={s.label} cx="60" cy="60" r={R} fill="none" stroke={colors[i % colors.length]} strokeWidth={STROKE} strokeDasharray={`${Math.max(0, len - 3)} ${CIRC - Math.max(0, len - 3)}`} strokeDashoffset={-offset} strokeLinecap="round" />
          offset += len
          return el
        })}
      </svg>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {total === 0 && <div style={{ fontSize: 14, color: C.t3 }}>Nothing held yet</div>}
        {shown.map((s, i) => (
          <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span aria-hidden style={{ width: 22, height: 8, borderRadius: 4, background: colors[i % colors.length], flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</span>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: C.t2, ...NUM }}>{hidden ? '••' : `${Math.round((s.usd / total) * 100)}%`}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
