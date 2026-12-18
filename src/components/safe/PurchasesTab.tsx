import { useMemo } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { escrowEnabled, readBook, type ChainOrder } from '../../lib/escrow'
import { OrderCard, OrderLookup } from './OrderCard'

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

  return (
    <>
      {error && <div role="alert" style={{ ...cardBox(C), fontSize: 13, color: C.red, marginBottom: 10 }}>{error} <button onClick={reload} style={{ border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13, fontWeight: 600, padding: 0, minHeight: 0 }}>Retry</button></div>}
      {loading && mine.length === 0 && older.length === 0 && !error && <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Loading your purchases…</div>}
      {!loading && !error && mine.length === 0 && older.length === 0 && (
        <div style={{ ...cardBox(C), textAlign: 'center', padding: '28px 16px' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: C.text, marginBottom: 4 }}>No protected purchases yet</div>
          <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5 }}>When you pay a seller through a protected link, the order shows up here until you confirm it.</div>
        </div>
      )}
      {mine.map(o => <OrderCard key={o.id.toString()} C={C} id={o.id} note={notes.get(o.id.toString())} me={address} initial={o} onChanged={reload} />)}
      {older.map(b => <OrderCard key={b.id} C={C} id={BigInt(b.id)} note={b.note} me={address} onChanged={reload} />)}
      <OrderLookup C={C} address={address} />
    </>
  )
}
