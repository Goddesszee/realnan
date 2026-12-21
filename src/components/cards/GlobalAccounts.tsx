/** USD, GBP, EUR, CAD and AED receiving accounts. Needs a one-time identity check with a photo of an ID document. */
import { useCallback, useEffect, useState } from 'react'
import { callCustomer, type GlobalAccount } from '../../lib/proxim-customer'
import { Btn, Card, Err, F, Line, T2, T3, TEXT, errText, field, label } from './ui'

const ID_TYPES = [['passport', 'Passport'], ['national_id', 'National ID'], ['drivers_license', "Driver's licence"]] as const
const MAX_BYTES = 3 * 1024 * 1024

interface GlobalStatus { kyc?: { status?: string; onboardingProgress?: { missingDocuments?: string[] } }; accounts?: GlobalAccount[] }

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(typeof r.result === 'string' ? (r.result.split(',')[1] ?? '') : '')
  r.onerror = () => reject(new Error('Could not read that file.'))
  r.readAsDataURL(file)
})

export function GlobalAccounts({ address, onChanged }: { address: string; onChanged?: () => void }) {
  const [st, setSt] = useState<GlobalStatus | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ countryCode: '', firstName: '', lastName: '', email: '', phoneNumber: '', dateOfBirth: '', line1: '', city: '', state: '', postalCode: '', idType: 'passport', idNumber: '' })
  const [file, setFile] = useState<File | null>(null)
  const [proof, setProof] = useState<File | null>(null)
  const [extra, setExtra] = useState<Record<string, File | undefined>>({})
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(p => ({ ...p, [k]: e.target.value }))

  const load = useCallback(async () => {
    try { setSt(await callCustomer<GlobalStatus>(address, 'global-status')); setError('') } catch (e) { setSt({}); setError(errText(e)) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const status = String(st?.kyc?.status ?? 'none').toLowerCase()
  const approved = /approved|verified|active/.test(status)
  const waiting = /pending|review|submitted|progress/.test(status)
  const missing = st?.kyc?.onboardingProgress?.missingDocuments ?? []
  const ready = !!file && !!f.countryCode && !!f.firstName && !!f.lastName && !!f.email && !!f.phoneNumber && !!f.dateOfBirth && !!f.line1 && !!f.city && !!f.state && !!f.idNumber

  // Documents Proxim still asks for after the first submit, such as a proof of address.
  const wanted = missing.map(m => ({ name: m, key: m.toLowerCase().replace(/[\s-]+/g, '_') }))
  const uploadable = wanted.filter(m => m.key === 'identity' || m.key === 'proof_of_address')
  const unsupported = wanted.filter(m => !uploadable.includes(m))
  const sendDoc = async (key: string) => {
    const f = extra[key]
    if (!f) return
    setBusy(true); setError('')
    try {
      if (f.size > MAX_BYTES) throw new Error('That file is too large. Use one under 3 MB.')
      await callCustomer(address, 'global-kyc-doc', { key, fileType: f.type, fileBase64: await toBase64(f), submit: true })
      setExtra(p => ({ ...p, [key]: undefined }))
      await load(); onChanged?.()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  const submit = async () => {
    if (!file) return
    setBusy(true); setError('')
    try {
      if (file.size > MAX_BYTES) throw new Error('That file is too large. Use one under 3 MB.')
      await callCustomer(address, 'global-kyc-submit', {
        countryCode: f.countryCode, firstName: f.firstName, lastName: f.lastName, email: f.email, phoneNumber: f.phoneNumber, dateOfBirth: f.dateOfBirth,
        address2: { line1: f.line1, city: f.city, state: f.state, postalCode: f.postalCode }, idDocument: { type: f.idType, number: f.idNumber },
      })
      // A proof of address is optional here; when given it goes first so the final upload can submit everything.
      if (proof) {
        if (proof.size > MAX_BYTES) throw new Error('The proof of address is too large. Use a file under 3 MB.')
        await callCustomer(address, 'global-kyc-doc', { key: 'proof_of_address', fileType: proof.type, fileBase64: await toBase64(proof), submit: false })
      }
      await callCustomer(address, 'global-kyc-doc', { key: 'identity', fileType: file.type, fileBase64: await toBase64(file), submit: true })
      await load(); onChanged?.()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  return (
    <Card>
      <div style={label}>Global accounts</div>
      {error && <Err text={error} />}
      {st === null && <div style={{ fontSize: 13, color: T3 }}>Loading…</div>}

      {approved && (st?.accounts ?? []).length === 0 && <div style={{ fontSize: 13, color: T3 }}>Your accounts are being set up.</div>}
      {approved && (st?.accounts ?? []).map(a => (
        <div key={a.id} style={{ padding: '10px 0', borderTop: '1px solid var(--nan-bdr)' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, fontFamily: F }}>{a.currency}</div>
          <Line k="Bank" v={a.bankName} />
          <Line k="Name" v={a.beneficiaryName} />
          <Line k="Account number" v={a.accountNumber} mono copy />
          <Line k="Routing number" v={a.routingNumber} mono copy />
          <Line k="Sort code" v={a.sortCode} mono copy />
          <Line k="IBAN" v={a.iban} mono copy />
          <Line k="SWIFT / BIC" v={a.swiftCode} mono copy />
        </div>
      ))}

      {st !== null && waiting && !approved && (
        <div>
          <div style={{ fontSize: 14, color: T2, marginBottom: uploadable.length ? 12 : 0 }}>We are checking your details.{missing.length > 0 ? ` Still needed: ${missing.join(', ').replace(/_/g, ' ')}.` : ''}</div>
          {uploadable.map(m => (
            <div key={m.key} style={{ marginBottom: 10 }}>
              <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>{m.key === 'proof_of_address' ? 'Proof of address (utility bill or bank statement, JPG, PNG or PDF, under 3 MB)' : 'Photo of your ID (JPG, PNG or PDF, under 3 MB)'}</label>
              <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e => setExtra(p => ({ ...p, [m.key]: e.target.files?.[0] }))} aria-label={m.name} style={{ ...field, padding: 10 }} />
              <Btn onClick={() => void sendDoc(m.key)} disabled={busy || !extra[m.key]}>{busy ? 'Sending…' : 'Upload'}</Btn>
            </div>
          ))}
          {unsupported.length > 0 && <div style={{ fontSize: 13, color: T3 }}>Also needed: {unsupported.map(m => m.name.replace(/_/g, ' ')).join(', ')}. Contact support to send these.</div>}
        </div>
      )}

      {st !== null && !approved && !waiting && (
        <>
          <input value={f.firstName} onChange={set('firstName')} placeholder="First name" aria-label="First name" autoComplete="given-name" style={field} />
          <input value={f.lastName} onChange={set('lastName')} placeholder="Last name" aria-label="Last name" autoComplete="family-name" style={field} />
          <input value={f.email} onChange={set('email')} type="email" placeholder="Email" aria-label="Email" autoComplete="email" style={field} />
          <input value={f.phoneNumber} onChange={set('phoneNumber')} inputMode="tel" placeholder="Phone number with country code" aria-label="Phone number" autoComplete="tel" style={field} />
          <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>Date of birth</label>
          <input value={f.dateOfBirth} onChange={set('dateOfBirth')} type="date" aria-label="Date of birth" autoComplete="bday" style={field} />
          <input value={f.countryCode} onChange={e => setF(p => ({ ...p, countryCode: e.target.value.toUpperCase().slice(0, 2) }))} placeholder="Country code, e.g. NG" aria-label="Country code" style={field} />
          <input value={f.line1} onChange={set('line1')} placeholder="Address" aria-label="Address" autoComplete="address-line1" style={field} />
          <input value={f.city} onChange={set('city')} placeholder="City" aria-label="City" autoComplete="address-level2" style={field} />
          <input value={f.state} onChange={set('state')} placeholder="State" aria-label="State" autoComplete="address-level1" style={field} />
          <input value={f.postalCode} onChange={set('postalCode')} placeholder="Postal code (optional)" aria-label="Postal code" autoComplete="postal-code" style={field} />
          <select value={f.idType} onChange={e => setF(p => ({ ...p, idType: e.target.value }))} aria-label="ID type" style={field}>
            {ID_TYPES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
          <input value={f.idNumber} onChange={set('idNumber')} placeholder="ID number" aria-label="ID number" autoComplete="off" style={field} />
          <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>Photo of your ID (JPG, PNG or PDF, under 3 MB)</label>
          <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} aria-label="ID photo" style={{ ...field, padding: 10 }} />
          <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>Proof of address, optional but speeds things up (JPG, PNG or PDF, under 3 MB)</label>
          <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e => setProof(e.target.files?.[0] ?? null)} aria-label="Proof of address" style={{ ...field, padding: 10 }} />
          <Btn onClick={() => void submit()} disabled={busy || !ready}>{busy ? 'Sending…' : 'Send for checking'}</Btn>
        </>
      )}
    </Card>
  )
}
