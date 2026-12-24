/**
 * Moves the USDC the bank side (Proxim) holds back into the person's own wallet, so they hold their funds. Approved with the account's PIN.
 * Personal sends to the Nαn wallet; business sends to the business wallet.
 */
import { useRef, useState } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { attemptIsOpen, callCustomer, newAttemptId, type AccountKind } from '../../lib/proxim-customer'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { errText } from '../cards/ui'
import { F } from './shared'

interface Props { C: NanTheme; address: string; kind: AccountKind; held: number; destination: string; onDone: () => void }

export function HeldBalanceSheet({ C, address, kind, held, destination, onDone }: Props) {
  const [amount, setAmount] = useState(held.toFixed(2))
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const attempt = useRef(newAttemptId())
  const n = Number(amount)
  const ok = /^\d{1,7}(\.\d{1,6})?$/.test(amount) && n >= 0.5 && n <= held + 0.000001 && pin.length >= PIN_LENGTH

  const go = async () => {
    if (!ok || busy) return
    setBusy(true); setError('')
    try {
      await callCustomer(address, 'net-withdraw', { chain: 'Arc', destinationAddress: destination, amountUsdc: n, pin, attemptId: attempt.current, accountKind: kind })
      attempt.current = newAttemptId(); setDone(true); setPin(''); onDone()
    } catch (e) {
      setPin('')
      if (!attemptIsOpen(e)) attempt.current = newAttemptId()
      setError(errText(e))
    }
    setBusy(false)
  }

  if (done) return <div style={{ fontFamily: F, display: 'flex', alignItems: 'center', gap: 8, color: C.green, fontSize: 15, fontWeight: 600 }}><Check size={18} /> ${n.toFixed(2)} is on its way to your wallet.</div>
  return (
    <div style={{ fontFamily: F }}>
      <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.45, marginBottom: 12 }}>
        ${held.toFixed(2)} USDC is held on the bank side. Move it to your own {kind === 'business' ? 'business ' : ''}wallet so you hold it. Cards and payouts add only what they need, when they need it.
      </div>
      <div style={{ display: 'flex', alignItems: 'center', height: 52, padding: '0 16px', borderRadius: 26, background: C.isDark ? C.surf2 : '#F5F6F8', marginBottom: 12 }}>
        <input aria-label="Amount in USDC" className="nan-bare-input" value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setError('') }} inputMode="decimal"
          style={{ flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: F, fontSize: 18, fontWeight: 600, color: C.text }} />
        <span style={{ fontSize: 13, color: C.t3 }}>USDC</span>
      </div>
      <PinInput value={pin} onChange={setPin} label={kind === 'business' ? 'Business account PIN' : 'Account PIN'} />
      {error && <div role="alert" style={{ marginBottom: 10, fontSize: 12.5, color: '#DC4652' }}>{error}</div>}
      <button onClick={() => void go()} disabled={busy || !ok}
        style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: busy || !ok ? 0.45 : 1 }}>
        {busy ? <Loader2 size={17} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <>Move to my wallet <ArrowRight size={17} /></>}
      </button>
    </div>
  )
}
