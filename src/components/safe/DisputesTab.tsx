import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { escrowEnabled, money, orderRef, type ChainOrder } from '../../lib/escrow'
import { fetchCaseStatus, type CaseStatus } from '../../lib/escrow-cases'
import { fmtDate, orderStatus, roleOf } from '../../lib/escrow-ui'
import { OrderDetails } from './OrderDetails'
import { ReportProblemSheet } from './ReportProblemSheet'
import { EmptyState, SkeletonCards, StatusPill } from './kit'

interface Props {
  C: NanTheme
  address?: string
  /** True for the escrow owner, who rules on disputes. */
  isOwner: boolean
  orders: ChainOrder[]
  loading: boolean
  error: string
  reload: () => void
}

/** Where a dispute stands, from what NAN has recorded for the order. */
function caseLabel(info: CaseStatus | null | undefined): { label: string; tone: 'red' | 'amber' | 'green' | 'grey' } {
  if (info === undefined) return { label: 'Checking…', tone: 'grey' }
  if (info?.status === 'closed') return { label: 'Resolved by NAN', tone: 'green' }
  if (info?.exists) return { label: 'Under review', tone: 'amber' }
  return { label: 'Open', tone: 'red' }
}

/** One dispute as seen by the buyer or seller. */
function DisputeCard({ C, order, me, reload }: { C: NanTheme; order: ChainOrder; me: string; reload: () => void }) {
  const id = order.id.toString()
  const [info, setInfo] = useState<CaseStatus | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const load = useCallback(() => { fetchCaseStatus(id).then(setInfo).catch(() => setInfo(null)) }, [id])
  useEffect(() => { load() }, [load])

  const role = roleOf(order, me)
  const side = role === 'seller' ? 'seller' : 'buyer'
  const sent = info ? (side === 'seller' ? info.sellerStatements : info.buyerStatements) : 0
  const st = caseLabel(info)
  const status = orderStatus(order, role)

  const notices = (
    <>
      {info?.publicNote && <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: C.blueDim, fontSize: 13, color: C.text, lineHeight: 1.5 }}><strong>Note from NAN:</strong> {info.publicNote}</div>}
      {info === null && <div style={{ marginTop: 10, fontSize: 12.5, color: C.t3 }}>Could not check for updates right now.</div>}
      {info && <div style={{ marginTop: 10, fontSize: 12.5, color: C.t3, lineHeight: 1.5 }}>{sent > 0 ? `Your message${sent > 1 ? 's' : ''} and evidence ${sent > 1 ? 'were' : 'was'} sent to NAN.` : 'You have not sent NAN any message or evidence yet.'}</div>}
    </>
  )
  const actions = info && sent === 0 ? (
    <button onClick={() => setSheet(true)} style={{ width: '100%', height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14.5, fontWeight: 600, cursor: 'pointer' }}>{side === 'seller' ? 'Add your side and evidence' : 'Tell us what went wrong'}</button>
  ) : null

  return (
    <article style={{ ...cardBox(C), padding: 16, marginBottom: 12 }} aria-label={`Dispute for order ${orderRef(order.id)}`}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.isDark ? 'rgba(239,68,68,0.14)' : 'rgba(239,68,68,0.09)', color: C.red, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldAlert size={21} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
            <span style={{ fontSize: 15.5, fontWeight: 600, color: C.text }}>Dispute · {orderRef(order.id)}</span>
            <span style={{ fontSize: 15.5, fontWeight: 700, color: C.text, fontVariantNumeric: 'tabular-nums' }}>${money(order.amount)}</span>
          </div>
          <div style={{ marginTop: 2, fontSize: 12.5, color: C.t3 }}>{role === 'seller' ? `Buyer ${shortName(order.buyer)}` : `Seller ${shortName(order.merchant)}`} · Order date {fmtDate(order.createdAt)}</div>
        </div>
      </div>
      <div style={{ marginTop: 12 }}><StatusPill C={C} label={st.label} tone={st.tone} /></div>
      <div style={{ marginTop: 10, fontSize: 13, color: C.t2, lineHeight: 1.5 }}>The money stays held while NAN reviews this order.</div>
      {notices}
      {actions && <div style={{ marginTop: 14 }}>{actions}</div>}
      <button onClick={() => setOpen(true)} style={{ marginTop: 12, width: '100%', minHeight: 44, padding: 0, border: 'none', borderTop: `1px solid ${C.bdr}`, background: 'none', color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, cursor: 'pointer' }}>View dispute details <ChevronRight size={16} /></button>
      {open && <OrderDetails C={C} order={order} role={role} status={status} onClose={() => setOpen(false)} notices={notices} actions={actions} />}
      {sheet && <ReportProblemSheet C={C} orderId={id} side={side} wallet={me} onClose={() => { setSheet(false); load() }} onSent={() => { setSheet(false); load(); reload() }} />}
    </article>
  )
}

