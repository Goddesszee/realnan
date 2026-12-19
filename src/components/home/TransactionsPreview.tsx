import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F } from './shared'
import { TransactionRow } from './TransactionRow'

const PREVIEW = 3

/** Latest transaction on Home, with a "See all" button opening the full page. */
export function TransactionsPreview({ C, items, onSeeAll, onSelect, standalone }: { C: NanTheme; items: ActivityItem[]; onSeeAll: () => void; onSelect: (i: ActivityItem) => void; standalone?: boolean }) {
  // On Home (standalone) only the most recent transaction shows; the full list is one tap away.
  const latest = items.slice(0, standalone ? 1 : PREVIEW)
  const title = standalone ? 'History' : 'Transactions'
  return (
    <section aria-label={title} style={standalone ? { fontFamily: F } : { paddingTop: 14, borderTop: `1px solid ${C.bdr}`, fontFamily: F }}>
      {/* Small grey label on the left, blue "See all" on the right, then the latest transaction */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 500, letterSpacing: 0, color: C.t2 }}>{title}</h2>
        <button onClick={onSeeAll} className="nan-home-hit" style={{ background: 'none', border: 'none', padding: '4px 0 4px 12px', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.blue }}>
          See all
        </button>
      </div>
      {latest.length === 0 ? (
        <div style={{ padding: '14px 0 4px', fontSize: 15, color: C.t2 }}>No transactions yet. Payments you send, receive or swap will show up here.</div>
      ) : (
        latest.map((i, n) => <TransactionRow key={i.id} C={C} compact={standalone} item={i} divider={n > 0} onClick={() => onSelect(i)} />)
      )}
    </section>
  )
}
