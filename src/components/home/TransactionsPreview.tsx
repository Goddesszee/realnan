import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F } from './shared'
import { TransactionRow } from './TransactionRow'

const PREVIEW = 3

/** Latest transactions inside the balance card, with "See all" opening the full page. */
export function TransactionsPreview({ C, items, onSeeAll, onSelect }: { C: NanTheme; items: ActivityItem[]; onSeeAll: () => void; onSelect: (i: ActivityItem) => void }) {
  const latest = items.slice(0, PREVIEW)
  return (
    <section aria-label="Transactions" style={{ paddingTop: 14, borderTop: `1px solid ${C.bdr}`, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: C.t2 }}>Transactions</h2>
        <button onClick={onSeeAll} className="nan-home-hit" style={{ background: 'none', border: 'none', padding: '6px 0 6px 12px', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue }}>
          See all
        </button>
      </div>
      {latest.length === 0 ? (
        <div style={{ padding: '14px 0 4px', fontSize: 14, color: C.t2 }}>No transactions yet. Payments you send, receive or swap will show up here.</div>
      ) : (
        latest.map((i, n) => <TransactionRow key={i.id} C={C} item={i} divider={n > 0} onClick={() => onSelect(i)} />)
      )}
    </section>
  )
}
