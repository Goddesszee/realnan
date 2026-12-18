import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, ellipsis } from './shared'
import { iconFor, label } from './RecentActivity'

/** The single most recent transaction, shown inside the balance card with a "See all" link. */
export function LatestTransaction({ C, item, onSeeAll }: { C: NanTheme; item: ActivityItem; onSeeAll: () => void }) {
  const ic = iconFor(item, C)
  const when = new Date(item.timestamp)
  const time = when.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
  const sameDay = when.toDateString() === new Date().toDateString()
  const amt = typeof item.amount === 'number' ? item.amount.toFixed(2) : String(item.amount)
  const incoming = item.sign === '+'
  return (
    <section aria-label="Latest transaction" style={{ paddingTop: 14, borderTop: `1px solid ${C.bdr}`, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, color: C.t2 }}>Transactions</span>
        <button
          onClick={onSeeAll}
          className="nan-home-hit"
          style={{ background: 'none', border: 'none', padding: '6px 0 6px 12px', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue }}
        >
          See all
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: ic.bg, color: ic.fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {ic.node}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text, lineHeight: 1.3, ...ellipsis }}>{item.counterparty?.trim() || label(item)}</span>
          <span style={{ display: 'block', fontSize: 13, color: C.t2, lineHeight: 1.3 }}>
            {sameDay ? time : `${when.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${time}`}
          </span>
        </span>
        <span style={{ fontSize: 15, fontWeight: 600, color: incoming ? C.green : C.text, whiteSpace: 'nowrap', ...NUM }}>
          {incoming ? '+' : '−'}${amt}
        </span>
      </div>
    </section>
  )
}
