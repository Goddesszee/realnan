/**
 * SafeCheckoutPage: the public page a buyer opens from a "pay safely" link.
 *
 *   ?safe=<sale>   pay for an item. The money is held safely until the buyer confirms.
 *   ?order=<id>    come back to an order from any device to confirm it or report a problem.
 *
 * No NAN account is needed to open it. The buyer signs in or connects a wallet only when they pay.
 */
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { NanLogo } from '../NanLogo'
import { InlineAuthPicker } from '../InlineAuthPicker'
import { PayConfirm } from '../safe/PayConfirm'
import { SellerBadge } from '../safe/SellerBadge'
import { OrderCard } from '../safe/OrderCard'
import { usePublicPage } from '../../hooks/usePublicPage'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useEscrow } from '../../hooks/useEscrow'
import { useAppStore } from '../../store/appStore'
import { F, cardBox } from '../home/shared'
import { decodeSale, escrowEnabled, orderRef, orderUrl, parseOrderRef, readOrder, type ChainOrder } from '../../lib/escrow'
import { shareLink } from '../../lib/share-sheet'

const STATUS: Record<ChainOrder['state'], string> = {
  none: 'Not found',
  held: 'Paid. The money is held safely until the buyer confirms.',
  released: 'Done. The seller has been paid.',
  disputed: 'A problem was reported. Nαn is reviewing it.',
  refunded: 'Refunded to the buyer.',
}

function OrderStatus({ id }: { id: bigint }) {
  const [order, setOrder] = useState<ChainOrder | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    readOrder(id).then(o => { if (live) setOrder(o) }).catch(() => { if (live) setOrder(null) })
    return () => { live = false }
  }, [id])
  if (order === undefined) return <>Checking order {orderRef(id)}…</>
  if (order === null) return <>Order {orderRef(id)} was not found.</>
  return <><strong>Order {orderRef(id)}.</strong> {STATUS[order.state]}</>
}

export function SafeCheckoutPage({ safe, order }: { safe?: string; order?: string }) {
  usePublicPage()
  const C = useNanTheme()
  const { address } = useEscrow()
  const setAuth = useAppStore(s => s.setAuth)
  const sale = useMemo(() => (safe ? decodeSale(safe) : null), [safe])
  const [paidId, setPaidId] = useState('')
  const orderId = paidId || (order ? parseOrderRef(order) ?? '' : '')

  const bg = C.isDark ? C.bg : '#FFFFFF'
  const copyLink = () => { navigator.clipboard.writeText(orderUrl(orderId)).then(() => toast.success('Order link copied')).catch(() => toast.error('Could not copy the link')) }
  const shareOrder = () => { void shareLink({ title: 'My order', text: `My order reference is ${orderRef(orderId)}. Track it here:`, url: orderUrl(orderId) }) }
  const btn = { flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 } as const

  return (
    <div style={{ minHeight: '100%', height: '100%', overflowY: 'auto', background: bg, fontFamily: F, WebkitOverflowScrolling: 'touch' }}>
      <div style={{ maxWidth: 480, margin: '0 auto', padding: '20px 16px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <NanLogo height={26} />
          <span style={{ fontSize: 12.5, color: C.t3 }}>Secure checkout</span>
        </div>

        {!escrowEnabled && (
          <div role="status" style={{ ...cardBox(C), marginBottom: 12, fontSize: 13.5, color: C.t2, lineHeight: 1.5 }}>Safe payments are not switched on yet. Nothing can be charged.</div>
        )}

        {paidId && address && (
          <>
            <div role="status" style={{ ...cardBox(C), padding: 16, marginBottom: 12, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <CheckCircle2 size={22} color={C.green} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: 14, color: C.text, lineHeight: 1.5 }}>
                <strong>Payment sent.</strong> Your money is held safely. Your order reference is <strong>{orderRef(paidId)}</strong>. Keep it, it is how the seller and Nαn find your order. When you have your item, tap <strong>I got my item</strong> below to pay the seller.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <button onClick={copyLink} style={{ ...btn, background: C.surf2, color: C.text }}><Copy size={16} /> Save order link</button>
              <button onClick={shareOrder} style={{ ...btn, background: C.blue, color: '#fff' }}><Share2 size={16} /> Share</button>
            </div>
            <OrderCard C={C} id={BigInt(paidId)} me={address} />
          </>
        )}

        {!paidId && sale && <div style={{ marginBottom: 10 }}><SellerBadge C={C} merchant={sale.m} /></div>}
        {!paidId && sale && <PayConfirm C={C} sale={sale} onPaid={setPaidId} />}

        {!paidId && !sale && orderId && (
          <>
            <div style={{ ...cardBox(C), padding: 16, marginBottom: 12, fontSize: 14, color: C.text, lineHeight: 1.5 }}><OrderStatus id={BigInt(orderId)} /></div>
            {address ? (
              <OrderCard C={C} id={BigInt(orderId)} me={address} />
            ) : (
              <div style={{ ...cardBox(C), padding: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 10 }}>Sign in to confirm your item or report a problem</div>
                <InlineAuthPicker
                  dark={false}
                  onCircleSuccess={(walletAddress, userToken, email, encryptionKey) => {
                    const existing = useAppStore.getState().auth
                    setAuth({ ...existing, email, sessionToken: userToken, userToken, encryptionKey: encryptionKey ?? existing?.encryptionKey, walletAddress, walletId: existing?.walletId ?? walletAddress, circleWalletAddress: walletAddress, circleWalletId: existing?.circleWalletId ?? walletAddress })
                  }}
                />
              </div>
            )}
          </>
        )}

        {!paidId && !sale && !orderId && (
          <div style={{ ...cardBox(C), padding: 16, fontSize: 14, color: C.t2, lineHeight: 1.5 }}>This link looks incomplete. Ask the seller to send it again.</div>
        )}

        <div style={{ marginTop: 20, textAlign: 'center', fontSize: 12.5, color: C.t3, lineHeight: 1.6 }}>
          Payments are held by Nαn on Arc and released only when you confirm.
          <br />
          <a href="/" style={{ color: C.blue, fontWeight: 600, textDecoration: 'none' }}>Open the Nαn app</a>
        </div>
      </div>
    </div>
  )
}
