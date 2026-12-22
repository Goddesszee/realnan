/**
 * NairaToUsdc - add money with naira. Pay naira to a one-time bank account and Proxim sends the USDC to your own wallet on Arc.
 * Nothing is held at Proxim. The order is followed until the naira has arrived.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Btn, Card, Err, F, Line, T2, T3, TEXT, GREEN, BDR, SURF2, field, label, errText } from '../cards/ui'
import { getToken } from '../../lib/proxim-customer'
import {
  createOnrampOrder, fetchOnrampOrder, fetchOnrampStatus, isFinalOnramp, recallOnramp, rememberOnramp,
  type ProximOnrampOrder, type ProximOnrampStatus,
} from '../../lib/proxim-onramp'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
const PRESETS = [5000, 10000, 20000, 50000]

export function NairaToUsdc({ address, onPaid }: { address: string; onPaid?: () => void }) {
  const [status, setStatus] = useState<ProximOnrampStatus | null>(null)
  const [amount, setAmount] = useState('')
  const [order, setOrder] = useState<ProximOnrampOrder | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const paidRef = useRef(false)

  useEffect(() => { let on = true; void fetchOnrampStatus().then(s => { if (on) setStatus(s) }); return () => { on = false } }, [])

  // An order that was open before a refresh comes back with its bank details.
  useEffect(() => {
    const id = recallOnramp(address)
    if (!id) return
    let on = true
    void fetchOnrampOrder(id, address).then(o => { if (on) setOrder(o) }).catch(() => rememberOnramp(address, null))
    return () => { on = false }
  }, [address])

  // Follow the order until the naira arrives.
  const open = !!order && !isFinalOnramp(order.phase)
  useEffect(() => {
    if (!order || !open) return
    const id = setInterval(() => {
      void fetchOnrampOrder(order.id, address).then(o => {
        setOrder(o)
        if (isFinalOnramp(o.phase)) { rememberOnramp(address, null); if (o.phase === 'paid' && !paidRef.current) { paidRef.current = true; onPaid?.() } }
      }).catch(() => undefined)
    }, 5000)
    return () => clearInterval(id)
  }, [order, open, address, onPaid])

  const n = Number(amount) || 0
  const min = status?.minNgn ?? 1000, max = status?.maxNgn ?? 500_000
  const est = status?.rate && n > 0 ? n / status.rate : 0
  const bad = n > 0 && (n < min || n > max) ? (n < min ? `The smallest amount is ₦${fmt(min, 0)}.` : `The largest amount for one transfer is ₦${fmt(max, 0)}.`) : ''

  const create = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const o = await createOnrampOrder(address, Math.round(n))
      paidRef.current = false
      rememberOnramp(address, o.id)
      setOrder(o)
    } catch (e) { setError(errText(e, 'Could not start the transfer. Please try again.')) }
    setBusy(false)
  }, [address, n])

  const reset = () => { rememberOnramp(address, null); setOrder(null); setAmount(''); setError('') }

  if (status && !status.configured) return null
  // The one-time transfer belongs to the person's NAN account, so the account has to exist first.
  if (!getToken(address)) return <Card><div style={{ fontFamily: F, fontSize: 14, color: T2, lineHeight: 1.5 }}>Finish setting up your account below (payments PIN first) to add money with naira and receive USDC.</div></Card>

  if (order) {
    const paid = order.phase === 'paid', dead = order.phase === 'expired' || order.phase === 'failed'
    return (
      <Card>
        <div style={{ textAlign: 'center', padding: '4px 0 12px' }}>
          <div style={{ width: 52, height: 52, borderRadius: 26, margin: '0 auto 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: paid ? 'rgba(16,185,129,0.12)' : dead ? 'rgba(239,68,68,0.10)' : 'rgba(22,119,255,0.10)' }}>
            {paid ? <Check size={26} color={GREEN} /> : open ? <Loader2 size={24} color="var(--nan-blue)" style={{ animation: 'spin 1s linear infinite' }} /> : null}
          </div>
          <div style={{ fontFamily: F, fontSize: 18, fontWeight: 700, color: TEXT }}>
            {paid ? `${order.amountUsdc ? `$${fmt(order.amountUsdc)}` : 'Your USDC'} is in your wallet` : dead ? (order.phase === 'expired' ? 'This transfer expired' : 'This transfer failed') : `Pay ₦${fmt(order.amountNgn, 0)}`}
          </div>
          <div style={{ fontFamily: F, fontSize: 13.5, color: T2, marginTop: 4 }}>
            {paid ? 'Your naira arrived and the USDC was sent to your wallet on Arc.' : dead ? 'If you already paid, contact support with the order number below.' : 'Send exactly this amount to the account below. The USDC arrives in your wallet on Arc.'}
          </div>
        </div>
        {open && (
          <div style={{ borderTop: `1px solid ${BDR}`, paddingTop: 6 }}>
            <Line k="Bank" v={order.bankName} />
            <Line k="Account number" v={order.accountNumber} mono copy />
            <Line k="Account name" v={order.accountName} />
            <Line k="Amount" v={`₦${fmt(order.amountNgn, 0)}`} />
            {order.estimatedUsdc > 0 && <Line k="You receive" v={`about $${fmt(order.estimatedUsdc)} USDC`} />}
            {order.expiresAt && <Line k="Pay before" v={new Date(order.expiresAt).toLocaleString('en', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })} />}
          </div>
        )}
        {!open && <Line k="Order number" v={order.id} mono copy />}
        <div style={{ marginTop: 12 }}><Btn ghost={open} onClick={reset}>{open ? 'Cancel and start again' : 'Add more money'}</Btn></div>
      </Card>
    )
  }

  return (
    <Card>
      <div style={label}>Add naira, receive USDC</div>
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))} inputMode="numeric" placeholder="Amount in naira" aria-label="Amount in naira" style={{ ...field, fontSize: 22, fontWeight: 700, minHeight: 54 }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0 4px' }}>
        {PRESETS.map(p => (
          <button key={p} onClick={() => setAmount(String(p))} style={{ height: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${BDR}`, background: SURF2, color: T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>₦{fmt(p, 0)}</button>
        ))}
      </div>
      {est > 0 && !bad && <div style={{ fontFamily: F, fontSize: 14, color: T2, marginTop: 8 }}>You receive about <b style={{ color: TEXT }}>${fmt(est)}</b> USDC in your wallet on Arc{status?.rate ? <span style={{ color: T3 }}> · $1 ≈ ₦{fmt(status.rate, 0)}</span> : null}</div>}
      {bad && <div style={{ fontFamily: F, fontSize: 13, color: '#EF4444', marginTop: 8 }}>{bad}</div>}
      {error && <div style={{ marginTop: 10 }}><Err text={error} /></div>}
      <div style={{ marginTop: 12 }}><Btn onClick={() => void create()} disabled={busy || !(n >= min) || n > max}>{busy ? 'Getting bank details…' : 'Get bank details'}</Btn></div>
    </Card>
  )
}
