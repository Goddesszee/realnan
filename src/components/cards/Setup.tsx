/** First-time setup: choose a four-digit PIN, which creates the payments account behind cards and bank accounts. */
import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { activateBusiness, activateCustomer } from '../../lib/proxim-customer'
import { BDR, BLUE, Btn, Err, F, SURF, T2, TEXT, errText } from './ui'
import { PinInput } from './PinInput'

export function Setup({ address, onDone, kind = 'personal' }: { address: string; onDone: (arc: string) => void; /** "business" opens the company account, with its own PIN. */ kind?: 'personal' | 'business' }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const complete = /^\d{4}$/.test(pin)
  const go = async () => {
    setBusy(true); setError('')
    try { onDone(await (kind === 'business' ? activateBusiness(address, pin) : activateCustomer(address, pin))) } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 20, padding: '16px 16px 14px', marginBottom: 14, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: 'rgba(22,119,255,0.12)', color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={20} /></span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, letterSpacing: '-0.01em' }}>{kind === 'business' ? 'Open your business account' : 'Create your payments PIN'}</div>
          <div style={{ fontSize: 12.5, color: T2, lineHeight: 1.4, marginTop: 2 }}>{kind === 'business' ? 'Your business gets its own balance, bank accounts and cards, kept apart from your personal account. Choose a PIN for it. We never store it.' : 'For your cards, bank accounts and payouts. Separate from your wallet sign-in. We never store it.'}</div>
        </div>
      </div>
      <PinInput value={pin} onChange={setPin} label="Choose a 4-digit PIN" kind="new" />
      {error && <Err text={error} />}
      <Btn onClick={() => void go()} disabled={!complete || busy}>{busy ? 'Setting up…' : kind === 'business' ? 'Open business account' : 'Continue'}</Btn>
    </div>
  )
}