/** Buyers and sellers see their own disputes. The escrow owner also gets every open dispute to rule on. */
export function DisputesTab({ C, address, isOwner, orders, loading, error, reload }: Props) {
  const { busy, error: txError, act } = useEscrow()
  const [working, setWorking] = useState<string | null>(null)
  const disputed = orders.filter(o => o.state === 'disputed')
  const me = address?.toLowerCase() ?? ''
  const mine = disputed.filter(o => o.buyer.toLowerCase() === me || o.merchant.toLowerCase() === me)
  const toRule = isOwner ? disputed : []

  const rule = async (o: ChainOrder, fn: 'resolveDisputeToMerchant' | 'resolveDisputeToBuyer') => {
    const toSeller = fn === 'resolveDisputeToMerchant'
    const msg = toSeller
      ? `Pay $${money(o.amount - o.fee)} to the seller ${shortName(o.merchant)} and keep the fee? This cannot be undone.`
      : `Refund $${money(o.amount)} to the buyer ${shortName(o.buyer)}? This cannot be undone.`
    if (!window.confirm(msg)) return
    setWorking(o.id.toString())
    try { if (await act(fn, o.id)) reload() } finally { setWorking(null) }
  }
  const btn = (primary: boolean) => ({ flex: '1 1 140px', height: 46, minHeight: 0, borderRadius: 23, border: 'none', fontFamily: F, fontSize: 14.5, fontWeight: 600, cursor: busy ? 'default' : 'pointer', background: primary ? C.blue : C.surf2, color: primary ? '#fff' : C.text, opacity: busy ? 0.6 : 1 }) as const

  if (!escrowEnabled) return <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Protected payments are not switched on yet.</div>
  if (!address) return <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Sign in or connect a wallet to see your disputes.</div>

  return (
    <section aria-label="Disputes">
      <div style={{ ...cardBox(C), padding: 16, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 13, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={20} /></span>
        <p style={{ margin: 0, fontSize: 13.5, color: C.t2, lineHeight: 1.55 }}>If something goes wrong, report it on the order. The money stays held while NAN reviews, then goes to the right person. If there is no decision, the buyer can claim a refund after 15 days.</p>
      </div>

      {error && <div role="alert" style={{ ...cardBox(C), fontSize: 13.5, color: C.red }}>{error} <button onClick={reload} style={{ border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600, padding: 0, minHeight: 0 }}>Retry</button></div>}
      {txError && <div role="alert" style={{ ...cardBox(C), fontSize: 13.5, color: C.red }}>{txError}</div>}
      {loading && disputed.length === 0 && !error && <SkeletonCards C={C} />}

      {!loading && !error && mine.length === 0 && toRule.length === 0 && (
        <div style={cardBox(C)}>
          <EmptyState C={C} icon={<ShieldCheck size={24} />} title="No disputes" body="You have no open disputes in your latest orders. If you report a problem on a purchase, it shows up here." />
        </div>
      )}

      {mine.length > 0 && <h2 style={{ margin: '20px 4px 12px', fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: C.text }}>Your disputes</h2>}
      {mine.map(o => <DisputeCard key={o.id.toString()} C={C} order={o} me={address} reload={reload} />)}

      {toRule.length > 0 && (
        <>
          <h2 style={{ margin: '20px 4px 6px', fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: C.text }}>For your review</h2>
          <p style={{ margin: '0 4px 12px', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>You are the escrow owner. Read the messages in the admin dashboard, then pay the seller or refund the buyer. Rulings cannot be undone.</p>
          {toRule.map(o => (
            <article key={o.id.toString()} style={{ ...cardBox(C), padding: 16, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 15.5, fontWeight: 600, color: C.text }}>Order {orderRef(o.id)}</span>
                <span style={{ fontSize: 15.5, fontWeight: 700, color: C.text, fontVariantNumeric: 'tabular-nums' }}>${money(o.amount)}</span>
              </div>
              <div style={{ marginTop: 2, fontSize: 12.5, color: C.t3 }}>Buyer {shortName(o.buyer)} · Seller {shortName(o.merchant)} · {fmtDate(o.createdAt)}</div>
              <CaseLine C={C} id={o.id.toString()} />
              <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                <button disabled={busy} onClick={() => { void rule(o, 'resolveDisputeToMerchant') }} style={btn(true)}>{working === o.id.toString() && busy ? 'Waiting…' : 'Pay seller'}</button>
                <button disabled={busy} onClick={() => { void rule(o, 'resolveDisputeToBuyer') }} style={btn(false)}>Refund buyer</button>
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  )
}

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
