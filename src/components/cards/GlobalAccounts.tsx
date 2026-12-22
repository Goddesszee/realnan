/** USD, GBP, EUR, CAD and AED receiving accounts. Needs a one-time identity check with a photo of an ID document. */
import { useCallback, useEffect, useState } from 'react'
import { callCustomer, type GlobalAccount } from '../../lib/proxim-customer'
import { useAppStore } from '../../store/appStore'
import { DOC_ACCEPT, docType, isAllowedDoc } from '../../lib/kyc-files'
import { notifyAccountReady } from '../../lib/notify'
import { useAccountKind } from '../../hooks/useAccountKind'
import { BusinessKyb } from './BusinessKyb'
import { Btn, Card, Err, F, Line, T2, T3, TEXT, errText, field, label } from './ui'

const MAX_BYTES = 3 * 1024 * 1024

interface GlobalStatus { kyc?: { status?: string; onboardingProgress?: { missingDocuments?: string[] } }; accounts?: GlobalAccount[] }

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(typeof r.result === 'string' ? (r.result.split(',')[1] ?? '') : '')
  r.onerror = () => reject(new Error('Could not read that file.'))
  r.readAsDataURL(file)
})

export function GlobalAccounts({ address, currency, onChanged, compact }: { address: string; /** The currency page this is shown on, so the right account can be opened. */ currency?: string; onChanged?: () => void; /** On money screens: a short note and a link instead of the whole business check form. */ compact?: boolean }) {
  const [st, setSt] = useState<GlobalStatus | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [extra, setExtra] = useState<Record<string, File | undefined>>({})
  // A business is checked as a company (documents and a director), so its screens differ from a person's.
  const [kind] = useAccountKind(address)
  const business = kind === 'business'

  const load = useCallback(async () => {
    try { setSt(await callCustomer<GlobalStatus>(address, 'global-status')); setError('') } catch (e) { setSt({}); setError(errText(e)) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const status = String(st?.kyc?.status ?? 'none').toLowerCase()
  // Having any account already means the identity check passed, even when the status text is not one of the approved words.
  // This matches the Home list, which shows "Open this account" for the same person.
  const approved = /approved|verified|active/.test(status) || (st?.accounts ?? []).length > 0
  const rejected = /reject|declin|fail/.test(status)
  // Same rule as the Verify page: any status other than "none", approved or rejected means Proxim already has the person's check.
  const waiting = !/^(none|not_started|)$/.test(status) && !approved && !rejected
  const missing = st?.kyc?.onboardingProgress?.missingDocuments ?? []
  // Documents Proxim still asks for after the first submit, such as a proof of address.
  const wanted = missing.map(m => ({ name: m, key: m.toLowerCase().replace(/[\s-]+/g, '_') }))
  const uploadable = wanted.filter(m => m.key === 'identity' || m.key === 'proof_of_address' || (business && (m.key === 'certificate_of_incorporation' || m.key === 'memorandum_of_association' || m.key === 'other')))
  const unsupported = wanted.filter(m => !uploadable.includes(m))
  const sendDoc = async (key: string) => {
    const f = extra[key]
    if (!f) return
    setBusy(true); setError('')
    try {
      if (!isAllowedDoc(f)) throw new Error('Use a JPG, PNG, PDF or Word file.')
      if (f.size > MAX_BYTES) throw new Error('That file is too large. Use one under 3 MB.')
      await callCustomer(address, business ? 'business-kyb-doc' : 'global-kyc-doc', { key, fileType: docType(f), fileBase64: await toBase64(f), submit: true })
      setExtra(p => ({ ...p, [key]: undefined }))
      await load(); onChanged?.()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  const openAccount = async (cur: string) => {
    setBusy(true); setError('')
    try {
      await callCustomer(address, 'global-account-open', { currency: cur })
      // Tell the person, with the bank details, once the account is there.
      const fresh = await callCustomer<GlobalStatus>(address, 'global-status').catch(() => null)
      const made = (fresh?.accounts ?? []).find(a => String(a.currency).toUpperCase() === cur)
      if (made) notifyAccountReady(made)
      await load(); onChanged?.()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  const wantCur = (currency ?? '').toUpperCase()
  const hasCur = (st?.accounts ?? []).some(a => String(a.currency).toUpperCase() === wantCur)

  if (business && compact && st !== null && !approved && !waiting) {
    return (
      <Card>
        <div style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45 }}>Verify your business once to get its naira account number. It takes a few minutes.</div>
        <Btn onClick={() => useAppStore.getState().setActiveView('accounts')}>Verify my business</Btn>
      </Card>
    )
  }
  if (business && st !== null && !approved && !waiting) return <><BusinessKyb address={address} onSubmitted={() => { void load(); onChanged?.() }} />{error && <Err text={error} />}</>

  return (
    <Card>
      <div style={label}>{business ? 'Business accounts' : 'Global accounts'}</div>
      {error && <Err text={error} />}
      {st === null && <div style={{ fontSize: 13, color: T3 }}>Loading…</div>}

      {approved && wantCur && !hasCur && (
        <>
          <div style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45 }}>You are verified. Open your {wantCur} account to get its bank details.</div>
          <Btn onClick={() => void openAccount(wantCur)} disabled={busy}>{busy ? 'Opening…' : `Open ${wantCur} account`}</Btn>
        </>
      )}
      {approved && !wantCur && (
        <div style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 13, color: T3, marginBottom: 8 }}>{(st?.accounts ?? []).length === 0 ? (business ? 'Your business is verified. Open an account:' : 'You are verified. Open an account:') : 'Open another account:'}</div>
          {(business ? ['USD', 'GBP', 'EUR', 'CAD', 'AED', 'NGN'] : ['USD', 'GBP', 'EUR', 'CAD', 'AED']).filter(c => !(st?.accounts ?? []).some(a => String(a.currency).toUpperCase() === c)).map(c => (
            <div key={c} style={{ marginBottom: 8 }}><Btn ghost onClick={() => void openAccount(c)} disabled={busy}>{busy ? 'Opening…' : `Open ${c} account`}</Btn></div>
          ))}
        </div>
      )}
      {approved && (st?.accounts ?? []).filter(a => !wantCur || String(a.currency).toUpperCase() === wantCur).map(a => (
        <div key={a.id} style={{ padding: '10px 0', borderTop: '1px solid var(--nan-bdr)' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, fontFamily: F }}>{a.currency}</div>
          <Line k="Bank" v={a.bankName} />
          <Line k="Name" v={a.beneficiaryName} />
          <Line k="Account number" v={a.accountNumber} mono copy />
          <Line k="Routing number" v={a.routingNumber} mono copy />
          <Line k="Sort code" v={a.sortCode} mono copy />
          <Line k="IBAN" v={a.iban} mono copy />
          <Line k="SWIFT / BIC" v={a.swiftCode} mono copy />
          {(a.extra ?? []).map(([k, v]) => <Line key={k} k={k} v={v} copy />)}
        </div>
      ))}

      {st !== null && waiting && !approved && (
        <div>
          <div style={{ fontSize: 14, color: T2, marginBottom: uploadable.length ? 12 : 0 }}>We are checking your details.{missing.length > 0 ? ` Still needed: ${missing.join(', ').replace(/_/g, ' ')}.` : ''}</div>
          {uploadable.map(m => (
            <div key={m.key} style={{ marginBottom: 10 }}>
              <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>{m.key === 'proof_of_address' ? 'Proof of address (utility bill or bank statement, JPG, PNG, PDF or Word, under 3 MB)' : m.key === 'certificate_of_incorporation' ? 'Certificate of incorporation (JPG, PNG, PDF or Word, under 3 MB)' : 'Photo of your ID (JPG, PNG, PDF or Word, under 3 MB)'}</label>
              <input type="file" accept={DOC_ACCEPT} onChange={e => setExtra(p => ({ ...p, [m.key]: e.target.files?.[0] }))} aria-label={m.name} style={{ ...field, padding: 10 }} />
              <Btn onClick={() => void sendDoc(m.key)} disabled={busy || !extra[m.key]}>{busy ? 'Sending…' : 'Upload'}</Btn>
            </div>
          ))}
          {unsupported.length > 0 && <div style={{ fontSize: 13, color: T3 }}>Also needed: {unsupported.map(m => m.name.replace(/_/g, ' ')).join(', ')}. Contact support to send these.</div>}
        </div>
      )}

      {st !== null && !approved && !waiting && (
        <>
          <div style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45 }}>Verify your identity once to open accounts in other currencies, send money abroad and get a virtual card. It takes a few minutes.</div>
          <Btn onClick={() => useAppStore.getState().setActiveView('verify')}>Start verification</Btn>
        </>
      )}
    </Card>
  )
}
