/**
 * NairaToUsdc - add money with naira. Pay naira to a one-time bank account and Proxim sends the USDC to your own wallet on Arc.
 * Nothing is held at Proxim. The order is followed every couple of seconds, and the success screen shows the moment either Proxim
 * says it is paid or the USDC shows up in your wallet, whichever happens first.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'
import { Btn, Card, Err, F, Line, T2, T3, TEXT, GREEN, BDR, SURF2, field, label, errText } from '../cards/ui'
import { SuccessSplash } from '../ui/SuccessSplash'
import { getToken } from '../../lib/proxim-customer'
import { nairaFeeNgn } from '../../lib/nan-fees'
import type { ReceiptData } from '../../lib/receipt'
import { ARC_USDC } from '../../lib/ramp-fund'
import {
  createOnrampOrder, fetchOnrampOrder, fetchOnrampStatus, isFinalOnramp, recallOnramp, rememberOnramp,
  type ProximOnrampOrder, type ProximOnrampStatus,
} from '../../lib/proxim-onramp'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
const PRESETS = [5000, 10000, 20000, 50000]
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

export function NairaToUsdc({ address, onPaid, onActive }: { address: string; onPaid?: () => void; /** Tells the screen around it whether an order is open, so it can hide everything else. */ onActive?: (open: boolean) => void }) {
  const [status, setStatus] = useState<ProximOnrampStatus | null>(null)
  const [amount, setAmount] = useState('')
  const [order, setOrder] = useState<ProximOnrampOrder | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** Set once the money has arrived: what the splash shows. */
  const [arrived, setArrived] = useState<{ usdc: number; ngn: number; rate: number; id: string; at: number } | null>(null)
  const paidRef = useRef(false)
  const [checking, setChecking] = useState(false)
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const baseRef = useRef<number | null>(null)

  useEffect(() => { let on = true; void fetchOnrampStatus().then(s => { if (on) setStatus(s) }); return () => { on = false } }, [])

  // An order that was open before a refresh comes back with its bank details.
  useEffect(() => {
    const id = recallOnramp(address)
    if (!id) return
    let on = true
    void fetchOnrampOrder(id, address).then(o => { if (on) setOrder(o) }).catch(() => rememberOnramp(address, null))
    return () => { on = false }
  }, [address])

  const open = !!order && !isFinalOnramp(order.phase)
  useEffect(() => { onActive?.(!!order) }, [order, onActive])

  const finish = useCallback((o: ProximOnrampOrder, usdc: number) => {
    if (paidRef.current) return
    paidRef.current = true
    rememberOnramp(address, null)
    setArrived({ usdc, ngn: o.amountNgn, rate: o.rate, id: o.id, at: Date.now() })
    onPaid?.()
  }, [address, onPaid])

  // Ask Proxim where the order stands every 2 seconds while it is open.
  useEffect(() => {
    if (!order || !open) return
    const id = setInterval(() => {
      void fetchOnrampOrder(order.id, address).then(o => {
        setOrder(o)
        if (o.phase === 'paid') finish(o, o.amountUsdc ?? o.estimatedUsdc)
        else if (isFinalOnramp(o.phase)) rememberOnramp(address, null)
      }).catch(() => undefined)
    }, 2000)
    return () => clearInterval(id)
  }, [order, open, address, finish])

  // Watch the wallet too: the USDC showing up is the surest sign it worked, and it can come before Proxim updates the order.
  const { data: rawUsdc } = useReadContract({
    address: ARC_USDC, abi: erc20Abi, functionName: 'balanceOf', args: [address as `0x${string}`], chainId: 5042,
    query: { enabled: open && /^0x[0-9a-fA-F]{40}$/.test(address), refetchInterval: 2000 },
  })
  useEffect(() => {
    if (!open || !order || rawUsdc === undefined) return
    const now = Number(rawUsdc) / 1e6
    if (baseRef.current === null) { baseRef.current = now; return }
    const gained = now - baseRef.current
    // Most of what was promised has arrived (a little less is normal: Proxim's fee).
    if (gained > 0 && gained >= Math.max(0.05, (order.estimatedUsdc || 0) * 0.5)) finish(order, gained)
  }, [rawUsdc, open, order, finish])

  const n = Number(amount) || 0
  const min = status?.minNgn ?? 1000, max = status?.maxNgn ?? 500_000
  const est = status?.rate && n > 0 ? n / status.rate : 0
  const bad = n > 0 && (n < min || n > max) ? (n < min ? `The smallest amount is ₦${fmt(min, 0)}.` : `The largest amount for one transfer is ₦${fmt(max, 0)}.`) : ''

  const create = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const o = await createOnrampOrder(address, Math.round(n))
      paidRef.current = false
      baseRef.current = rawUsdc !== undefined ? Number(rawUsdc) / 1e6 : null
      rememberOnramp(address, o.id)
      setOrder(o)
    } catch (e) { setError(errText(e, 'Could not start the transfer. Please try again.')) }
    setBusy(false)
  }, [address, n, rawUsdc])

  const checkNow = useCallback(async () => {
    if (!order || checking) return
    setChecking(true)
    try {
      const o = await fetchOnrampOrder(order.id, address)
      setOrder(o); setCheckedAt(new Date())
      if (o.phase === 'paid') finish(o, o.amountUsdc ?? o.estimatedUsdc)
      else if (o.checkFailed) toast.error('Could not check right now. Try again in a moment.')
      else toast.message(`Status: ${(o.partnerStatus ?? 'waiting for your payment').replace(/_/g, ' ').toLowerCase()}. It has not received your naira yet.`)
    } catch { toast.error('Could not check right now. Try again in a moment.') }
    setChecking(false)
  }, [order, address, finish, checking])

  const reset = () => { rememberOnramp(address, null); baseRef.current = null; setOrder(null); setArrived(null); setAmount(''); setError('') }

  if (status && !status.configured) return null
  // The one-time transfer belongs to the person's NAN account, so the account has to exist first.
  if (!getToken(address)) return <Card><div style={{ fontFamily: F, fontSize: 14, color: T2, lineHeight: 1.5 }}>Create your payments PIN first.</div></Card>

  if (arrived) {
    const fee = nairaFeeNgn(arrived.ngn)
    const when = new Date(arrived.at).toLocaleString('en', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    const rows: Array<[string, string]> = [
      ['You paid', `₦${fmt(arrived.ngn, 0)}`],
      ...(fee > 0 ? [['Nαn fee', `₦${fmt(fee, 0)}`] as [string, string]] : []),
      ...(arrived.rate ? [['Rate', `$1 ≈ ₦${fmt(arrived.rate, 0)}`] as [string, string]] : []),
      ['You received', `$${fmt(arrived.usdc)} USDC`],
      ['Sent to', short(address)],
      ['Date', when],
      ['Reference', arrived.id.length > 18 ? `${arrived.id.slice(0, 8)}…${arrived.id.slice(-6)}` : arrived.id],
    ]
    const receipt: ReceiptData = {
      amount: fmt(arrived.usdc), sign: '+', token: 'USDC', description: 'Deposit from naira bank transfer', status: 'completed',
      timestamp: arrived.at, chain: 'Arc', id: arrived.id,
      rows: [
        { label: 'Date', value: when },
        { label: 'Type', value: 'Naira deposit' },
        { label: 'You paid', value: `₦${fmt(arrived.ngn, 0)}` },
        ...(fee > 0 ? [{ label: 'Nαn fee', value: `₦${fmt(fee, 0)}` }] : []),
        ...(arrived.rate ? [{ label: 'Rate', value: `$1 ≈ ₦${fmt(arrived.rate, 0)}` }] : []),
        { label: 'You received', value: `${fmt(arrived.usdc)} USDC` },
        { label: 'Sent to', value: short(address), mono: true },
        { label: 'Reference', value: arrived.id.length > 18 ? `${arrived.id.slice(0, 8)}…${arrived.id.slice(-6)}` : arrived.id, mono: true },
      ],
    }
    return (
      <SuccessSplash
        title="Deposit successful" detail="Your USDC is in your wallet."
        rows={rows} receipt={receipt} to={short(address)} toLabel="Deposited to"
        onDone={reset} doneLabel="Done"
      />
    )
  }

  if (order) {
    const dead = order.phase === 'expired' || order.phase === 'failed'
    const processing = order.phase === 'processing'
    return (
      <Card>
        <div style={{ textAlign: 'center', padding: '4px 0 12px' }}>
          <div style={{ width: 52, height: 52, borderRadius: 26, margin: '0 auto 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: processing ? 'rgba(16,185,129,0.12)' : dead ? 'rgba(239,68,68,0.10)' : 'rgba(18,89,245,0.10)' }}>
            {processing ? <Check size={26} color={GREEN} /> : open ? <Loader2 size={24} color="var(--nan-blue)" style={{ animation: 'spin 1s linear infinite' }} /> : null}
          </div>
          <div style={{ fontFamily: F, fontSize: 18, fontWeight: 600, color: TEXT }}>
            {processing ? 'Naira received' : dead ? (order.phase === 'expired' ? 'This transfer expired' : 'This transfer failed') : `Pay ₦${fmt(order.amountNgn, 0)}`}
          </div>
          <div style={{ fontFamily: F, fontSize: 13.5, color: T2, marginTop: 4 }}>
            {processing ? 'Sending your USDC…' : dead ? 'Already paid? Contact support with the order number.' : 'Send exactly this amount to the account below.'}
          </div>
          {!processing && !dead && (
            <div role="note" style={{ margin: '12px 0 0', padding: '10px 12px', borderRadius: 12, background: 'rgba(37,99,235,0.08)', fontFamily: F, fontSize: 13, color: TEXT, lineHeight: 1.45, textAlign: 'left' }}>
              {order.requiredSenderName
                ? <>Pay from a bank account in <b>your own name</b>: <b>{order.requiredSenderName}</b>. A transfer from another name can be rejected.</>
                : <>Pay from a bank account in <b>your own name</b>. A transfer from another name can be rejected.</>}
            </div>
          )}
          {order.phase === 'failed' && (
            <div style={{ margin: '12px 0 0', padding: '10px 12px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', fontFamily: F, fontSize: 13, color: TEXT, lineHeight: 1.45, textAlign: 'left' }}>
              {order.partnerReason ? <>{order.partnerReason}. </> : null}
              This usually happens when the naira comes from a bank account in another name{order.requiredSenderName ? <> (it must be <b>{order.requiredSenderName}</b>)</> : null}, or the amount sent is not exactly ₦{fmt(order.amountNgn, 0)}. {order.partnerStatus ? <span style={{ color: T3 }}>Status: {order.partnerStatus.replace(/_/g, ' ').toLowerCase()}.</span> : null}
            </div>
          )}
        </div>
        {open && !processing && (
          <div style={{ borderTop: `1px solid ${BDR}`, paddingTop: 6 }}>
            <Line k="Bank" v={order.bankName} />
            <Line k="Account number" v={order.accountNumber} mono copy />
            <Line k="Account name" v={order.accountName} />
            <Line k="Amount" v={`₦${fmt(order.amountNgn, 0)}`} />
            {order.estimatedUsdc > 0 && <Line k="You receive" v={`about $${fmt(order.estimatedUsdc)} USDC`} />}
            {order.expiresAt && <Line k="Pay before" v={new Date(order.expiresAt).toLocaleString('en', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })} />}
          </div>
        )}
        {open && !processing && (
          <div style={{ marginTop: 10, fontFamily: F, fontSize: 12.5, color: order.checkFailed ? '#EF4444' : T3 }}>
            {order.checkFailed ? 'We could not check just now. Retrying every few seconds.' : `Status: ${order.partnerStatus ? order.partnerStatus.replace(/_/g, ' ').toLowerCase() : 'waiting for your payment'}.${checkedAt ? ` Checked ${checkedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.` : ''}`}
          </div>
        )}
        {open && <div style={{ marginTop: 10 }}><Btn ghost onClick={() => void checkNow()} disabled={checking}>{checking ? 'Checking…' : 'Check now'}</Btn></div>}
        {open && !processing && <Line k="Order number" v={order.id} mono copy />}
        {!open && <Line k="Order number" v={order.id} mono copy />}
        {!processing && <div style={{ marginTop: 12 }}><Btn ghost={open} onClick={reset}>{open ? 'Cancel and start again' : 'Add more money'}</Btn></div>}
      </Card>
    )
  }

  return (
    <Card>
      <div style={label}>Amount to add</div>
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 9))} inputMode="numeric" placeholder="Amount in naira" aria-label="Amount in naira" style={{ ...field, fontSize: 22, fontWeight: 600, minHeight: 54 }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0 4px' }}>
        {PRESETS.map(p => (
          <button key={p} onClick={() => setAmount(String(p))} style={{ height: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${BDR}`, background: SURF2, color: T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>₦{fmt(p, 0)}</button>
        ))}
      </div>
      {est > 0 && !bad && (
        <div style={{ fontFamily: F, fontSize: 14, color: T2, marginTop: 8 }}>
          You receive about <b style={{ color: TEXT }}>${fmt(Math.max(0, n - nairaFeeNgn(n)) / (status?.rate || 1))}</b> USDC in your wallet on Arc{status?.rate ? <span style={{ color: T3 }}> · $1 ≈ ₦{fmt(status.rate, 0)}</span> : null}
        </div>
      )}
      {bad && <div style={{ fontFamily: F, fontSize: 13, color: '#EF4444', marginTop: 8 }}>{bad}</div>}
      {error && <div style={{ marginTop: 10 }}><Err text={error} /></div>}
      <div style={{ marginTop: 12 }}><Btn onClick={() => void create()} disabled={busy || !(n >= min) || n > max}>{busy ? 'Getting bank details…' : 'Get bank details'}</Btn></div>
    </Card>
  )
}
