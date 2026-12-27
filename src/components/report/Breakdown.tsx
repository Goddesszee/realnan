import { useState } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { cardStyle } from '../ui/PageShell'
import { F, NUM, ellipsis } from '../home/shared'

export interface BreakdownRow { name: string; value: number }
export interface BreakdownTab { key: string; label: string; rows: BreakdownRow[] }

const SHOWN = 5

/** Where money came from or went: a few tabs, each a list with its share of the total, a bar and the amount. */
export function Breakdown({ C, title, total, sub, tabs, fmt, bar, empty }: { C: NanTheme; title: string; total: string; sub: string; tabs: BreakdownTab[]; fmt: (usd: number) => string; bar: string; empty: string }) {
  const [key, setKey] = useState(tabs[0]?.key ?? '')
  const tab = tabs.find(t => t.key === key) ?? tabs[0]
  const rows = (tab?.rows ?? []).filter(r => r.value > 0).sort((a, b) => b.value - a.value)
  const sum = rows.reduce((s, r) => s + r.value, 0)
  const shown = rows.slice(0, SHOWN)
  const rest = rows.slice(SHOWN).reduce((s, r) => s + r.value, 0)
  const list = rest > 0 ? [...shown, { name: `Other (${rows.length - SHOWN})`, value: rest }] : shown
  const head = { fontSize: 11.5, color: C.t3, fontWeight: 500 } as const

  return (
    <section aria-label={title} style={{ ...cardStyle(C), padding: 16, marginTop: 12, fontFamily: F }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{title}</div>
      <div style={{ marginTop: 6, fontSize: 12, color: C.t3 }}>{sub}</div>
      <div style={{ marginTop: 2, fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, ...NUM }}>{total}</div>

      <div role="tablist" aria-label={`${title} view`} style={{ display: 'flex', gap: 2, marginTop: 14, padding: 3, borderRadius: 12, background: C.surf2 }}>
        {tabs.map(t => (
          <button key={t.key} role="tab" aria-selected={t.key === tab?.key} onClick={() => setKey(t.key)} style={{ flex: 1, height: 32, minHeight: 32, border: 'none', borderRadius: 9, fontFamily: F, fontSize: 13, fontWeight: 500, cursor: 'pointer', background: t.key === tab?.key ? (C.isDark ? C.surf3 : '#fff') : 'transparent', color: t.key === tab?.key ? C.text : C.t2, boxShadow: t.key === tab?.key && !C.isDark ? '0 1px 2px rgba(16,24,40,0.1)' : 'none' }}>{t.label}</button>
        ))}
      </div>

      {list.length === 0 ? (
        <div style={{ padding: '18px 0 4px', fontSize: 13.5, color: C.t2 }}>{empty}</div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr) auto', gap: 10, padding: '0 0 8px' }}>
            <span style={head}>{tab?.label.replace(/s$/, '')}</span><span style={head}>% of total</span><span style={{ ...head, textAlign: 'right' }}>Amount</span>
          </div>
          {list.map(r => {
            const pct = sum > 0 ? (r.value / sum) * 100 : 0
            return (
              <div key={r.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr) auto', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: `1px solid ${C.bdr}` }}>
                <span style={{ fontSize: 13.5, color: C.text, ...ellipsis }}>{r.name}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 12.5, color: C.t2, width: 32, flexShrink: 0, ...NUM }}>{pct < 1 ? '<1' : Math.round(pct)}%</span>
                  <span aria-hidden style={{ flex: 1, height: 5, borderRadius: 3, background: C.surf2, overflow: 'hidden' }}><span style={{ display: 'block', width: `${Math.max(3, pct)}%`, height: '100%', borderRadius: 3, background: bar }} /></span>
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 500, color: C.text, textAlign: 'right', ...NUM }}>{fmt(r.value)}</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
