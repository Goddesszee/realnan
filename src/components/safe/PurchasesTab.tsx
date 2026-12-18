import { useMemo } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { cardBox } from '../home/shared'
import { escrowEnabled, readBook } from '../../lib/escrow'
import { OrderCard } from './OrderCard'

/** Buyer side: the protected purchases made from this device, each read live from the chain. */
export function PurchasesTab({ C, address, version }: { C: NanTheme; address?: string; version: number }) {
  // `version` changes after a new payment so the list re-reads the saved book.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const book = useMemo(() => (address ? readBook(address) : []), [address, version])
  if (!address) return <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Sign in or connect a wallet to see your protected purchases.</div>
  if (book.length === 0) {
    return (
      <div style={{ ...cardBox(C), textAlign: 'center', padding: '28px 16px' }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text, marginBottom: 4 }}>No protected purchases yet</div>
        <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5 }}>When you pay a seller through a protected link, the order shows up here until you confirm it.</div>
      </div>
    )
  }
  if (!escrowEnabled) return <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Protected payments are not switched on yet.</div>
  return <>{book.map(b => <OrderCard key={b.id} C={C} id={BigInt(b.id)} note={b.note} me={address} />)}</>
}
