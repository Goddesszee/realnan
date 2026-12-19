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
import { useEscrowOrders, useIsEscrowOwner } from '../../hooks/useEscrowOrders'
import '../home/home.css'

type Tab = 'sell' | 'buy' | 'disputes'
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
    <button role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ flex: 1, minWidth: 0, height: 38, minHeight: 0, padding: '0 6px', borderRadius: 12, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', background: tab === t ? C.blue : 'transparent', color: tab === t ? '#fff' : C.t2, transition: 'background .15s, color .15s' }}>{label}</button>
  )
  const pageBg = C.isDark ? C.bg : '#F1F4F9'

  return (
    <div style={{ background: pageBg, margin: '-6px -16px -20px', minHeight: '100%', fontFamily: F, boxSizing: 'border-box' }}>
      {/* Blue header, the same family as Home */}
      <div style={{ padding: '10px 16px clamp(40px, 5.5dvh, 52px)', color: '#fff', background: 'radial-gradient(120% 90% at 88% -10%, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 55%), linear-gradient(165deg, #1677FF 0%, #0B5BE0 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={goBack} aria-label="Back" style={{ width: 40, height: 40, minHeight: 0, borderRadius: 20, flexShrink: 0, background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><ArrowLeft size={18} /></button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: '#fff' }}>Sell safely</h1>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 2 }}>Payments held until the buyer is happy</div>
          </div>
        </div>
      </div>

      {/* Content sheet over the header */}
      <div className="nan-home" style={{ position: 'relative', marginTop: -24, padding: 'clamp(16px, 2.4dvh, 22px) 16px 24px', background: pageBg, borderRadius: '28px 28px 0 0', maxWidth: 560 }}>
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

      <div role="tablist" aria-label="Sell safely" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 16, background: C.surf, boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)', border: C.isDark ? `1px solid ${C.bdr}` : 'none', marginBottom: 16 }}>
        {tabBtn('sell', 'Sell')}
        {tabBtn('buy', 'My purchases')}
        {isOwner && tabBtn('disputes', disputeCount > 0 ? `Disputes (${disputeCount})` : 'Disputes')}
      </div>

      {tab === 'sell' && <SellTab C={C} address={address} orders={orders} loading={loading} error={error} reload={reload} />}
      {tab === 'buy' && <PurchasesTab C={C} address={address} version={version} orders={orders} loading={loading} error={error} reload={reload} />}
      {tab === 'disputes' && isOwner && <DisputesTab C={C} orders={orders} loading={loading} error={error} reload={reload} />}
      </div>
    </div>
  )
}
