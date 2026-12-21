/** First-time setup: choose a PIN, which creates the Proxim wallet behind cards and accounts. */
import { useState } from 'react'
import { activateCustomer } from '../../lib/proxim-customer'
import { Btn, Card, Err, T2, TEXT, errText } from './ui'
import { PinInput } from './PinInput'

export function Setup({ address, onDone }: { address: string; onDone: (arc: string) => void }) {
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = /^\d{4,12}$/.test(pin) && pin === again
  const go = async () => {
    setBusy(true); setError('')
    try { onDone(await activateCustomer(address, pin)) } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <Card>
      <div style={{ fontSize: 17, fontWeight: 700, color: TEXT, marginBottom: 4 }}>Secure your wallet</div>
      <div style={{ fontSize: 13, color: T2, marginBottom: 14 }}>Pick a PIN of 4 to 12 digits. You will use it for cards and payments. We never store it.</div>
      <PinInput value={pin} onChange={setPin} label="Choose a PIN" kind="new" />
      <PinInput value={again} onChange={setAgain} label="Repeat your PIN" kind="new" ok={ok} />
      {error && <Err text={error} />}
      <Btn onClick={() => void go()} disabled={!ok || busy}>{busy ? 'Setting up…' : 'Continue'}</Btn>
    </Card>
  )
}
