import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { useAccount } from 'wagmi'
import { toast } from 'sonner'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { decodeSale, escrowEnabled, orderRef, orderUrl, type SaleLink } from '../../lib/escrow'
import { F } from '../home/shared'
import { PayConfirm } from '../safe/PayConfirm'
import { SellTab } from '../safe/SellTab'
import { PurchasesTab } from '../safe/PurchasesTab'
import { DisputesTab } from '../safe/DisputesTab'
import { useEscrowIdentity } from '../../hooks/useEscrowIdentity'
import { useEscrowOrders, useIsEscrowOwner } from '../../hooks/useEscrowOrders'
import { needsAction } from '../../lib/escrow-ui'
import '../home/home.css'

type Tab = 'sell' | 'buy' | 'disputes'
const PENDING_KEY = 'nan_safe_pending'

/** Sell safely: payments held in escrow until the buyer confirms. */
export function SafeSalePage() {
  const C = useNanTheme()
  const goBack = useGoBack('safe-sale')
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  // In the business workspace the seller is the business wallet; a sale link made there pays into it, and it is the one that collects.
  const { business, wallet: bizWallet } = useEscrowIdentity()
  const address = business ? bizWallet?.address : (wagmiAddress ?? auth?.circleWalletAddress)
  const [version, setVersion] = useState(0)
  const [paid, setPaid] = useState('')
  const [sale, setSale] = useState<SaleLink | null>(() => {
    try {
      const raw = localStorage.getItem(PENDING_KEY)
      return raw ? decodeSale(raw) : null
    } catch { return null }
  })
  // Someone who opened a sale link is a buyer; everyone else came here to sell.
  const [tab, setTab] = useState<Tab>(() => (sale ? 'buy' : 'sell'))
  useEffect(() => { try { localStorage.removeItem(PENDING_KEY) } catch { /* ignore */ } }, [])
  const { orders, loading, error, reload } = useEscrowOrders()
  const isOwner = useIsEscrowOwner(address)
  const me = address?.toLowerCase() ?? ''
  const isMine = (o: { buyer: string; merchant: string }) => o.buyer.toLowerCase() === me || o.merchant.toLowerCase() === me
  // Badges only count things the person can act on, read from the chain.
  const disputeCount = orders.filter(o => o.state === 'disputed' && (isOwner || isMine(o))).length
  const purchaseCount = orders.filter(o => o.buyer.toLowerCase() === me && needsAction(o, address)).length
  const saleCount = orders.filter(o => o.merchant.toLowerCase() === me && o.buyer.toLowerCase() !== me && needsAction(o, address)).length

  const tabBtn = (t: Tab, label: string, count = 0) => (
    <button role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ flex: 1, minWidth: 0, height: 42, minHeight: 0, padding: '0 6px', borderRadius: 12, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: tab === t ? C.blue : 'transparent', color: tab === t ? '#fff' : C.t2, boxShadow: tab === t ? '0 4px 12px rgba(18,89,245,0.28)' : 'none', transition: 'background .15s, color .15s' }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      {count > 0 && <span aria-label={`${count} need attention`} style={{ minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: tab === t ? '#fff' : C.red, color: tab === t ? C.blue : '#fff', fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}>{count > 9 ? '9+' : count}</span>}
    </button>
  )
  const pageBg = C.isDark ? C.bg : '#FFFFFF'

  return (
    <div style={{ background: pageBg, margin: '-12px -16px -20px', minHeight: '100%', fontFamily: F, boxSizing: 'border-box' }}>
      {/* Blue header, the same family as Home */}
      <div style={{ padding: '10px 16px 6px', color: 'var(--nan-text)', background: 'transparent' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={goBack} aria-label="Back" style={{ width: 40, height: 40, minHeight: 0, borderRadius: 20, flexShrink: 0, background: 'var(--nan-surface)', border: 'none', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><ArrowLeft size={18} /></button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--nan-text)' }}>Sell Safely</h1>
            <div style={{ fontSize: 13, color: 'var(--nan-text2)', marginTop: 2 }}>Secure payments for buyers and sellers</div>
          </div>
        </div>
      </div>

      {/* Content sheet over the header */}
      <div className="nan-home" style={{ position: 'relative', padding: 'clamp(16px, 2.4dvh, 22px) 16px 24px', background: pageBg, maxWidth: 560 }}>
      {!escrowEnabled && (
        <div role="status" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 14, background: C.blueDim, color: C.text, fontSize: 13.5, lineHeight: 1.5 }}>
          Safe payments are not live yet.
        </div>
      )}

      {paid && (
        <div role="status" style={{ marginBottom: 12, padding: '14px', borderRadius: 14, background: C.surf, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <CheckCircle2 size={20} color={C.green} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 14, color: C.text, lineHeight: 1.5 }}>Payment sent. Your money is held safely. Your order reference is <strong>{orderRef(paid)}</strong>. Tap <strong>I got my item</strong> below once you have it. You can also <button onClick={() => { navigator.clipboard.writeText(orderUrl(paid)).then(() => toast.success('Order link copied')).catch(() => toast.error('Could not copy the link')) }} style={{ border: 'none', background: 'none', padding: 0, minHeight: 0, color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600 }}>copy your order link</button> to come back to it on any device.</div>
        </div>
      )}

      {sale && !paid && (
        <div style={{ marginBottom: 12 }}>
          <PayConfirm C={C} sale={sale} onDismiss={() => setSale(null)} onPaid={id => { setPaid(id); setSale(null); setTab('buy'); setVersion(v => v + 1); reload() }} />
        </div>
      )}

      {business && bizWallet === null && (
        <div role="status" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 14, background: C.blueDim, color: C.text, fontSize: 13.5, lineHeight: 1.5 }}>
          Create your business wallet first. Sell safely pays into it, so customers' money is protected and collected by your business.
          <button onClick={() => useAppStore.getState().setActiveView('home')} style={{ display: 'block', marginTop: 8, padding: 0, border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600 }}>Go to Home to set it up</button>
        </div>
      )}

      <div role="tablist" aria-label="Sell safely" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 16, background: C.surf, boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)', border: C.isDark ? `1px solid ${C.bdr}` : 'none', marginBottom: 16 }}>
        {tabBtn('sell', 'Sell', saleCount)}
        {tabBtn('buy', 'My Purchases', purchaseCount)}
        {tabBtn('disputes', 'Disputes', disputeCount)}
      </div>

      {tab === 'sell' && <SellTab C={C} address={address} orders={orders} loading={loading} error={error} reload={reload} />}
      {tab === 'buy' && <PurchasesTab C={C} address={address} version={version} orders={orders} loading={loading} error={error} reload={reload} />}
      {tab === 'disputes' && <DisputesTab C={C} address={address} isOwner={isOwner} orders={orders} loading={loading} error={error} reload={reload} />}
      </div>
    </div>
  )
}
