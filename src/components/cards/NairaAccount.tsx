/** Your own naira bank account number: verify with BVN or NIN (a code is sent by WhatsApp), then get the account. */
import { useCallback, useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { callCustomer, type NairaStatus } from '../../lib/proxim-customer'
import { clearCodeSession, loadCodeSession, saveCodeSession } from '../../lib/kyc-draft'
import { notifyNairaReady } from '../../lib/notify'
import { useAccountKind } from '../../hooks/useAccountKind'
import { GlobalAccounts } from './GlobalAccounts'
import { BDR, BLUE, Btn, Card, Err, F, GREEN, Line, T2, T3, errText, field, label } from './ui'

/** A person gets their naira account number with a BVN or NIN. A business gets its naira account after its business check, like its other accounts. */
export function NairaAccount({ address, onChanged }: { address: string; onChanged?: () => void }) {
  const [kind] = useAccountKind(address)
  return kind === 'business' ? <GlobalAccounts address={address} currency="NGN" onChanged={onChanged} compact /> : <PersonalNaira address={address} onChanged={onChanged} />
}

function PersonalNaira({ address, onChanged }: { address: string; onChanged?: () => void }) {
  const [st, setSt] = useState<NairaStatus | null>(null)
  const [idType, setIdType] = useState<'BVN' | 'NIN'>('BVN')
  const [idNumber, setIdNumber] = useState('')
  const [otp, setOtp] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try { setSt(await callCustomer<NairaStatus>(address, 'naira-status')); setError('') } catch (e) { setSt({}); setError(errText(e)) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])
  // A code was already sent: pick up at the code step instead of asking for the BVN or NIN again.
  useEffect(() => {
    const t = setTimeout(() => { const c = loadCodeSession(address); if (c) { setSessionId(c.sessionId); setPhone(c.phone) } }, 0)
    return () => clearTimeout(t)
  }, [address])

  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn() } catch (e) { setError(errText(e)) } setBusy(false) }
  const start = () => run(async () => {
    const r = await callCustomer<{ sessionId?: string; maskedPhone?: string; alreadyVerified?: boolean }>(address, 'naira-kyc-start', { idType, idNumber })
    // Proxim answers 200 with alreadyVerified for someone who passed this check before: no code is sent, so go straight to the account.
    if (r.alreadyVerified === true) {
      setIdNumber('')
      await callCustomer(address, 'naira-account')
      await announce(); await load(); onChanged?.()
      return
    }
    setSessionId(r.sessionId ?? ''); setPhone(r.maskedPhone ?? 'your phone'); setIdNumber('')
    if (r.sessionId) saveCodeSession(address, r.sessionId, r.maskedPhone ?? 'your phone')
  })
  const verify = () => run(async () => {
    await callCustomer(address, 'naira-kyc-otp', { otp, sessionId })
    setSessionId(''); setOtp(''); clearCodeSession(address)
    await callCustomer(address, 'naira-account')
    await announce()
    await load(); onChanged?.()
  })
  const announce = async () => { const s = await callCustomer<NairaStatus>(address, 'naira-status').catch(() => null); if (s?.virtualAccount) notifyNairaReady(s.virtualAccount) }
  const makeAccount = () => run(async () => { await callCustomer(address, 'naira-account'); await announce(); await load(); onChanged?.() })

  const va = st?.virtualAccount
  const verified = !!st?.verified || /^(verified|approved|completed)$/i.test(st?.kycStatus ?? '')
  return (
    <Card>
      {va?.accountNumber && <div style={label}>Naira account</div>}
      {error && <Err text={error} />}
      {st === null && <div style={{ fontSize: 13, color: T3 }}>Loading…</div>}

      {va?.accountNumber && (
        <>
          <Line k="Bank" v={va.bankName} />
          <Line k="Account number" v={va.accountNumber} mono copy />
          <Line k="Account name" v={va.accountName} />
        </>
      )}

      {st !== null && !va?.accountNumber && verified && (
        <Btn onClick={() => void makeAccount()} disabled={busy}>{busy ? 'Getting your account…' : 'Get my account number'}</Btn>
      )}

      {st !== null && !va?.accountNumber && !verified && !sessionId && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
            {(['BVN', 'NIN'] as const).map(t => (
              <button key={t} onClick={() => setIdType(t)} aria-pressed={idType === t}
                style={{ height: 40, borderRadius: 10, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, border: `1px solid ${idType === t ? BLUE : BDR}`, background: idType === t ? 'rgba(22,119,255,0.10)' : 'transparent', color: idType === t ? BLUE : T2 }}>{t}</button>
            ))}
          </div>
          <input value={idNumber} onChange={e => setIdNumber(e.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" placeholder={`${idType} (11 digits)`} aria-label={idType} autoComplete="off" style={field} />
          <Btn onClick={() => void start()} disabled={busy || idNumber.length !== 11}>{busy ? 'Sending code…' : 'Send code'}</Btn>
        </>
      )}

      {sessionId && (
        <>
          <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>Enter the code sent to {phone} on WhatsApp. It goes to the number linked to your {idType}, and it expires quickly, so tap Send again if it has run out. If nothing arrives, check that number has WhatsApp, or go back and try your {idType === 'BVN' ? 'NIN' : 'BVN'} instead.</div>
          <input value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="Code" aria-label="Code" autoComplete="one-time-code" style={field} />
          <Btn onClick={() => void verify()} disabled={busy || otp.length < 4}>{busy ? 'Checking…' : 'Verify'}</Btn>
          <div style={{ height: 8 }} />
          <Btn ghost onClick={() => void run(async () => { await callCustomer(address, 'naira-kyc-resend') })} disabled={busy}>Send again</Btn>
          <div style={{ height: 8 }} />
          <Btn ghost onClick={() => { clearCodeSession(address); setSessionId(''); setOtp(''); setError('') }} disabled={busy}>Use a different BVN or NIN</Btn>
        </>
      )}
      {va?.accountNumber && <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: GREEN, marginTop: 6 }}><Check size={13} /> Verified</div>}
    </Card>
  )
}
