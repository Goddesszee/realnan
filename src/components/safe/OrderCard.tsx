import { useCallback, useEffect, useState } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { escrowEnabled, money, orderActions, orderRef, parseOrderRef, readOrder, type ChainOrder, type OrderState } from '../../lib/escrow'
import { fetchCaseStatus, type CaseStatus } from '../../lib/escrow-cases'
import { ReportProblemSheet } from './ReportProblemSheet'

const LABEL: Record<OrderState, string> = { none: 'Not found', held: 'Held safely', released: 'Paid to seller', disputed: 'Problem reported', refunded: 'Refunded' }
const when = (s: number) => new Date(s * 1000).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/**
 * One order, with only the actions that are allowed right now.
 * Pass `initial` when a list already read it; the card re-reads it from the chain after any action.
 */
export function OrderCard({ C, id, note, me, initial, onChanged }: { C: NanTheme; id: bigint; note?: string; me: string; initial?: ChainOrder; onChanged?: () => void }) {
  const { busy, error, act } = useEscrow()
  // A list passes `initial` and refreshes it after actions; a lone card reads its own order.
  const [fetched, setFetched] = useState<ChainOrder | null | undefined>(undefined)
  const order = initial ?? fetched

  const load = useCallback(() => { readOrder(id).then(setFetched).catch(() => setFetched(null)) }, [id])
  const hasInitial = !!initial
  useEffect(() => { if (!hasInitial) load() }, [hasInitial, load])

  // Once a problem is reported, show what NAN has received and any note NAN left for both sides.
  const [sheet, setSheet] = useState<'report' | 'buyer' | 'seller' | null>(null)
  const [caseInfo, setCaseInfo] = useState<CaseStatus | null>(null)
  const disputed = order?.state === 'disputed'
  const loadCase = useCallback(() => { fetchCaseStatus(id.toString()).then(setCaseInfo).catch(() => setCaseInfo(null)) }, [id])
  useEffect(() => { if (disputed) loadCase() }, [disputed, loadCase])

  if (order === undefined) return <div style={{ ...cardBox(C), color: C.t2, fontSize: 14 }}>Loading order {orderRef(id)}…</div>
  if (order === null) return <div style={{ ...cardBox(C), color: C.t2, fontSize: 14 }}>Order {orderRef(id)} was not found.</div>

  const a = orderActions(order, me)
  const isSeller = order.merchant.toLowerCase() === me.toLowerCase() && order.buyer.toLowerCase() !== me.toLowerCase()
  const run = async (fn: Parameters<typeof act>[0]) => { if (await act(fn, id)) { if (hasInitial) onChanged?.(); else load() } }
  const btn = (primary: boolean, danger = false) => ({ flex: 1, height: 42, minHeight: 0, borderRadius: 21, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, background: primary ? C.blue : C.surf2, color: primary ? '#fff' : danger ? C.red : C.text, opacity: busy ? 0.6 : 1 }) as const
  const payout = money(order.amount - order.fee)
  const refresh = () => { if (hasInitial) onChanged?.(); else load() }
  // Putting the order on hold is an onchain step. If the message fails to send afterwards, the retry skips it.
  const putOnHold = async () => {
    const fresh = await readOrder(id).catch(() => null)
    if (fresh && fresh.state !== 'held') return true
    const ok = await act('disputeOrder', id)
    if (ok) refresh()
    return Boolean(ok)
  }

  return (
    <div style={{ ...cardBox(C), padding: 16, marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note || `Order ${orderRef(id)}`}</div>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>${money(order.amount)}</div>
      </div>
      <div style={{ marginTop: 2, fontSize: 13, color: C.t2 }}>{orderRef(id)} · {LABEL[order.state]}</div>
      <div style={{ marginTop: 2, fontSize: 12.5, color: C.t3 }}>{isSeller ? `Buyer ${shortName(order.buyer)}` : `Seller ${shortName(order.merchant)}`} · {when(order.createdAt)}</div>

      {order.state === 'held' && isSeller && !a.release && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>You receive ${payout} when the buyer confirms, or automatically on {when(a.releaseAt)} unless they report a problem.</div>}
      {order.state === 'held' && !isSeller && !a.release && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>The seller is paid automatically on {when(a.releaseAt)} unless you report a problem.</div>}
      {order.state === 'disputed' && isSeller && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>The buyer reported a problem. NAN reviews it and pays out to the right person.</div>}
      {order.state === 'disputed' && !isSeller && !a.refund && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>NAN is reviewing your problem. You can claim a refund from {when(a.refundAt)} if there is no decision by then.</div>}
      {order.state === 'disputed' && caseInfo?.publicNote && (
        <div style={{ marginTop: 8, padding: '10px 12px', borderRadius: 10, background: C.blueDim, fontSize: 13, color: C.text, lineHeight: 1.5 }}><strong>Note from NAN:</strong> {caseInfo.publicNote}</div>
      )}
      {order.state === 'disputed' && caseInfo && !isSeller && caseInfo.buyerStatements > 0 && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>NAN has your message and will contact you.</div>}
      {order.state === 'disputed' && caseInfo && isSeller && caseInfo.sellerStatements > 0 && <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>NAN has your message and may contact you.</div>}
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: C.red }}>{error}</div>}

      {escrowEnabled && (a.confirm || a.release || a.refund) && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {a.confirm && <button disabled={busy} onClick={() => { void run('confirmOrder') }} style={btn(true)}>I got my item</button>}
          {a.release && <button disabled={busy} onClick={() => { void run('releaseAfterTimeout') }} style={btn(true)}>Pay the seller now</button>}
          {a.refund && <button disabled={busy} onClick={() => { void run('claimRefundAfterDisputeTimeout') }} style={btn(true)}>Claim refund</button>}
          {a.dispute && <button disabled={busy} onClick={() => setSheet('report')} style={btn(false, true)}>Report a problem</button>}
          {a.cancel && <button disabled={busy} onClick={() => { void run('cancelOrder') }} style={btn(false)}>Cancel and refund</button>}
        </div>
      )}
      {escrowEnabled && !a.confirm && !a.release && !a.refund && order.state === 'held' && a.dispute && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button disabled={busy} onClick={() => setSheet('report')} style={btn(false, true)}>Report a problem</button>
        </div>
      )}
      {escrowEnabled && order.state === 'disputed' && caseInfo && !isSeller && caseInfo.buyerStatements === 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={() => setSheet('buyer')} style={btn(true)}>Tell us what went wrong</button>
        </div>
      )}
      {escrowEnabled && order.state === 'disputed' && caseInfo && isSeller && caseInfo.sellerStatements === 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={() => setSheet('seller')} style={btn(true)}>Add your side</button>
        </div>
      )}
      {sheet && (
        <ReportProblemSheet
          C={C}
          orderId={id.toString()}
          side={sheet === 'seller' ? 'seller' : 'buyer'}
          startsReport={sheet === 'report'}
          wallet={me}
          beforeSend={sheet === 'report' ? putOnHold : undefined}
          onClose={() => { setSheet(null); loadCase() }}
          onSent={() => { setSheet(null); loadCase(); refresh() }}
        />
      )}
    </div>
  )
}

