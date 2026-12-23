import { useMemo } from 'react'
import { ShieldCheck, ShoppingBag } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { escrowEnabled, readBook, type ChainOrder } from '../../lib/escrow'
import { OrderCard, OrderLookup } from './OrderCard'
import { EmptyState, SkeletonCards } from './kit'

interface Props {
  C: NanTheme
  address?: string
  /** Changes after a new payment so the saved notes are read again. */
  version: number
  orders: ChainOrder[]
  loading: boolean
  error: string
  reload: () => void
}

const PROTECTION = [
  'Your payment is held in escrow, not sent to the seller.',
  'Cancel for a full refund within 1 hour, or report a problem any time before the seller is paid.',
  'Tap I got my item once you have it. The seller is then paid.',
]

/**
 * Buyer side: every protected purchase this wallet has made, read from the chain so it shows on any device.
 * Notes typed on this device are added where they exist; older orders saved here but outside the recent list still show.
 */
export function PurchasesTab({ C, address, version, orders, loading, error, reload }: Props) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const book = useMemo(() => (address ? readBook(address) : []), [address, version])
  if (!address) return <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Sign in or connect a wallet to see your protected purchases.</div>
  if (!escrowEnabled) return <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Protected payments are not switched on yet.</div>

  const notes = new Map(book.map(b => [b.id, b.note]))
  const mine = orders.filter(o => o.buyer.toLowerCase() === address.toLowerCase())
  const seen = new Set(mine.map(o => o.id.toString()))
  const older = book.filter(b => !seen.has(b.id) && !orders.some(o => o.id.toString() === b.id))
  const empty = mine.length === 0 && older.length === 0

  return (
    <>
      <div style={{ ...cardBox(C), padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 12, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={19} /></span>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: C.text }}>Buyer protection</h2>
        </div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: C.t2, lineHeight: 1.65 }}>{PROTECTION.map(t => <li key={t}>{t}</li>)}</ul>
      </div>

      {error && <div role="alert" style={{ ...cardBox(C), fontSize: 13.5, color: C.red }}>{error} <button onClick={reload} style={{ border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600, padding: 0, minHeight: 0 }}>Retry</button></div>}
      {loading && empty && !error && <SkeletonCards C={C} />}
      {!loading && !error && empty && (
        <div style={cardBox(C)}>
          <EmptyState C={C} icon={<ShoppingBag size={24} />} title="No protected purchases yet" body="When you pay a seller through a protected link, the order shows up here until you confirm it." />
        </div>
      )}
      {!empty && <h2 style={{ margin: '20px 4px 12px', fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>Your purchases</h2>}
      {mine.map(o => <OrderCard key={o.id.toString()} C={C} id={o.id} note={notes.get(o.id.toString())} me={address} initial={o} onChanged={reload} />)}
      {older.map(b => <OrderCard key={b.id} C={C} id={BigInt(b.id)} note={b.note} me={address} onChanged={reload} />)}
      <OrderLookup C={C} address={address} />
    </>
  )
}
