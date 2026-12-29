/**
 * Compliance requests (RFIs): when the partner bank needs more information about a person's global account it asks, and the account can stay limited until it is answered.
 * They are listed here with their deadline. The person types an answer, or says they cannot respond. Nothing is shown when there is nothing open.
 */
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { callCustomer } from '../../lib/proxim-customer'
import { Btn, Card, Err, F, T2, T3, TEXT, errText, field } from './ui'

interface Rfi { id: string; type: string; status: string; description: string; category: string; dueAt: string; round: number }

const dueText = (iso: string): string => {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const days = Math.ceil((t - Date.now()) / 86_400_000)
  return days < 0 ? 'Past its deadline' : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`
}

export function ComplianceRequests({ address }: { address: string }) {
  const [rfis, setRfis] = useState<Rfi[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try { setRfis((await callCustomer<{ rfis?: Rfi[] }>(address, 'rfi-list')).rfis ?? []) } catch { setRfis([]) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const send = async (id: string, cannotRespond = false) => {
    setBusy(id); setError('')
    try {
      const r = await callCustomer<{ rfis?: Rfi[] }>(address, 'rfi-reply', { rfiId: id, information: answers[id] ?? '', ...(cannotRespond ? { cannotRespond: true } : {}) })
      setRfis(r.rfis ?? [])
      toast.success('Sent. The bank will review your answer.')
    } catch (e) { setError(errText(e)) }
    setBusy('')
  }

  if (!rfis.length) return null
  return (
    <div style={{ marginBottom: 14 }}>
      {rfis.map(r => (
        <Card key={r.id} style={{ marginBottom: 10 }}>
          <div style={{ fontFamily: F, fontSize: 15, fontWeight: 600, color: TEXT }}>The bank needs more information</div>
          {r.dueAt && <div style={{ fontFamily: F, fontSize: 12.5, color: T3, marginTop: 2 }}>{dueText(r.dueAt)}</div>}
          {r.description && <div style={{ fontFamily: F, fontSize: 13.5, color: T2, margin: '10px 0', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{r.description}</div>}
          {error && busy === '' && <Err text={error} />}
          <textarea value={answers[r.id] ?? ''} onChange={e => setAnswers(a => ({ ...a, [r.id]: e.target.value.slice(0, 2000) }))} rows={4} placeholder="Type your answer" aria-label="Your answer" style={{ ...field, resize: 'vertical', minHeight: 96 }} />
          <Btn onClick={() => void send(r.id)} disabled={busy === r.id || (answers[r.id] ?? '').trim().length < 3}>{busy === r.id ? 'Sending…' : 'Send answer'}</Btn>
          <div style={{ height: 8 }} />
          <Btn ghost small onClick={() => void send(r.id, true)} disabled={busy === r.id}>I cannot answer this</Btn>
        </Card>
      ))}
    </div>
  )
}