/** Find an order by its number, for example one a buyer shared with the seller. */
export function OrderLookup({ C, address }: { C: NanTheme; address?: string }) {
  const [value, setValue] = useState('')
  const [id, setId] = useState<bigint | null>(null)
  const parsed = parseOrderRef(value)
  const valid = parsed !== null
  return (
    <section style={{ ...cardBox(C), padding: 16, marginTop: 12 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 600, color: C.text }}>Find an order</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>Look up any order by its reference (like NAN-000012), including older ones that are not in your list.</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={value} onChange={e => { setValue(e.target.value.replace(/[^0-9a-zA-Z# -]/g, '')); setId(null) }} placeholder="Order number, e.g. NAN-000012" aria-label="Order number" style={{ flex: 1, minWidth: 0, height: 46, padding: '0 14px', borderRadius: 12, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 16, outline: 'none' }} />
        <button disabled={!valid} onClick={() => { if (parsed !== null) setId(BigInt(parsed)) }} style={{ height: 46, minHeight: 0, padding: '0 18px', borderRadius: 23, border: 'none', background: valid ? C.blue : C.surf2, color: valid ? '#fff' : C.t3, fontFamily: F, fontSize: 15, fontWeight: 600 }}>Find</button>
      </div>
      {id !== null && address && escrowEnabled && <div style={{ marginTop: 12 }}><OrderCard C={C} id={id} me={address} /></div>}
      {id !== null && !escrowEnabled && <div style={{ marginTop: 12, fontSize: 13, color: C.t2 }}>Protected payments are not switched on yet.</div>}
    </section>
  )
}
