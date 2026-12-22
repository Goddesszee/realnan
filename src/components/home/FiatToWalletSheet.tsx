/**
 * FiatToWalletSheet - turn money held in your bank accounts (USD, EUR, GBP, CAD, AED, NGN) into USDC in your own wallet on Arc.
 * Proxim converts the held money and sends the USDC straight to your wallet with your PIN. It never stays at Proxim.
 */
import { useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Btn, Err, F, T2, T3, TEXT, GREEN, BDR, SURF2, field, label } from '../cards/ui'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { CustomerError, attemptIsOpen, convertFiatToWallet, newAttemptId } from '../../lib/proxim-customer'

const fmt = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function FiatToWalletSheet({ address, heldUsd, onDone }: { address: string; heldUsd: number; onDone: () => void }) {
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  const attempt = useRef(newAttemptId())

  // A little under the held total, because converting costs a small fee. Proxim's own answer decides in the end.
  const max = Math.max(0, Math.floor(heldUsd * 0.98 * 100) / 100)
  const n = Number(amount) || 0
  const valid = n >= 0.5 && n <= Math.max(max, 0)

  const go = async () => {
    setBusy(true); setError('')
    try {
      // While Proxim converts, it answers "settling". Nothing was sent, so the same attempt is tried again after the wait it names.
      for (let i = 0; ; i++) {
        try { await convertFiatToWallet(address, { amountUsdc: n, pin, attemptId: attempt.current }); break } catch (e) {
          if (!(e instanceof CustomerError && e.code === 'bridge_settling' && i < 4)) throw e
          setWaiting(true)
          await new Promise(r => setTimeout(r, Math.min(60, Math.max(5, e.retryAfterSeconds ?? 20)) * 1000))
        }
      }
      setWaiting(false); setSent(n); setPin('')
      toast.success('USDC sent to your wallet')
      onDone()
    } catch (e) {
      setWaiting(false); setPin('')
      // A reply from the server means nothing was sent, so the next try is a new payment. No reply keeps the same one, so it can never run twice.
      if (!attemptIsOpen(e)) attempt.current = newAttemptId()
      setError(e instanceof Error ? e.message : 'Could not convert. Please try again.')
    }
    setBusy(false)
  }

  if (sent !== null) {
    return (
      <div style={{ textAlign: 'center', fontFamily: F, padding: '8px 0 4px' }}>
        <div style={{ width: 56, height: 56, borderRadius: 28, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(16,185,129,0.12)' }}><Check size={28} color={GREEN} /></div>
        <div style={{ fontSize: 20, fontWeight: 700, color: TEXT }}>${fmt(sent)} USDC on its way</div>
        <div style={{ fontSize: 14, color: T2, marginTop: 4 }}>It is sent to your wallet on Arc and shows in your balance in a few seconds.</div>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ fontSize: 14, color: T2, lineHeight: 1.5, marginBottom: 12 }}>
        Money held in your bank accounts is converted and sent as USDC to your own wallet on Arc.
        {heldUsd > 0 ? <> Held now: about <b style={{ color: TEXT }}>${fmt(heldUsd)}</b>.</> : ' You have nothing held in your bank accounts right now.'}
      </div>
      <div style={label}>Amount in USDC</div>
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, '').slice(0, 10))} inputMode="decimal" placeholder="0.00" aria-label="Amount in USDC" style={{ ...field, fontSize: 24, fontWeight: 700, minHeight: 54 }} />
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 4px', alignItems: 'center' }}>
        {max >= 0.5 && <button onClick={() => setAmount(String(max))} style={{ height: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${BDR}`, background: SURF2, color: T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>Max ${fmt(max)}</button>}
        <span style={{ fontSize: 12.5, color: T3 }}>A small conversion fee applies.</span>
      </div>
      {n > 0 && !valid && <div style={{ fontSize: 13, color: '#EF4444', margin: '6px 0' }}>{n < 0.5 ? 'The smallest amount is 0.50 USDC.' : 'That is more than your held balance.'}</div>}
      <div style={{ marginTop: 10 }}><PinInput value={pin} onChange={setPin} label="Payments PIN" /></div>
      {error && <Err text={error} />}
      {waiting && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 12 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />Converting your money, then sending…</div>}
      <Btn onClick={() => void go()} disabled={busy || !valid || pin.length !== PIN_LENGTH}>{busy ? 'Sending…' : 'Convert to USDC in my wallet'}</Btn>
    </div>
  )
}
