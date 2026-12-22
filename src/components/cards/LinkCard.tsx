/** Adds a card that exists at Proxim (for example one made on the Proxim site) to NAN, by its card ID. */
import { useState } from 'react'
import { toast } from 'sonner'
import { linkCard } from '../../lib/proxim-customer'
import { Btn, Err, errText, field } from './ui'

export function LinkCardSheet({ address, onDone }: { address: string; onDone: () => void }) {
  const [id, setId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    setBusy(true); setError('')
    try { await linkCard(address, id.trim()); toast.success('Card added'); onDone() } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <div>
      {error && <Err text={error} />}
      <input value={id} onChange={e => setId(e.target.value.replace(/\s+/g, ''))} placeholder="Card ID" aria-label="Card ID" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} style={{ ...field, marginBottom: 12 }} />
      <Btn onClick={() => void save()} disabled={busy || id.trim().length < 4}>{busy ? 'Adding…' : 'Add card'}</Btn>
    </div>
  )
}
