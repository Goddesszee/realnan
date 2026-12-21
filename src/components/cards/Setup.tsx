/** First-time setup: choose a PIN, which creates the Proxim wallet behind cards and accounts. */
import { useState } from 'react'
import { activateCustomer } from '../../lib/proxim-customer'
import { Btn, Card, Err, T2, TEXT, errText, field } from './ui'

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
      <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 4 }}>Choose a PIN</div>
      <div style={{ fontSize: 13, color: T2, marginBottom: 14 }}>4 to 12 digits. You need it for cards. We never store it.</div>
      <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="new-password" placeholder="PIN" aria-label="PIN" style={field} />
      <input value={again} onChange={e => setAgain(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="new-password" placeholder="Repeat PIN" aria-label="Repeat PIN" style={field} />
      {error && <Err text={error} />}
      <Btn onClick={() => void go()} disabled={!ok || busy}>{busy ? 'Setting up…' : 'Continue'}</Btn>
    </Card>
  )
}
