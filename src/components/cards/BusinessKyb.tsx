/** The business check (KYB): company details, one director, and the company documents. Needed before a business account can open bank accounts. */
import { useState } from 'react'
import { callCustomer } from '../../lib/proxim-customer'
import { fullPhone } from '../../lib/countries'
import { DOC_ACCEPT, docType, isAllowedDoc } from '../../lib/kyc-files'
import { Btn, Card, Err, F, T2, T3, errText, field, label } from './ui'
import { CountrySelect } from './CountrySelect'
import { DobSelect } from './DobSelect'
import { PickerField } from './PickerField'

const MAX_BYTES = 3 * 1024 * 1024
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const thisYear = new Date().getFullYear()
const YEARS = Array.from({ length: 80 }, (_, i) => String(thisYear - i))

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(typeof r.result === 'string' ? (r.result.split(',')[1] ?? '') : '')
  r.onerror = () => reject(new Error('Could not read that file.'))
  r.readAsDataURL(file)
})

type DocKey = 'certificate_of_incorporation' | 'identity' | 'proof_of_address' | 'memorandum_of_association'
const DOCS: Array<{ key: DocKey; title: string; required: boolean }> = [
  { key: 'certificate_of_incorporation', title: 'Certificate of incorporation', required: true },
  { key: 'identity', title: 'Photo of the director’s ID', required: true },
  { key: 'proof_of_address', title: 'Proof of business address (utility bill or bank statement)', required: true },
  { key: 'memorandum_of_association', title: 'Memorandum of association (if you have one)', required: false },
]

const blank = {
  country: 'NG', legalName: '', registrationNumber: '', year: '', month: '', email: '', phone: '', line1: '', city: '', state: '', postalCode: '',
  firstName: '', lastName: '', dEmail: '', dPhone: '', dob: '', jobTitle: '', ownership: '',
}

export function BusinessKyb({ address, onSubmitted }: { address: string; onSubmitted: () => void }) {
  const [f, setF] = useState(blank)
  const [files, setFiles] = useState<Partial<Record<DocKey, File>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: keyof typeof blank) => (v: string) => setF(p => ({ ...p, [k]: v }))
  const text = (k: keyof typeof blank, placeholder: string, extra: { type?: string; inputMode?: 'numeric' | 'tel' | 'email' } = {}) => (
    <input value={f[k]} onChange={e => set(k)(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" type={extra.type} inputMode={extra.inputMode} style={{ ...field, marginBottom: 8 }} />
  )

  const own = Number(f.ownership)
  const ready = !!f.legalName.trim() && !!f.registrationNumber.trim() && !!f.year && !!f.month && /^\S+@\S+\.\S+$/.test(f.email) && fullPhone(f.country, f.phone).replace(/\D/g, '').length >= 8
    && !!f.line1.trim() && !!f.city.trim() && !!f.state.trim()
    && !!f.firstName.trim() && !!f.lastName.trim() && /^\S+@\S+\.\S+$/.test(f.dEmail) && fullPhone(f.country, f.dPhone).replace(/\D/g, '').length >= 8
    && /^\d{4}-\d{2}-\d{2}$/.test(f.dob) && !!f.jobTitle.trim() && own > 0 && own <= 100
    && DOCS.filter(d => d.required).every(d => files[d.key])

  const send = async () => {
    setBusy(true); setError('')
    try {
      for (const d of DOCS) {
        const file = files[d.key]
        if (!file) continue
        if (!isAllowedDoc(file)) throw new Error('Use a JPG, PNG, PDF or Word file.')
        if (file.size > MAX_BYTES) throw new Error(`${d.title}: that file is too large. Use one under 3 MB.`)
      }
      await callCustomer(address, 'business-kyb-submit', {
        incorporationCountry: f.country, legalName: f.legalName.trim(), registrationNumber: f.registrationNumber.trim(), email: f.email.trim(), phoneNumber: fullPhone(f.country, f.phone),
        incorporationYear: Number(f.year), incorporationMonth: Number(f.month),
        address2: { line1: f.line1.trim(), city: f.city.trim(), state: f.state.trim(), postalCode: f.postalCode.trim() },
        officer: { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.dEmail.trim(), phoneNumber: fullPhone(f.country, f.dPhone), dateOfBirth: f.dob, jobTitle: f.jobTitle.trim(), ownershipPercentage: own },
      })
      // The last document sent carries the "submit" flag, which queues the review.
      const queue = DOCS.filter(d => files[d.key])
      for (const [i, d] of queue.entries()) {
        const file = files[d.key]
        if (!file) continue
        await callCustomer(address, 'business-kyb-doc', { key: d.key, fileType: docType(file), fileBase64: await toBase64(file), submit: i === queue.length - 1 })
      }
      onSubmitted()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  const head = (t: string) => <div style={{ ...label, marginTop: 10 }}>{t}</div>
  return (
    <Card>
      <div style={label}>Business verification</div>
      <div style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45, fontFamily: F }}>Tell us about your company and one director. We check it once, then you can open bank accounts and cards for the business.</div>
      {head('Company')}
      <div style={{ marginBottom: 8 }}><CountrySelect value={f.country} onChange={set('country')} label="Country where the company is registered" /></div>
      {text('legalName', 'Registered company name')}
      {text('registrationNumber', 'Registration number (for example RC number)')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <PickerField title="Month registered" placeholder="Month" value={f.month} onChange={set('month')} options={MONTHS.map((n, i) => ({ value: String(i + 1), label: n }))} />
        <PickerField title="Year registered" placeholder="Year" value={f.year} onChange={set('year')} options={YEARS.map(y => ({ value: y, label: y }))} />
      </div>
      {text('email', 'Company email', { type: 'email', inputMode: 'email' })}
      {text('phone', 'Company phone', { inputMode: 'tel' })}
      {head('Company address')}
      {text('line1', 'Street address')}
      {text('city', 'City')}
      {text('state', 'State')}
      {text('postalCode', 'Postal code (optional)')}
      {head('Director or owner')}
      {text('firstName', 'First name')}
      {text('lastName', 'Last name')}
      {text('dEmail', 'Director email', { type: 'email', inputMode: 'email' })}
      {text('dPhone', 'Director phone', { inputMode: 'tel' })}
      <div style={{ marginBottom: 8 }}><DobSelect value={f.dob} onChange={set('dob')} /></div>
      {text('jobTitle', 'Job title (for example Director)')}
      {text('ownership', 'Share of the company they own (%)', { inputMode: 'numeric' })}
      {head('Documents')}
      {DOCS.map(d => (
        <div key={d.key} style={{ marginBottom: 10 }}>
          <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>{d.title}{d.required ? '' : ' (optional)'}. JPG, PNG, PDF or Word, under 3 MB.</label>
          <input type="file" accept={DOC_ACCEPT} aria-label={d.title} onChange={e => { const file = e.target.files?.[0]; setFiles(p => ({ ...p, [d.key]: file })) }} style={{ ...field, padding: 10 }} />
        </div>
      ))}
      {error && <Err text={error} />}
      <Btn onClick={() => void send()} disabled={!ready || busy}>{busy ? 'Sending…' : 'Send for review'}</Btn>
    </Card>
  )
}
