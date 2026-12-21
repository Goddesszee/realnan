/**
 * ProximAddMoney - pay naira into a one-time Nigerian bank account, the USDC lands in the NAN wallet.
 * Proxim runs the bank side; this screen creates the order, shows the account to pay and follows the order
 * until it is paid or expires.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount } from 'wagmi'
import { toast } from 'sonner'
import { AlertTriangle, Check, Copy, Loader2 } from 'lucide-react'
import { payerAddress } from '../../lib/ramp-fund'
import {
  createOnrampOrder, fetchOnrampOrder, isFinalOnramp, OnrampError, recallOnramp, rememberOnramp,
  type ProximOnrampOrder, type ProximOnrampStatus,
} from '../../lib/proxim-onramp'

const F = "'Inter', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const SURF = 'var(--nan-surface)', SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'
const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })

const primary = (disabled?: boolean): React.CSSProperties => ({
  width: '100%', height: 50, borderRadius: 14, border: 'none', background: BLUE, color: '#fff', fontSize: 15, fontWeight: 700, fontFamily: F,
  opacity: disabled ? 0.45 : 1, cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
})

function Line({ k, v, mono, copy }: { k: string; v: string; mono?: boolean; copy?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '8px 0', fontSize: 14 }}>
      <span style={{ color: T2 }}>{k}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: TEXT, fontWeight: 600, fontFamily: mono ? MONO : F, textAlign: 'right' }}>
        {v}
        {copy && (
          <button aria-label={`Copy ${k}`} onClick={() => { navigator.clipboard.writeText(v).then(() => toast.success('Copied'), () => toast.error('Could not copy')) }}
            style={{ border: 'none', background: 'transparent', color: BLUE, cursor: 'pointer', padding: 4, display: 'flex' }}><Copy size={16} /></button>
        )}
      </span>
    </div>
  )
}

export function ProximAddMoney({ amountNgn, limits }: { amountNgn: number; limits: ProximOnrampStatus }) {
  const { address: wagmiAddress } = useAccount()
  const [order, setOrder] = useState<ProximOnrampOrder | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toasted = useRef(false)

  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in yet */ }

  // Pick up an order that was still open before a refresh.
  useEffect(() => {
    if (!address) return
    const id = recallOnramp(address)
    if (!id) return
    let live = true
    void fetchOnrampOrder(id, address).then(o => { if (live) setOrder(o) }).catch(() => rememberOnramp(address, null))
    return () => { live = false }
  }, [address])

  // Follow an open order every 6 seconds.
  const openId = order && !isFinalOnramp(order.phase) ? order.id : null
  useEffect(() => {
    if (!openId || !address) return
    const t = setInterval(() => { void fetchOnrampOrder(openId, address).then(setOrder).catch(() => { /* keep the last known state */ }) }, 6000)
    return () => clearInterval(t)
  }, [openId, address])

  useEffect(() => {
    if (order?.phase === 'paid' && !toasted.current) { toasted.current = true; toast.success('Your USDC has arrived') }
  }, [order?.phase])

  const start = useCallback(async () => {
    setError(''); setBusy(true)
    try {
      const o = await createOnrampOrder(address, Math.round(amountNgn))
      toasted.current = false
      rememberOnramp(address, o.id)
      setOrder(o)
    } catch (e) {
      setError(e instanceof OnrampError ? e.message : 'Something went wrong. Please try again.')
    }
    setBusy(false)
  }, [address, amountNgn])

  const reset = () => { rememberOnramp(address, null); setOrder(null); setError('') }

  if (order) {
    const done = order.phase !== 'awaiting_payment'
    return (
      <div style={{ fontFamily: F }}>
        <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 14, padding: 16, marginBottom: 14 }}>
          {order.phase === 'awaiting_payment' && (<>
            <div style={{ fontSize: 14, color: T2, lineHeight: 1.55, marginBottom: 8 }}>
              Send exactly <b style={{ color: TEXT }}>₦{fmt(order.amountNgn, 0)}</b> to this account from any bank app or OPay. The account works for this one payment only.
            </div>
            <Line k="Bank" v={order.bankName} />
            <Line k="Account number" v={order.accountNumber} mono copy />
            <Line k="Account name" v={order.accountName} />
            <Line k="Amount" v={`₦${fmt(order.amountNgn, 0)}`} />
            <Line k="You get about" v={`${fmt(order.estimatedUsdc)} USDC`} />
            {order.expiresAt && <div style={{ fontSize: 12, color: T3, marginTop: 6 }}>Pay before {new Date(order.expiresAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}.</div>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontSize: 13, color: T2 }}>
              <Loader2 size={15} className="spin" style={{ animation: 'spin 1s linear infinite' }} /> Waiting for your payment. This page updates by itself.
            </div>
          </>)}
          {order.phase === 'paid' && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: GREEN }}>
              <Check size={20} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: 14, lineHeight: 1.55 }}>
                <b>Payment received.</b>
                <div style={{ color: T2 }}>{order.amountUsdc ? `${fmt(order.amountUsdc)} USDC` : 'Your USDC'} is on its way to your NAN wallet. Your balance updates shortly.</div>
              </div>
            </div>
          )}
          {(order.phase === 'expired' || order.phase === 'failed') && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: RED }}>
              <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: 14, lineHeight: 1.55 }}>
                <b>{order.phase === 'expired' ? 'This account has expired.' : 'This transfer did not go through.'}</b>
                <div style={{ color: T2 }}>{order.phase === 'expired' ? 'If you already sent the money, contact support with the account number above. Otherwise start again.' : 'If money left your bank, contact support with the account number above.'}</div>
              </div>
            </div>
          )}
          {order.sandbox && <div style={{ fontSize: 12, color: T3, marginTop: 10 }}>Test mode: no real money moves.</div>}
        </div>
        {done && <button onClick={reset} style={primary()}>{order.phase === 'paid' ? 'Add more' : 'Start again'}</button>}
      </div>
    )
  }

  const tooSmall = amountNgn < limits.minNgn
  const tooLarge = amountNgn > limits.maxNgn
  return (
    <div style={{ fontFamily: F }}>
      {error && (
        <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: RED, fontSize: 13, lineHeight: 1.5, marginBottom: 14 }}>
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{error}</span>
        </div>
      )}
      {amountNgn > 0 && (tooSmall || tooLarge) && (
        <div style={{ fontSize: 13, color: T2, marginBottom: 12, background: SURF2, borderRadius: 10, padding: '8px 12px' }}>
          {tooSmall ? `The smallest amount is ₦${fmt(limits.minNgn, 0)}.` : `The largest amount for one transfer is ₦${fmt(limits.maxNgn, 0)}.`}
        </div>
      )}
      {!address && <div style={{ fontSize: 13, color: T2, marginBottom: 12 }}>Sign in to add money to your wallet.</div>}
      <button onClick={() => void start()} disabled={busy || !address || !amountNgn || tooSmall || tooLarge} style={primary(busy || !address || !amountNgn || tooSmall || tooLarge)}>
        {busy ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> Getting your account...</> : 'Get bank account details'}
      </button>
    </div>
  )
}
