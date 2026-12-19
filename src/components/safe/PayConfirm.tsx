import { useState } from 'react'
import { ShieldCheck, CreditCard, ChevronDown, ChevronUp, Landmark } from 'lucide-react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { useAppStore } from '../../store/appStore'
import { InlineAuthPicker } from '../InlineAuthPicker'
import { OnrampCardPanel } from '../pages/OnrampCardPanel'
import { formatLocal, useFxRate } from '../../lib/display-currency'
import { escrowEnabled, type SaleLink } from '../../lib/escrow'

/** A buyer opened a payment link: show what they are paying for and take the payment, held safely until they confirm. */
export function PayConfirm({ C, sale, onPaid, onDismiss }: { C: NanTheme; sale: SaleLink; onPaid: (orderId: string) => void; onDismiss?: () => void }) {
  const { address, busy, error, pay } = useEscrow()
  const setAuth = useAppStore(s => s.setAuth)
  const perUsd = useFxRate('NGN')
  const [cardOpen, setCardOpen] = useState(false)
  const [bankSoon, setBankSoon] = useState(false)
  const usd = Number(sale.a)
  const usdText = usd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // Naira first: the seller's own naira price when they set one, otherwise today's rate.
  const naira = sale.n ? `₦${Math.round(sale.n).toLocaleString('en')}` : perUsd ? formatLocal(usd, 'NGN', perUsd) : ''

  const go = async () => {
    const id = await pay(sale.m, sale.a, sale.d)
    if (id !== undefined) onPaid(id.toString())
  }

  return (
    <section aria-label="Pay safely" style={{ ...cardBox(C), padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span style={{ width: 36, height: 36, borderRadius: 12, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={19} /></span>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text }}>Pay safely</div>
      </div>
      <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, fontVariantNumeric: 'tabular-nums' }}>{naira || `$${usdText}`}</div>
      {naira && <div style={{ marginTop: 2, fontSize: 13, color: C.t3 }}>About ${usdText} (USDC, a digital dollar)</div>}
      <div style={{ marginTop: 6, fontSize: 14, color: C.t2 }}>{sale.d || 'Item'} · from {shortName(sale.m)}</div>
      {sale.x && <div style={{ marginTop: 8, fontSize: 13.5, color: C.text, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{sale.x}</div>}
      {sale.v && <div style={{ marginTop: 6, fontSize: 13, color: C.t2, lineHeight: 1.5, overflowWrap: 'anywhere' }}><strong style={{ color: C.text, fontWeight: 600 }}>Delivery:</strong> {sale.v}</div>}

      <ol style={{ margin: '14px 0', padding: '12px 14px 12px 30px', borderRadius: 12, background: C.surf2, fontSize: 13, lineHeight: 1.6, color: C.t2 }}>
        <li>You pay. The money is held safely and the seller can't touch it yet.</li>
        <li>The seller gives you the item.</li>
        <li>You tap <strong style={{ color: C.text }}>I got my item</strong> and the seller is paid.</li>
      </ol>
      <p style={{ margin: '0 0 14px', fontSize: 12.5, lineHeight: 1.5, color: C.t3 }}>
        Something wrong? You can cancel for a full refund in the first hour, or report a problem any time before the seller is paid. If you do nothing, the seller is paid after 3 days.
      </p>

      {error && <div role="alert" style={{ marginBottom: 10, fontSize: 13, color: C.red }}>{error}</div>}
      {!escrowEnabled ? (
        <div style={{ fontSize: 13, color: C.t2 }}>Safe payments are not switched on yet, so nothing was charged.</div>
      ) : !address ? (
        <InlineAuthPicker
          dark={false}
          onCircleSuccess={(walletAddress, userToken, email, encryptionKey) => {
            const existing = useAppStore.getState().auth
            setAuth({ ...existing, email, sessionToken: userToken, userToken, encryptionKey: encryptionKey ?? existing?.encryptionKey, walletAddress, walletId: existing?.walletId ?? walletAddress, circleWalletAddress: walletAddress, circleWalletId: existing?.circleWalletId ?? walletAddress })
          }}
        />
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            {onDismiss && <button onClick={onDismiss} disabled={busy} style={{ height: 46, minHeight: 0, padding: '0 16px', borderRadius: 23, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 15, fontWeight: 600 }}>Not now</button>}
            <button onClick={() => { void go() }} disabled={busy} style={{ flex: 1, height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, opacity: busy ? 0.7 : 1 }}>
              {busy ? 'Waiting for confirmation…' : `Pay ${naira || `$${usdText}`} safely`}
            </button>
          </div>
          <button onClick={() => setCardOpen(o => !o)} aria-expanded={cardOpen} style={{ marginTop: 12, width: '100%', minHeight: 0, height: 40, padding: 0, border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <CreditCard size={16} /> Need money in your wallet? Add it with your card {cardOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {cardOpen && (
            <div style={{ marginTop: 8 }}>
              <OnrampCardPanel toAddress={address} amount={usd} recipientLabel="your NAN wallet" />
              <div style={{ marginTop: 8, fontSize: 12, color: C.t3, lineHeight: 1.5 }}>The money goes to your own wallet first. Come back here and tap Pay when it arrives.</div>
            </div>
          )}
        </>
      )}

      {escrowEnabled && (
        <div style={{ marginTop: 12 }}>
          <button
            onClick={() => { setBankSoon(true); toast.info('Naira bank transfer is coming soon') }}
            aria-describedby={bankSoon ? 'bank-soon' : undefined}
            style={{ width: '100%', minHeight: 0, height: 46, borderRadius: 23, border: `1px solid ${C.bdr2}`, background: C.surf, color: C.text, fontFamily: F, fontSize: 14.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            <Landmark size={17} /> Pay with naira bank transfer
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: C.blueDim, color: C.blue }}>Soon</span>
          </button>
          {bankSoon && <div id="bank-soon" role="status" style={{ marginTop: 8, fontSize: 13, color: C.t2, lineHeight: 1.5, textAlign: 'center' }}>Naira bank transfer is coming soon. For now, pay with your NAN wallet or add money with your card.</div>}
        </div>
      )}
    </section>
  )
}
