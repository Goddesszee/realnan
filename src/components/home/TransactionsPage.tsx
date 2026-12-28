import { useEffect, useMemo, useRef, useState } from 'react'
import { useDeskCard } from '../ui/deskCard'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import { Download, Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { OverlayHeader } from '../ui/PageShell'
import { F } from './shared'
import { label } from './RecentActivity'
import { HistorySummary, type Side } from './HistorySummary'
import { TransactionRow } from './TransactionRow'
import { TxDetailSheet } from './TxDetailSheet'
import { ActivityDownload } from './ActivityDownload'

function dayLabel(d: Date): string {
  const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en', { day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' as const } : {}) })
}

/** Full-screen transactions list, opened from "See all" in the balance card. */
export function TransactionsPage({ C, items, ownAddress, onClose, fmt, equiv, money, valueOf }: { C: NanTheme; items: ActivityItem[]; ownAddress?: string; onClose: () => void; fmt?: (i: ActivityItem) => string; equiv?: (i: ActivityItem) => string | null; /** Dollars shown in the currency used on Home. */ money?: (usd: number) => string; /** An entry's worth in dollars. */ valueOf?: (i: ActivityItem) => number }) {
  const desk = useDeskCard(C)
  useCloseOnNav(onClose)
  const [side, setSide] = useState<Side>('sent')
  const [query, setQuery] = useState('')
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
  const totals = useMemo(() => {
    let sent = 0, received = 0, sentCount = 0, receivedCount = 0
    for (const i of items) {
      if (i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
      const v = valueOf ? valueOf(i) : Math.abs(Number(i.amount)) || 0
      if (!v) continue
      if (i.sign === '+') { received += v; receivedCount++ }
      else if (i.type !== 'request') { sent += v; sentCount++ }
    }
    return { sent, received, sentCount, receivedCount }
  }, [items, valueOf])
  const dollars = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = [...items]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .filter(i => (side === 'received' ? i.sign === '+' : i.sign !== '+'))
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
  }, [items, side, query])

  return (
    <div role="dialog" aria-modal="true" aria-label="Transactions" style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1000, background: C.isDark ? C.bg : '#FFFFFF', display: 'flex', flexDirection: 'column', fontFamily: F }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', height: '100%', boxSizing: 'border-box', ...(desk.background ? { background: desk.background, border: desk.border, borderRadius: 22, height: 'calc(100% - 48px)', margin: '24px auto', maxWidth: 720, overflow: 'hidden' } : {}) }}>
        <OverlayHeader title="History" onBack={onClose} backRef={backRef} action={
          <button onClick={() => setDownloadOpen(true)} aria-label="Download activity" style={{ width: 40, height: 40, borderRadius: 20, background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}><Download size={18} /></button>
        } />
        <div style={{ padding: '4px 16px 8px', background: C.isDark ? C.bg : '#FFFFFF' }}>
          <label style={{ height: 46, borderRadius: 23, background: C.isDark ? C.surf2 : '#F5F6F8', display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px', color: C.t3, overflow: 'hidden' }}>
            <Search size={17} aria-hidden />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={`Search ${side} payments`}
              aria-label="Search transactions"
              style={{ flex: 1, minWidth: 0, width: 'auto', height: 46, padding: 0, background: 'transparent', border: 'none', borderRadius: 0, boxShadow: 'none', outline: 'none', fontFamily: F, fontSize: 14, color: C.text }}
            />
          </label>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 16px calc(var(--nan-nav-h, 0px) + 24px)' }}>
          <HistorySummary C={C} side={side} onSide={setSide} sent={totals.sent} received={totals.received} sentCount={totals.sentCount} receivedCount={totals.receivedCount} money={money ?? dollars} />

          <div style={{ margin: '22px 2px 10px', fontSize: 16, fontWeight: 600, color: C.text }}>{side === 'sent' ? 'Sent' : 'Received'} payments</div>

          {groups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '56px 24px', color: C.t2, fontSize: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 500, color: C.text, marginBottom: 6 }}>{items.length === 0 || !query ? `No ${side} payments yet` : 'Nothing matches'}</div>
              {items.length === 0 || !query ? 'When you send or receive money, it shows up here.' : 'Try a different search.'}
            </div>
          ) : groups.map(g => (
            <section key={g.key} aria-label={g.label} style={{ marginBottom: 14 }}>
              <h2 style={{ margin: '8px 2px 10px', fontSize: 13, fontWeight: 500, color: C.t2 }}>{g.label}</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {g.rows.map(i => <TransactionRow key={i.id} C={C} compact fmt={fmt} equiv={equiv} item={i} onClick={() => setSelected(i)} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
      {downloadOpen && <ActivityDownload C={C} items={items} onClose={() => setDownloadOpen(false)} />}
      {selected && <TxDetailSheet C={C} item={selected} fmt={fmt} equiv={equiv} ownAddress={ownAddress} onClose={() => setSelected(null)} />}
    </div>
  )
}
