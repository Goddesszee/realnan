import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, R, cardBox } from './shared'
import { FILTERS, matches, label, type Filter } from './RecentActivity'
import { TransactionRow } from './TransactionRow'
import { TxDetailSheet } from './TxDetailSheet'

function dayLabel(d: Date): string {
  const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en', { day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' as const } : {}) })
}

/** Full-screen transactions list, opened from "See all" in the balance card. */
export function TransactionsPage({ C, items, ownAddress, onClose }: { C: NanTheme; items: ActivityItem[]; ownAddress?: string; onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<ActivityItem | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(onClose)
  const selectedRef = useRef(selected)
  useEffect(() => { closeRef.current = onClose; selectedRef.current = selected })

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    backRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !selectedRef.current) closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = [...items]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .filter(i => matches(i, filter))
      .filter(i => !q || [i.counterparty, i.description, label(i), String(i.amount)].some(v => v?.toLowerCase().includes(q)))
    const out: { key: string; label: string; rows: ActivityItem[] }[] = []
    for (const i of list) {
      const d = new Date(i.timestamp)
      const key = d.toDateString()
      const last = out[out.length - 1]
      if (last && last.key === key) last.rows.push(i)
      else out.push({ key, label: dayLabel(d), rows: [i] })
    }
    return out
  }, [items, filter, query])

  return (
    <div role="dialog" aria-modal="true" aria-label="Transactions" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: C.bg, display: 'flex', flexDirection: 'column', fontFamily: F }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100%', boxSizing: 'border-box' }}>
        <header style={{ padding: '12px 16px 8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, minHeight: 44 }}>
            <button ref={backRef} onClick={onClose} aria-label="Back" className="nan-home-hit" style={{ width: 40, height: 40, marginLeft: -10, borderRadius: 20, border: 'none', background: 'transparent', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ChevronLeft size={24} />
            </button>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: '-0.025em', color: C.text }}>Transactions</h1>
          </div>

          <label style={{ marginTop: 10, height: 42, borderRadius: R.control, background: C.surf2, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', color: C.t3 }}>
            <Search size={17} aria-hidden />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search transactions"
              style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', outline: 'none', fontFamily: F, fontSize: 16, color: C.text }}
            />
          </label>

          <div role="tablist" aria-label="Filter transactions" style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 12, scrollbarWidth: 'none', paddingBottom: 2 }}>
            {FILTERS.map(f => {
              const active = filter === f.key
              return (
                <button key={f.key} role="tab" aria-selected={active} onClick={() => setFilter(f.key)} className="nan-home-hit"
                  style={{ flexShrink: 0, height: 34, minHeight: 34, padding: '0 14px', borderRadius: 17, border: 'none', fontFamily: F, fontSize: 16, fontWeight: 600, background: active ? C.blue : C.surf2, color: active ? '#fff' : C.t2 }}>
                  {f.label}
                </button>
              )
            })}
          </div>
        </header>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 16px max(24px, env(safe-area-inset-bottom, 0px))' }}>
          {groups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '56px 24px', color: C.t2, fontSize: 16 }}>
              <div style={{ fontSize: 18, fontWeight: 600, color: C.text, marginBottom: 6 }}>{items.length === 0 ? 'No transactions yet' : 'Nothing matches'}</div>
              {items.length === 0 ? 'When you send, receive or swap, your activity shows up here.' : 'Try a different filter or search.'}
            </div>
          ) : groups.map(g => (
            <section key={g.key} aria-label={g.label} style={{ marginBottom: 14 }}>
              <h2 style={{ margin: '8px 4px 8px', fontSize: 14, fontWeight: 600, color: C.t2 }}>{g.label}</h2>
              <div style={{ ...cardBox(C), padding: '2px 16px', marginBottom: 0 }}>
                {g.rows.map((i, n) => <TransactionRow key={i.id} C={C} item={i} divider={n > 0} onClick={() => setSelected(i)} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
      {selected && <TxDetailSheet C={C} item={selected} ownAddress={ownAddress} onClose={() => setSelected(null)} />}
    </div>
  )
}
