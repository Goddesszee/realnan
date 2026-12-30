import { useEffect, useMemo, useRef, useState } from 'react'
import { TransactionRow, txStatus } from './TransactionRow'
import { useDeskCard } from '../ui/deskCard'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import { Download, Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { RoundBack } from '../ui/RoundBack'
import { F } from './shared'
import { label } from './RecentActivity'
import { HistorySummary, type Side } from './HistorySummary'
import { TxDetailSheet } from './TxDetailSheet'
import { ActivityDownload } from './ActivityDownload'

type Space = 'personal' | 'business' | 'agent'
type Filter = 'all' | 'income' | 'expenses' | 'pending'
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'income', label: 'Income' }, { id: 'expenses', label: 'Expenses' }, { id: 'pending', label: 'Pending' }]

function dayLabel(d: Date): string {
  const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en', { day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' as const } : {}) })
}

/** Full-screen transactions list, opened from "See all" in the balance card. */
export function TransactionsPage({ C, items, spaces, initialSpace, ownAddress, onClose, fmt, equiv, money, valueOf }: { C: NanTheme; items: ActivityItem[]; /** Personal, business and agent wallet history, each its own list. When given, the person picks which one to read. */ spaces?: Array<{ id: Space; label: string; items: ActivityItem[] }>; initialSpace?: Space; ownAddress?: string; onClose: () => void; fmt?: (i: ActivityItem) => string; equiv?: (i: ActivityItem) => string | null; /** Dollars shown in the currency used on Home. */ money?: (usd: number) => string; /** An entry's worth in dollars. */ valueOf?: (i: ActivityItem) => number }) {
  const desk = useDeskCard(C)
  useCloseOnNav(onClose)
  // The chips filter the list; the ring above keeps its own Sent / Received view (a chip moves it too).
  const [filter, setFilter] = useState<Filter>('all')
  const [side, setSide] = useState<Side>('sent')
  const pick = (f: Filter) => { setFilter(f); if (f === 'income') setSide('received'); else if (f === 'expenses') setSide('sent') }
  const [query, setQuery] = useState('')
  // The space being read. Each space has its own list, so totals are never mixed across them.
  const [space, setSpace] = useState<Space>(initialSpace ?? 'personal')
  const base = useMemo(() => (spaces ? (spaces.find(x => x.id === space) ?? spaces[0])?.items ?? [] : items), [spaces, space, items])
  const [selected, setSelected] = useState<ActivityItem | null>(null)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const backRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(onClose)
  const selectedRef = useRef(selected)
  const downloadRef = useRef(false)
  useEffect(() => { closeRef.current = onClose; selectedRef.current = selected; downloadRef.current = downloadOpen })

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    backRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !selectedRef.current && !downloadRef.current) closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [])

  // Totals for the ring. Swaps and bridges only move money between forms, and a payment request is not spending, so they are not counted.
  // On the Pending tab the ring counts only what is still waiting; everywhere else it counts what is confirmed.
  const onlyPending = filter === 'pending'
  const totals = useMemo(() => {
    let sent = 0, received = 0, sentCount = 0, receivedCount = 0
    for (const i of base) {
      if (onlyPending ? txStatus(i) !== 'pending' : i.status !== 'confirmed') continue
      if (i.type === 'swap' || i.type === 'bridge') continue
      const v = valueOf ? valueOf(i) : Math.abs(Number(i.amount)) || 0
      if (!v) continue
      if (i.sign === '+') { received += v; receivedCount++ }
      else if (i.type !== 'request') { sent += v; sentCount++ }
    }
    return { sent, received, sentCount, receivedCount }
  }, [base, valueOf, onlyPending])
  const dollars = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = [...base]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .filter(i => filter === 'income' ? i.sign === '+' : filter === 'expenses' ? i.sign !== '+' : filter === 'pending' ? txStatus(i) === 'pending' : true)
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
  }, [base, filter, query])

  const cardBg = C.isDark ? C.surf : '#FFFFFF'
  return (
    <div role="dialog" aria-modal="true" aria-label="Transactions" style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: C.isDark ? C.bg : '#FFFFFF', display: 'flex', flexDirection: 'column', fontFamily: F, paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100%', boxSizing: 'border-box', ...(desk.background ? { background: desk.background, border: desk.border, borderRadius: 22, height: 'calc(100% - 48px)', margin: '24px auto', maxWidth: 720, overflow: 'hidden' } : {}) }}>
        {/* No title: back, search and download share one row, then the filters and the summary. Only the list below scrolls. */}
        <div style={{ flexShrink: 0, padding: '6px 16px 8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <RoundBack onClick={onClose} innerRef={backRef} />
            <label style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, background: cardBg, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', color: C.t3, overflow: 'hidden' }}>
              <Search size={17} aria-hidden />
              <input className="nan-bare-input"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search transactions"
                aria-label="Search transactions"
                style={{ flex: 1, minWidth: 0, width: 'auto', height: 42, padding: 0, background: 'transparent', border: 'none', borderRadius: 0, boxShadow: 'none', outline: 'none', fontFamily: F, fontSize: 14, color: C.text }}
              />
            </label>
            <button onClick={() => setDownloadOpen(true)} aria-label="Download activity" style={{ width: 38, height: 38, borderRadius: 19, background: C.surf2, border: 'none', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}><Download size={17} /></button>
          </div>
          {spaces && spaces.length > 1 && (
            <div role="tablist" aria-label="History of" style={{ display: 'flex', gap: 6, marginTop: 10 }}>
              {spaces.map(x => {
                const on = (spaces.find(y => y.id === space) ?? spaces[0]).id === x.id
                return (
                  <button key={x.id} role="tab" aria-selected={on} onClick={() => setSpace(x.id)} className="nan-home-hit"
                    style={{ height: 32, minHeight: 0, padding: '0 14px', borderRadius: 16, border: 'none', fontFamily: F, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer', background: on ? C.text : cardBg, color: on ? C.bg : C.t2 }}>
                    {x.label}
                  </button>
                )
              })}
            </div>
          )}
          <div role="tablist" aria-label="Filter transactions" style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            {FILTERS.map(f => {
              const on = filter === f.id
              return (
                <button key={f.id} role="tab" aria-selected={on} onClick={() => pick(f.id)} className="nan-home-hit"
                  style={{ flex: 1, minWidth: 0, height: 34, minHeight: 0, padding: '0 8px', borderRadius: 17, border: `1px solid ${on ? C.blue : C.bdr}`, fontFamily: F, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer', background: on ? C.blue : cardBg, color: on ? '#fff' : C.text }}>
                  {f.label}
                </button>
              )
            })}
          </div>
          <div style={{ marginTop: 10 }}>
            <HistorySummary C={C} pending={onlyPending} side={side} onSide={setSide} sent={totals.sent} received={totals.received} sentCount={totals.sentCount} receivedCount={totals.receivedCount} money={money ?? dollars} />
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '2px 16px 12px' }}>
          <div style={{ margin: '4px 2px 6px', fontSize: 15, fontWeight: 600, color: C.text }}>Transaction history</div>

          {groups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '56px 24px', color: C.t2, fontSize: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 500, color: C.text, marginBottom: 6 }}>{base.length === 0 || !query ? 'No transactions here yet' : 'Nothing matches'}</div>
              {base.length === 0 || !query ? 'When you send or receive money, it shows up here.' : 'Try a different search.'}
            </div>
          ) : groups.map(g => (
            <section key={g.key} aria-label={g.label} style={{ marginBottom: 14 }}>
              <h2 style={{ margin: '8px 2px 10px', fontSize: 13, fontWeight: 500, color: C.t2 }}>{g.label}</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {g.rows.map(i => <TransactionRow key={i.id} C={C} history fmt={fmt} equiv={equiv} item={i} onClick={() => setSelected(i)} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
      {downloadOpen && <ActivityDownload C={C} items={base} onClose={() => setDownloadOpen(false)} />}
      {selected && <TxDetailSheet C={C} item={selected} fmt={fmt} equiv={equiv} ownAddress={ownAddress} onClose={() => setSelected(null)} />}
    </div>
  )
}
