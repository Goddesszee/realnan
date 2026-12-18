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
import { ShopTab } from '../safe/ShopTab'
import { useEscrowOrders, useIsEscrowOwner } from '../../hooks/useEscrowOrders'
import '../home/home.css'

type Tab = 'sell' | 'shop' | 'buy' | 'disputes'
const PENDING_KEY = 'nan_safe_pending'

/** Sell safely: payments held in escrow until the buyer confirms. */
export function SafeSalePage() {
  const C = useNanTheme()
  const goBack = useGoBack('safe-sale')
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  const address = wagmiAddress ?? auth?.circleWalletAddress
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
  const disputeCount = orders.filter(o => o.state === 'disputed').length

  const tabBtn = (t: Tab, label: string) => (
    <button role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ flex: 1, height: 38, minHeight: 0, borderRadius: 10, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, background: tab === t ? C.surf : 'transparent', color: tab === t ? C.text : C.t2, boxShadow: tab === t ? '0 1px 2px rgba(16,24,40,0.1)' : 'none' }}>{label}</button>
  )

  return (
    <div className="nan-home" style={{ fontFamily: F, maxWidth: 560, margin: '0 auto', paddingBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <button onClick={goBack} aria-label="Back" style={{ width: 36, height: 36, minHeight: 0, borderRadius: 10, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><ArrowLeft size={16} /></button>
        <div>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: C.text }}>Sell safely</h1>
          <div style={{ fontSize: 12, color: C.t3, marginTop: 1 }}>Payments held until the buyer is happy</div>
        </div>
      </div>

      {!escrowEnabled && (
        <div role="status" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 14, background: C.blueDim, color: C.text, fontSize: 13.5, lineHeight: 1.5 }}>
          Safe payments are being set up and are not live yet. You can look around, but no payment can be made until they are switched on.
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

      <div role="tablist" aria-label="Sell safely" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 12, background: C.surf2, marginBottom: 12 }}>
        {tabBtn('sell', 'Sell')}
        {tabBtn('shop', 'Shop')}
        {tabBtn('buy', 'My purchases')}
        {isOwner && tabBtn('disputes', disputeCount > 0 ? `Disputes (${disputeCount})` : 'Disputes')}
      </div>

      {tab === 'sell' && <SellTab C={C} address={address} orders={orders} loading={loading} error={error} reload={reload} />}
      {tab === 'shop' && <ShopTab C={C} address={address} />}
      {tab === 'buy' && <PurchasesTab C={C} address={address} version={version} orders={orders} loading={loading} error={error} reload={reload} />}
      {tab === 'disputes' && isOwner && <DisputesTab C={C} orders={orders} loading={loading} error={error} reload={reload} />}
    </div>
  )
}
