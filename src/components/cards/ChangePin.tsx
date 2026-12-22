/** Lets a person change their NAN PIN. A wallet that already has a PIN asks for the current one first. */
import { useState } from 'react'
import { toast } from 'sonner'
import { changePin } from '../../lib/proxim-customer'
import { Btn, Err, errText } from './ui'
import { PinInput } from './PinInput'

export function ChangePinSheet({ address, hasPin, onDone }: { address: string; hasPin: boolean; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mismatch = again.length === 4 && again !== next
  const ready = next.length === 4 && again === next && (!hasPin || current.length >= 4)
  const save = async () => {
    setBusy(true); setError('')
    try { await changePin(address, next, hasPin ? current : undefined); toast.success('PIN changed'); onDone() } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <div>
      {error && <Err text={error} />}
      {hasPin && <PinInput value={current} onChange={setCurrent} label="Current PIN" autoFocus />}
      <PinInput value={next} onChange={setNext} label="New 4-digit PIN" kind="new" autoFocus={!hasPin} />
      <PinInput value={again} onChange={setAgain} label="Repeat new PIN" kind="new" ok={again.length === 4 && !mismatch} />
      {mismatch && <Err text="The two PINs are different." />}
      <Btn onClick={() => void save()} disabled={busy || !ready}>{busy ? 'Saving…' : 'Save PIN'}</Btn>
    </div>
  )
}
