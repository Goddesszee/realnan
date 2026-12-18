import { useCallback, useEffect, useState } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { escrowEnabled, money, orderActions, readOrder, type ChainOrder, type OrderState } from '../../lib/escrow'

const LABEL: Record<OrderState, string> = { none: 'Not found', held: 'Held in escrow', released: 'Paid to seller', disputed: 'In dispute', refunded: 'Refunded' }
const when = (s: number) => new Date(s * 1000).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** One order, read live from the chain, with only the actions that are allowed right now. */
export function OrderCard({ C, id, note, me }: { C: NanTheme; id: bigint; note?: string; me: string }) {
  const { busy, error, act } = useEscrow()
  const [order, setOrder] = useState<ChainOrder | null | undefined>(undefined)

  const load = useCallback(() => { readOrder(id).then(setOrder).catch(() => setOrder(null)) }, [id])
  useEffect(() => { load() }, [load])

  if (order === undefined) return <div style={{ ...cardBox(C), color: C.t2, fontSize: 14 }}>Loading order {id.toString()}…</div>
  if (order === null) return <div style={{ ...cardBox(C), color: C.t2, fontSize: 14 }}>Order {id.toString()} was not found.</div>

  const a = orderActions(order, me)
  const run = async (fn: Parameters<typeof act>[0]) => { if (await act(fn, id)) load() }
  const btn = (primary: boolean, danger = false) => ({ flex: 1, height: 42, minHeight: 0, borderRadius: 21, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, background: primary ? C.blue : C.surf2, color: primary ? '#fff' : danger ? C.red : C.text, opacity: busy ? 0.6 : 1 }) as const

  return (
    <div style={{ ...cardBox(C), padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note || `Order ${id.toString()}`}</div>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>${money(order.amount)}</div>
      </div>
      <div style={{ marginTop: 2, fontSize: 13, color: C.t2 }}>Order {id.toString()} · {LABEL[order.state]}</div>
      <div style={{ marginTop: 2, fontSize: 12.5, color: C.t3 }}>Seller {shortName(order.merchant)} · {when(order.createdAt)}</div>

      {order.state === 'held' && !a.release && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>Paid out automatically on {when(a.releaseAt)} unless disputed.</div>}
      {order.state === 'disputed' && !a.refund && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>NAN reviews disputes. A refund can be claimed from {when(a.refundAt)} if there is no ruling.</div>}
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: C.red }}>{error}</div>}

      {escrowEnabled && (a.confirm || a.release || a.refund) && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {a.confirm && <button disabled={busy} onClick={() => { void run('confirmOrder') }} style={btn(true)}>I got it, release</button>}
          {a.release && <button disabled={busy} onClick={() => { void run('releaseAfterTimeout') }} style={btn(true)}>Release funds</button>}
          {a.refund && <button disabled={busy} onClick={() => { void run('claimRefundAfterDisputeTimeout') }} style={btn(true)}>Claim refund</button>}
          {a.dispute && <button disabled={busy} onClick={() => { void run('disputeOrder') }} style={btn(false, true)}>Dispute</button>}
          {a.cancel && <button disabled={busy} onClick={() => { void run('cancelOrder') }} style={btn(false)}>Cancel</button>}
        </div>
      )}
      {escrowEnabled && !a.confirm && !a.release && !a.refund && order.state === 'held' && a.dispute && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button disabled={busy} onClick={() => { void run('disputeOrder') }} style={btn(false, true)}>Dispute</button>
        </div>
      )}
    </div>
  )
}

/** Find an order by its number, for example one a buyer shared with the seller. */
export function OrderLookup({ C, address }: { C: NanTheme; address?: string }) {
  const [value, setValue] = useState('')
  const [id, setId] = useState<bigint | null>(null)
  const valid = /^\d{1,12}$/.test(value.trim())
  return (
    <section style={{ ...cardBox(C), padding: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 600, color: C.text }}>Find an order</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>Enter the order number the buyer sends you. Funds can be released to you 3 days after payment if the buyer has not disputed.</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={value} onChange={e => { setValue(e.target.value.replace(/\D/g, '')); setId(null) }} inputMode="numeric" placeholder="Order number" aria-label="Order number" style={{ flex: 1, minWidth: 0, height: 46, padding: '0 14px', borderRadius: 12, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 16, outline: 'none' }} />
        <button disabled={!valid} onClick={() => setId(BigInt(value.trim()))} style={{ height: 46, minHeight: 0, padding: '0 18px', borderRadius: 23, border: 'none', background: valid ? C.blue : C.surf2, color: valid ? '#fff' : C.t3, fontFamily: F, fontSize: 15, fontWeight: 600 }}>Find</button>
      </div>
      {id !== null && address && escrowEnabled && <div style={{ marginTop: 12 }}><OrderCard C={C} id={id} me={address} /></div>}
      {id !== null && !escrowEnabled && <div style={{ marginTop: 12, fontSize: 13, color: C.t2 }}>Protected payments are not switched on yet.</div>}
    </section>
  )
}
