import { useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F } from './shared'
import { TransactionRow } from './TransactionRow'

const PREVIEW = 3
const STANDALONE_ROWS = 3

/** How many rows fit: more on tall screens, so the Home page does not end in empty space. */
function useRows() {
  const [h, setH] = useState(() => (typeof window === 'undefined' ? 700 : window.innerHeight))
  useEffect(() => { const f = () => setH(window.innerHeight); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return Math.max(STANDALONE_ROWS, Math.min(8, STANDALONE_ROWS + Math.floor((h - 760) / 72)))
}

/** Latest transactions inside the balance card, with "See all" opening the full page. */
export function TransactionsPreview({ C, items, onSelect, standalone, fmt }: { C: NanTheme; items: ActivityItem[]; onSeeAll?: () => void; onSelect: (i: ActivityItem) => void; standalone?: boolean; fmt?: (i: ActivityItem) => string }) {
  const rows = useRows()
  const latest = items.slice(0, standalone ? rows : PREVIEW)
  return (
    <section aria-label="Transactions" style={standalone ? { fontFamily: F } : { paddingTop: 14, borderTop: `1px solid ${C.bdr}`, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={standalone ? { margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', color: C.t2 } : { margin: 0, fontSize: 13, fontWeight: 500, color: C.t2 }}>{standalone && <Clock size={17} aria-hidden />}{standalone ? 'Transactions' : 'Transactions'}</h2>
      </div>
      {latest.length === 0 ? (
        <div style={{ padding: '18px 0 6px', fontSize: 14, color: C.t2 }}>No transactions yet. Payments you send, receive or swap will show up here.</div>
      ) : (
        <div style={{ marginTop: 8 }}>{latest.map(i => <TransactionRow key={i.id} C={C} compact fmt={fmt} item={i} onClick={() => onSelect(i)} />)}</div>
      )}
    </section>
  )
}
