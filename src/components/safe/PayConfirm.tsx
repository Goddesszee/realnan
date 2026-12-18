import { ShieldCheck } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { useEscrow } from '../../hooks/useEscrow'
import { useAppStore } from '../../store/appStore'
import { InlineAuthPicker } from '../InlineAuthPicker'
import { escrowEnabled, type SaleLink } from '../../lib/escrow'

/** A buyer opened a protected sale link: show what they are paying for and take the payment into escrow. */
export function PayConfirm({ C, sale, onPaid, onDismiss }: { C: NanTheme; sale: SaleLink; onPaid: (orderId: string) => void; onDismiss: () => void }) {
  const { address, busy, error, pay } = useEscrow()
  const setAuth = useAppStore(s => s.setAuth)
  const amount = Number(sale.a).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const go = async () => {
    const id = await pay(sale.m, sale.a, sale.d)
    if (id !== undefined) onPaid(id.toString())
  }

  return (
    <section aria-label="Protected payment" style={{ ...cardBox(C), padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span style={{ width: 36, height: 36, borderRadius: 12, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={19} /></span>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text }}>Pay safely</div>
      </div>
      <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, fontVariantNumeric: 'tabular-nums' }}>${amount}</div>
      <div style={{ marginTop: 4, fontSize: 14, color: C.t2 }}>{sale.d || 'Item'} · to {shortName(sale.m)}</div>
      <p style={{ margin: '12px 0 14px', fontSize: 13, lineHeight: 1.5, color: C.t2 }}>
        Your money is held in escrow. The seller is paid only when you confirm you got what you paid for, or after 3 days if you do nothing. You can dispute before then.
      </p>
      {error && <div role="alert" style={{ marginBottom: 10, fontSize: 13, color: C.red }}>{error}</div>}
      {!escrowEnabled ? (
        <div style={{ fontSize: 13, color: C.t2 }}>Protected payments are not switched on yet, so nothing was charged.</div>
      ) : !address ? (
        <InlineAuthPicker
          dark={false}
          onCircleSuccess={(walletAddress, userToken, email, encryptionKey) => {
            const existing = useAppStore.getState().auth
            setAuth({ ...existing, email, sessionToken: userToken, userToken, encryptionKey: encryptionKey ?? existing?.encryptionKey, walletAddress, walletId: existing?.walletId ?? walletAddress, circleWalletAddress: walletAddress, circleWalletId: existing?.circleWalletId ?? walletAddress })
          }}
        />
      ) : (
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onDismiss} disabled={busy} style={{ height: 46, minHeight: 0, padding: '0 16px', borderRadius: 23, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 15, fontWeight: 600 }}>Not now</button>
          <button onClick={() => { void go() }} disabled={busy} style={{ flex: 1, height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, opacity: busy ? 0.7 : 1 }}>
            {busy ? 'Waiting for confirmation…' : `Pay $${amount} into escrow`}
          </button>
        </div>
      )}
    </section>
  )
}
