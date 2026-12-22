/** For someone who is already verified on Proxim: prove it with an emailed code, then see their account numbers. Read-only, nothing is re-submitted. */
import { useState } from 'react'
import { callCustomer } from '../../lib/proxim-customer'
import { notifyLinked } from '../../lib/notify'
import { Btn, Err, F, T2, T3, BLUE, errText, field } from './ui'

export function LinkProxim({ address, onChanged }: { address: string; onChanged?: () => void }) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [session, setSession] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn() } catch (e) { setError(errText(e)) } setBusy(false) }
  const finish = (currencies: string[], naira: boolean) => { setDone(true); notifyLinked(currencies, naira); onChanged?.() }
  const start = () => run(async () => {
    const r = await callCustomer<{ linkSessionId?: string; linked?: boolean; alreadyOwned?: boolean }>(address, 'link-start', { email: email.trim() })
    if (r.linked) { finish([], false); return }
    if (!r.linkSessionId) throw new Error('Proxim did not send a code. Check the email and try again.')
    setSession(r.linkSessionId)
  })
  const verify = () => run(async () => {
    const r = await callCustomer<{ linked?: boolean; naira?: boolean; currencies?: string[] }>(address, 'link-verify', { linkSessionId: session, otp })
    if (!r.linked) throw new Error('Proxim confirmed you, but has no account numbers to show yet.')
    finish(r.currencies ?? [], !!r.naira)
  })

  if (done) return <div style={{ fontFamily: F, fontSize: 13.5, color: T2, padding: '4px 2px 8px' }}>Linked. Your Proxim account numbers are now in your Accounts list.</div>
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} style={{ width: '100%', border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 14, fontWeight: 600, padding: '10px 0 4px', cursor: 'pointer' }}>
        Already verified on Proxim? Link your account
      </button>
    )
  }
  return (
    <div style={{ fontFamily: F, marginTop: 6 }}>
      <div style={{ fontSize: 13, color: T3, marginBottom: 10, lineHeight: 1.45 }}>
        Use the email on your Proxim account. We send a 6-digit code there, then show your account numbers. This is read-only: it never lets NAN spend, and nothing is submitted again.
      </div>
      {error && <Err text={error} />}
      {!session ? (
        <>
          <input value={email} onChange={e => setEmail(e.target.value)} type="email" inputMode="email" placeholder="Email on your Proxim account" aria-label="Proxim email" autoComplete="email" style={field} />
          <Btn onClick={() => void start()} disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())}>{busy ? 'Sending code…' : 'Send code'}</Btn>
        </>
      ) : (
        <>
          <input value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="Code from your email" aria-label="Email code" autoComplete="one-time-code" style={field} />
          <Btn onClick={() => void verify()} disabled={busy || otp.length < 4}>{busy ? 'Checking…' : 'Link my accounts'}</Btn>
        </>
      )}
      <button type="button" onClick={() => { setOpen(false); setSession(''); setOtp(''); setError('') }} style={{ width: '100%', border: 'none', background: 'none', color: T2, fontFamily: F, fontSize: 13, padding: '10px 0 0', cursor: 'pointer' }}>Cancel</button>
    </div>
  )
}
