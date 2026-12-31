import { useEffect, useState } from 'react'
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
  // Two rows on a short phone, so the Financial overview below is not pushed under the bottom bar.
  return Math.max(2, Math.min(8, STANDALONE_ROWS + Math.floor((h - 740) / 64)))
}

/** Latest transactions inside the balance card, with "See all" opening the full page. */
export function TransactionsPreview({ C, items, onSeeAll, onSelect, standalone, fmt, equiv }: { C: NanTheme; items: ActivityItem[]; onSeeAll: () => void; onSelect: (i: ActivityItem) => void; standalone?: boolean; fmt?: (i: ActivityItem) => string; equiv?: (i: ActivityItem) => string | null }) {
  const rows = useRows()
  const latest = items.slice(0, standalone ? rows : PREVIEW)
  return (
    <section aria-label="My activity" style={{ fontFamily: F, ...(standalone ? { padding: '12px 12px 12px', borderRadius: 20, background: C.isDark ? C.surf : '#F5F6F8' } : {}) }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: standalone ? 14.5 : 13, fontWeight: standalone ? 600 : 500, color: C.text }}>My activity</h2>
        <button onClick={onSeeAll} className="nan-home-hit" style={{ background: 'none', border: 'none', padding: '4px 0 4px 12px', fontFamily: F, fontSize: 13, fontWeight: 500, color: C.blue }}>
          Show all
        </button>
      </div>
      {latest.length === 0 ? null : (
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: standalone && C.isDark ? 0 : 8 }}>
          {latest.map((i, k) => <TransactionRow key={i.id} C={C} compact onCard={standalone} divider={standalone && k > 0} fmt={fmt} equiv={equiv} item={i} onClick={() => onSelect(i)} />)}
        </div>
      )}
    </section>
  )
}
