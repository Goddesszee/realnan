import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, Package, Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { escrowEnabled, money, orderActions, orderRef, parseOrderRef, readOrder, type ChainOrder } from '../../lib/escrow'
import { fetchCaseStatus, type CaseStatus } from '../../lib/escrow-cases'
import { fmtDate, orderStatus, roleOf } from '../../lib/escrow-ui'
import { ReportProblemSheet } from './ReportProblemSheet'
import { OrderDetails } from './OrderDetails'
import { SellerBadge } from './SellerBadge'
import { StatusPill, Spin } from './kit'

/**
 * One order as a card, with only the actions allowed right now and a "View order details" page.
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
  const [open, setOpen] = useState(false)
  const disputed = order?.state === 'disputed'
  const loadCase = useCallback(() => { fetchCaseStatus(id.toString()).then(setCaseInfo).catch(() => setCaseInfo(null)) }, [id])
  useEffect(() => { if (disputed) loadCase() }, [disputed, loadCase])

  if (order === undefined) return <div style={{ ...cardBox(C), color: C.t2, fontSize: 14, display: 'flex', alignItems: 'center', gap: 10 }}><Spin /> Loading order {orderRef(id)}…</div>
  if (order === null) return <div style={{ ...cardBox(C), color: C.t2, fontSize: 14 }}>Order {orderRef(id)} was not found.</div>

  const role = roleOf(order, me)
  const a = orderActions(order, me)
  const isSeller = order.merchant.toLowerCase() === me.toLowerCase() && order.buyer.toLowerCase() !== me.toLowerCase()
  const status = orderStatus(order, role)
  const refresh = () => { if (hasInitial) onChanged?.(); else load() }
  const run = async (fn: Parameters<typeof act>[0]) => { if (await act(fn, id)) refresh() }
  const btn = (primary: boolean, danger = false) => ({ flex: '1 1 140px', height: 46, minHeight: 0, borderRadius: 23, border: 'none', fontFamily: F, fontSize: 14.5, fontWeight: 600, cursor: busy ? 'default' : 'pointer', background: primary ? C.blue : C.surf2, color: primary ? '#fff' : danger ? C.red : C.text, opacity: busy ? 0.6 : 1 }) as const
  // Putting the order on hold is an onchain step. If the message fails to send afterwards, the retry skips it.
  const putOnHold = async () => {
    const fresh = await readOrder(id).catch(() => null)
    if (fresh && fresh.state !== 'held') return true
    const ok = await act('disputeOrder', id)
    if (ok) refresh()
    return Boolean(ok)
  }

  const notices = (
    <>
      {order.state === 'disputed' && caseInfo?.publicNote && (
        <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: C.blueDim, fontSize: 13, color: C.text, lineHeight: 1.5 }}><strong>Note from NAN:</strong> {caseInfo.publicNote}</div>
      )}
      {order.state === 'disputed' && !isSeller && !a.refund && <div style={{ marginTop: 10, fontSize: 12.5, color: C.t3, lineHeight: 1.5 }}>You can claim a refund from {fmtDate(a.refundAt)} if there is no decision by then.</div>}
      {order.state === 'disputed' && caseInfo && !isSeller && caseInfo.buyerStatements > 0 && <div style={{ marginTop: 6, fontSize: 12.5, color: C.t3 }}>NAN has your message and will contact you.</div>}
      {order.state === 'disputed' && caseInfo && isSeller && caseInfo.sellerStatements > 0 && <div style={{ marginTop: 6, fontSize: 12.5, color: C.t3 }}>NAN has your message and may contact you.</div>}
      {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: C.red }}>{error}</div>}
    </>
  )

  const buttons: { key: string; node: JSX.Element }[] = []
  if (escrowEnabled) {
    if (a.confirm) buttons.push({ key: 'confirm', node: <button disabled={busy} onClick={() => { void run('confirmOrder') }} style={btn(true)}>{busy ? 'Waiting…' : 'I got my item'}</button> })
    if (a.release) buttons.push({ key: 'release', node: <button disabled={busy} onClick={() => { void run('releaseAfterTimeout') }} style={btn(true)}>{role === 'seller' ? 'Release my payment' : 'Pay the seller now'}</button> })
    if (a.refund) buttons.push({ key: 'refund', node: <button disabled={busy} onClick={() => { void run('claimRefundAfterDisputeTimeout') }} style={btn(true)}>Claim refund</button> })
    if (a.dispute) buttons.push({ key: 'dispute', node: <button disabled={busy} onClick={() => setSheet('report')} style={btn(false, true)}>Report a problem</button> })
    if (a.cancel) buttons.push({ key: 'cancel', node: <button disabled={busy} onClick={() => { void run('cancelOrder') }} style={btn(false)}>Cancel and refund</button> })
    if (order.state === 'disputed' && caseInfo && !isSeller && caseInfo.buyerStatements === 0) buttons.push({ key: 'buyer', node: <button onClick={() => setSheet('buyer')} style={btn(true)}>Tell us what went wrong</button> })
    if (order.state === 'disputed' && caseInfo && isSeller && caseInfo.sellerStatements === 0) buttons.push({ key: 'seller', node: <button onClick={() => setSheet('seller')} style={btn(true)}>Add your side</button> })
  }
  const actions = buttons.length > 0 ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{buttons.map(b => <span key={b.key} style={{ display: 'contents' }}>{b.node}</span>)}</div> : null
  const other = isSeller ? `Buyer ${shortName(order.buyer)}` : `Seller ${shortName(order.merchant)}`

  return (
    <article style={{ ...cardBox(C), padding: 16, marginBottom: 12 }} aria-label={`Order ${orderRef(id)}`}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Package size={21} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
            <span style={{ fontSize: 15.5, fontWeight: 600, color: C.text, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note || `Order ${orderRef(id)}`}</span>
            <span style={{ fontSize: 15.5, fontWeight: 700, color: C.text, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>${money(order.amount)}</span>
          </div>
          <div style={{ marginTop: 2, fontSize: 12.5, color: C.t3 }}>{orderRef(id)} · {fmtDate(order.createdAt)}</div>
          <div style={{ marginTop: 1, fontSize: 12.5, color: C.t3 }}>{other}</div>
        </div>
      </div>
      <div style={{ marginTop: 12 }}><StatusPill C={C} label={status.label} tone={status.tone} /></div>
      {status.next && <div style={{ marginTop: 10, fontSize: 13, color: C.t2, lineHeight: 1.5 }}>{status.next}</div>}
      {order.state === 'held' && isSeller && !a.release && <div style={{ marginTop: 4, fontSize: 12.5, color: C.t3 }}>You receive ${money(order.amount - order.fee)} after the {money(order.fee)} fee.</div>}
      {notices}
      {actions && <div style={{ marginTop: 14 }}>{actions}</div>}
      <button onClick={() => setOpen(true)} style={{ marginTop: 12, width: '100%', minHeight: 44, padding: 0, border: 'none', borderTop: `1px solid ${C.bdr}`, background: 'none', color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, cursor: 'pointer' }}>
        View order details <ChevronRight size={16} />
      </button>

      {open && (
        <OrderDetails
          C={C} order={order} note={note} role={role} status={status} onClose={() => setOpen(false)}
          notices={notices} actions={actions}
          party={role === 'buyer' ? <SellerBadge C={C} merchant={order.merchant} /> : undefined}
        />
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
    </article>
  )
}

/** Find an order by its number, for example one a buyer shared with the seller. */
export function OrderLookup({ C, address }: { C: NanTheme; address?: string }) {
  const [value, setValue] = useState('')
  const [id, setId] = useState<bigint | null>(null)
  const parsed = parseOrderRef(value)
  const valid = parsed !== null
  return (
    <section style={{ ...cardBox(C), padding: 20, marginTop: 12 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700, color: C.text }}>Find an order</h2>
      <p style={{ margin: '0 0 14px', fontSize: 13.5, color: C.t2, lineHeight: 1.5 }}>Look up any order by its reference (like NAN-000012), including older ones that are not in your list.</p>
      <form onSubmit={e => { e.preventDefault(); if (parsed !== null) setId(BigInt(parsed)) }} style={{ display: 'flex', gap: 8 }}>
        <input value={value} onChange={e => { setValue(e.target.value.replace(/[^0-9a-zA-Z# -]/g, '')); setId(null) }} placeholder="e.g. NAN-000012" aria-label="Order number" style={{ flex: 1, minWidth: 0, height: 48, padding: '0 16px', borderRadius: 14, border: '1px solid transparent', background: C.isDark ? C.surf2 : 'rgba(22,119,255,0.06)', color: C.text, fontFamily: F, fontSize: 16, outline: 'none' }} />
        <button type="submit" disabled={!valid} style={{ height: 48, minHeight: 0, padding: '0 18px', borderRadius: 24, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, opacity: valid ? 1 : 0.45, display: 'flex', alignItems: 'center', gap: 6 }}><Search size={16} /> Find</button>
      </form>
      {id !== null && address && escrowEnabled && <div style={{ marginTop: 14 }}><OrderCard C={C} id={id} me={address} /></div>}
      {id !== null && !escrowEnabled && <div style={{ marginTop: 12, fontSize: 13, color: C.t2 }}>Protected payments are not switched on yet.</div>}
    </section>
  )
}
