import { useEffect, useState } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { money, orderRef, type ChainOrder } from '../../lib/escrow'
import { fetchCaseStatus, type CaseStatus } from '../../lib/escrow-cases'

interface Props {
  C: NanTheme
  orders: ChainOrder[]
  loading: boolean
  error: string
  reload: () => void
}

const when = (s: number) => new Date(s * 1000).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** What each side has told NAN so far. The full messages, photos and contacts are in the admin dashboard, under Disputes. */
function CaseLine({ C, id }: { C: NanTheme; id: string }) {
  const [info, setInfo] = useState<CaseStatus | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    fetchCaseStatus(id).then(i => { if (live) setInfo(i) }).catch(() => { if (live) setInfo(null) })
    return () => { live = false }
  }, [id])
  if (info === undefined) return null
  if (info === null) return <div style={{ marginTop: 8, fontSize: 12.5, color: C.t3 }}>Could not check for messages.</div>
  const buyer = info.buyerStatements, seller = info.sellerStatements
  return (
    <div style={{ marginTop: 8, fontSize: 12.5, color: C.t2, lineHeight: 1.5 }}>
      {buyer + seller === 0 ? 'No messages yet. Ask the buyer and seller what happened before you rule.' : `Messages received: buyer ${buyer}, seller ${seller}. Read them in the admin dashboard, Disputes tab.`}
      {info.publicNote && <div style={{ color: C.t3 }}>Your note: {info.publicNote}</div>}
    </div>
  )
}

/** Only the escrow owner sees this: orders a buyer has disputed, with a ruling for each. Rulings cannot be undone. */
export function DisputesTab({ C, orders, loading, error, reload }: Props) {
  const { busy, error: txError, act } = useEscrow()
  const [working, setWorking] = useState<string | null>(null)
  const disputed = orders.filter(o => o.state === 'disputed')

  const rule = async (o: ChainOrder, fn: 'resolveDisputeToMerchant' | 'resolveDisputeToBuyer') => {
    const toSeller = fn === 'resolveDisputeToMerchant'
    const msg = toSeller
      ? `Pay $${money(o.amount - o.fee)} to the seller ${shortName(o.merchant)} and keep the fee? This cannot be undone.`
      : `Refund $${money(o.amount)} to the buyer ${shortName(o.buyer)}? This cannot be undone.`
    if (!window.confirm(msg)) return
    setWorking(o.id.toString())
    try { if (await act(fn, o.id)) reload() } finally { setWorking(null) }
  }
  const btn = (primary: boolean) => ({ flex: 1, height: 42, minHeight: 0, borderRadius: 21, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, background: primary ? C.blue : C.surf2, color: primary ? '#fff' : C.text, opacity: busy ? 0.6 : 1 }) as const

  return (
    <section aria-label="Disputes">
      <p style={{ margin: '0 4px 10px', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>You are the escrow owner. Review each dispute, then pay the seller or refund the buyer. If you do nothing, the buyer can claim a refund after 15 days.</p>
      {error && <div role="alert" style={{ ...cardBox(C), fontSize: 13, color: C.red, marginBottom: 10 }}>{error}</div>}
      {txError && <div role="alert" style={{ ...cardBox(C), fontSize: 13, color: C.red, marginBottom: 10 }}>{txError}</div>}
      {loading && disputed.length === 0 && !error && <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Loading disputes…</div>}
      {!loading && !error && disputed.length === 0 && <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>No open disputes in the latest orders.</div>}
      {disputed.map(o => (
        <div key={o.id.toString()} style={{ ...cardBox(C), padding: 16, marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: C.text }}>Order {orderRef(o.id)}</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: C.text, fontVariantNumeric: 'tabular-nums' }}>${money(o.amount)}</div>
          </div>
          <div style={{ marginTop: 2, fontSize: 12.5, color: C.t3 }}>Buyer {shortName(o.buyer)} · Seller {shortName(o.merchant)} · {when(o.createdAt)}</div>
          <CaseLine C={C} id={o.id.toString()} />
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button disabled={busy} onClick={() => { void rule(o, 'resolveDisputeToMerchant') }} style={btn(true)}>{working === o.id.toString() && busy ? 'Waiting…' : 'Pay seller'}</button>
            <button disabled={busy} onClick={() => { void rule(o, 'resolveDisputeToBuyer') }} style={btn(false)}>Refund buyer</button>
          </div>
        </div>
      ))}
    </section>
  )
}
