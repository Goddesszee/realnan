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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={standalone ? { margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.01em', color: C.text } : { margin: 0, fontSize: 14, fontWeight: 500, color: C.t2 }}>{title}</h2>
        {!standalone && (
          <button onClick={onSeeAll} className="nan-home-hit" style={{ background: 'none', border: 'none', padding: '4px 0 4px 12px', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.blue }}>
            See all
          </button>
        )}
      </div>
      {latest.length === 0 ? (
        <div style={{ padding: '14px 0 4px', fontSize: 15, color: C.t2 }}>No transactions yet. Payments you send, receive or swap will show up here.</div>
      ) : (
        latest.map((i, n) => <TransactionRow key={i.id} C={C} compact={standalone} item={i} divider={n > 0} onClick={() => onSelect(i)} />)
      )}
      {standalone && latest.length > 0 && (
        <button onClick={onSeeAll} className="nan-home-hit" style={{ width: '100%', minHeight: 44, marginTop: 6, borderRadius: 12, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.text, fontFamily: F, fontSize: 15, fontWeight: 600 }}>
          See all
        </button>
      )}
    </section>
  )
}
