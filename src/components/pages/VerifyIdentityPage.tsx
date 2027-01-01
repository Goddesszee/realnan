/** Identity check for global accounts, payouts and cards: one short step at a time, with a clear Next button. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { BadgeCheck, Camera, Check, Loader2 } from 'lucide-react'
import { callCustomer, CustomerError } from '../../lib/proxim-customer'
import { LinkProxim, PROXIM_LINKED_EVENT } from '../cards/LinkProxim'
import { useAppStore } from '../../store/appStore'
import { BDR, BLUE, Err, F, GREEN, SURF, SURF2, T2, T3, TEXT, errText, field } from '../cards/ui'
import { Setup } from '../cards/Setup'
import { useCustomer } from '../cards/useCustomer'
import { UnlockDevice } from '../cards/UnlockDevice'
import { CountrySelect } from '../cards/CountrySelect'
import { DobSelect } from '../cards/DobSelect'
import { PickerField } from '../cards/PickerField'
import { dialCode, fullPhone } from '../../lib/countries'
import { DOC_ACCEPT, docTooLarge, isAllowedDoc, readDoc } from '../../lib/kyc-files'
import { clearDraft, loadDraft, loadDraftFile, saveDraft, saveDraftFile } from '../../lib/kyc-draft'
import { notifyIdentityApproved, notifyIdentitySent } from '../../lib/notify'
import { isApprovedStatus } from '../../lib/identity-status'

const ID_TYPES = [['passport', 'Passport'], ['national_id', 'National ID'], ['drivers_license', "Driver's licence"]] as const
/** Proxim opens bank accounts only for adults. */
const isAdult = (dob: string) => { const d = new Date(`${dob}T00:00:00Z`); if (Number.isNaN(d.getTime())) return false; const t = new Date(); t.setUTCFullYear(t.getUTCFullYear() - 18); return d <= t && d.getUTCFullYear() >= 1900 }
const STEPS = ['About you', 'Address, BVN and NIN', 'Documents'] as const

interface Status { kyc?: { status?: string; onboardingProgress?: { missingDocuments?: string[] } }; accounts?: unknown[]; /** The partner could not be asked just now: this says nothing about whether the person is verified. */ kycUnavailable?: boolean }

/** A shorter field than the shared one, so each step fits on one screen. */
const fcStyle = { ...field, minHeight: 46, padding: '10px 14px', borderRadius: 14, fontSize: 15 }

const Block = ({ title, required, children }: { title: string; required?: boolean; children: ReactNode }) => (
  <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 22, padding: '14px 16px', marginBottom: 12 }}>
    <div style={{ fontSize: 14, fontWeight: 600, color: T2, marginBottom: 10 }}>{required && <span style={{ color: '#EF4444', marginRight: 4 }}>*</span>}{title}</div>
    {children}
  </div>
)

const Banner = ({ children }: { children: ReactNode }) => (
  <div style={{ background: 'transparent', border: `1px dashed ${BDR}`, borderRadius: 16, padding: '9px 14px', marginBottom: 12, fontSize: 13.5, lineHeight: 1.4, color: T2 }}>{children}</div>
)
const Hi = ({ children }: { children: ReactNode }) => <span style={{ color: BLUE, fontWeight: 600 }}>{children}</span>

function Upload({ file, onFile, cta }: { file: File | null; onFile: (f: File | null) => void; cta: string }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div style={{ background: SURF2, borderRadius: 14, minHeight: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 12 }}>
      {file ? <Check size={30} color={GREEN} /> : <Camera size={30} color={TEXT} />}
      {file && <div style={{ fontSize: 13.5, color: T2, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</div>}
      <button type="button" onClick={() => ref.current?.click()} style={{ padding: '10px 20px', borderRadius: 22, border: 'none', background: 'rgba(18,89,245,0.12)', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
        {file ? 'Change file' : cta}
      </button>
      <input className="nan-fld" ref={ref} type="file" accept={DOC_ACCEPT} aria-label={cta} onChange={e => onFile(e.target.files?.[0] ?? null)} style={{ display: 'none' }} />
    </div>
  )
}

export function VerifyIdentityPage() {
  const { address, state, error: setupError, ready, reload } = useCustomer()
  const setActiveView = useAppStore(s => s.setActiveView)
  const [st, setSt] = useState<Status | null>(null)
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** Proxim says this identity already exists: it can be linked with an email code instead of being submitted again. */
  const [canLink, setCanLink] = useState(false)
  /** The person (or an admin) chose to fill in the whole check, even though Proxim already shows a record. A record made by the naira (BVN) check alone would otherwise leave them waiting with no form. */
  const [forceForm, setForceForm] = useState(() => { try { return sessionStorage.getItem('nan_verify_form') === '1' } catch { return false } })
  const [f, setF] = useState({ firstName: '', lastName: '', email: useAppStore.getState().auth?.email ?? '', phoneNumber: '', dateOfBirth: '', countryCode: 'NG', line1: '', city: '', state: '', postalCode: '', idType: 'passport', idNumber: '', idExpiry: '', bvn: '', nin: '', gender: '' })
  const [idFile, setIdFile] = useState<File | null>(null)
  const [idBack, setIdBack] = useState<File | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [extra, setExtra] = useState<Record<string, File | null>>({})
  /** True once any saved answers have been put back, so an empty form never overwrites a saved one. */
  const [restored, setRestored] = useState(false)
  useEffect(() => { try { sessionStorage.removeItem('nan_verify_form') } catch { /* private mode */ } }, [])
  const pickId = (file: File | null) => { setIdFile(file); if (address) void saveDraftFile(address, 'id', file) }
  const pickBack = (file: File | null) => { setIdBack(file); if (address) void saveDraftFile(address, 'idback', file) }
  const pickProof = (file: File | null) => { setProofFile(file); if (address) void saveDraftFile(address, 'proof', file) }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(p => ({ ...p, [k]: e.target.value }))

  const load = useCallback(async () => {
    try { setSt(await callCustomer<Status>(address, 'global-status')); setError('') } catch (e) { setSt(prev => prev ?? { kycUnavailable: true }); setError(errText(e)) }
  }, [address])
  useEffect(() => { if (state === 'ready') { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) } }, [state, load])

  useEffect(() => {
    const again = () => { void load() }
    window.addEventListener(PROXIM_LINKED_EVENT, again)
    return () => window.removeEventListener(PROXIM_LINKED_EVENT, again)
  }, [load])
  // While Proxim is reviewing, check again every 20 seconds so an approval shows up without leaving the page.
  const reviewing = !!st && !/^(none|not_started|)$/.test(String(st.kyc?.status ?? '').toLowerCase()) && !/approved|verified|active|reject|declin|fail/.test(String(st.kyc?.status ?? '').toLowerCase())
  useEffect(() => {
    if (!reviewing) return
    const t = setInterval(() => { void load() }, 20_000)
    return () => clearInterval(t)
  }, [reviewing, load])

  // Put back what the person already typed (and the documents they chose) when they return.
  useEffect(() => {
    if (!address || restored) return
    let live = true
    const t = setTimeout(() => {
      const d = loadDraft<typeof f>(address)
      if (d) { setF(p => ({ ...p, ...d.fields })); setStep(Math.min(Math.max(d.step, 0), STEPS.length - 1)) }
      void Promise.all([loadDraftFile(address, 'id'), loadDraftFile(address, 'proof'), loadDraftFile(address, 'idback')]).then(([a, b, c]) => { if (live) { if (a) setIdFile(a); if (b) setProofFile(b); if (c) setIdBack(c) } })
      setRestored(true)
    }, 0)
    return () => { live = false; clearTimeout(t) }
  }, [address, restored])
  // Save every change as it happens.
  useEffect(() => { if (address && restored) saveDraft(address, step, f) }, [address, restored, f, step])

  const status = String(st?.kyc?.status ?? 'none').toLowerCase()
  // Any existing account (for example one pulled from your Proxim account) means you are already verified.
  const approved = isApprovedStatus(status) || (st?.accounts ?? []).length > 0
  // The status could not be read: say so and offer to try again, instead of showing the form to someone who may already be verified.
  const unreadable = st?.kycUnavailable === true && !approved
  const rejected = /reject|declin|fail/.test(status)
  useEffect(() => { if (approved && address) notifyIdentityApproved(address) }, [approved, address])
  // Any status other than "none", approved or rejected means Proxim already has this person's check, so never register them again.
  const waiting = !/^(none|not_started|)$/.test(status) && !approved && !rejected && !forceForm
  const missing = (st?.kyc?.onboardingProgress?.missingDocuments ?? []).map(m => ({ name: m, key: m.toLowerCase().replace(/[\s-]+/g, '_') }))
  const listed = missing.filter(m => m.key === 'identity' || m.key === 'proof_of_address')
  // Proxim has the person but has not said which documents it still needs and is not reviewing yet: offer both so nothing gets stuck.
  const uploadable = listed.length || /pending|review|submitted|progress|processing/.test(status) ? listed : [{ name: 'identity', key: 'identity' }, { name: 'proof_of_address', key: 'proof_of_address' }]
  const since = new Date(); since.setMonth(since.getMonth() - 3)
  const isNg = f.countryCode === 'NG'


  const valid = [
    !!f.firstName.trim() && !!f.lastName.trim() && /^\S+@\S+\.\S+$/.test(f.email) && fullPhone(f.countryCode, f.phoneNumber).replace(/\D/g, '').length >= 8 && /^\d{4}-\d{2}-\d{2}$/.test(f.dateOfBirth) && isAdult(f.dateOfBirth) && !!f.gender,
    f.countryCode.length === 2 && !!f.line1.trim() && !!f.city.trim() && !!f.state.trim() && (!isNg || (f.bvn.length === 11 && f.nin.length === 11)),
    // The ID's expiry date is always asked for (some currencies, AED for one, are refused without it) and must not be in the past.
    !!f.idNumber.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.idExpiry) && f.idExpiry >= new Date().toISOString().slice(0, 10) && !!idFile && !!proofFile
      // Proxim's rule: an ID that is not a passport is always sent with its back, or the check is rejected.
      && (f.idType === 'passport' || !!idBack),
  ][step]

  const submit = async () => {
    if (!idFile || !proofFile) return
    setBusy(true); setError('')
    try {
      if (idBack && (!isAllowedDoc(idBack) || docTooLarge(idBack))) throw new Error('The back of your ID must be a JPG, PNG, PDF or Word file (PDF and Word under 3 MB).')
      if (!isAllowedDoc(idFile) || !isAllowedDoc(proofFile)) throw new Error('Use a JPG, PNG, PDF or Word file.')
      if (docTooLarge(idFile) || docTooLarge(proofFile)) throw new Error('A file is too large. Photos are shrunk for you; PDF and Word files must be under 3 MB.')
      // A record may already exist from an earlier try: then go straight to the documents instead of registering the person twice.
      const current = await callCustomer<Status>(address, 'global-status').catch(() => null)
      const hasRecord = !!current && !/^(none|not_started|)$/.test(String(current.kyc?.status ?? 'none').toLowerCase()) && !/reject|declin|fail/.test(String(current.kyc?.status ?? '').toLowerCase())
      let existing = hasRecord
      if (!hasRecord) {
        try {
          await callCustomer(address, 'global-kyc-submit', {
            countryCode: f.countryCode, firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phoneNumber: fullPhone(f.countryCode, f.phoneNumber), dateOfBirth: f.dateOfBirth,
            address2: { line1: f.line1.trim(), city: f.city.trim(), state: f.state.trim(), postalCode: f.postalCode.trim() }, idDocument: { type: f.idType, number: f.idNumber.trim(), expiryDate: f.idExpiry },
            gender: f.gender, ...(isNg ? { bvn: f.bvn, nin: f.nin } : {}),
          })
        } catch (e) {
          // Proxim says this person is already on file. If that record is this wallet's own, the documents go through below; if it belongs
          // to another account, uploading is refused and the person is told so.
          if (!/already exists/i.test(errText(e))) throw e
          // Only a check that is really on file for this wallet can take documents. When there is none, the identity belongs to another
          // account: stop here and offer to link it, instead of sending documents that the partner can only refuse.
          const again = await callCustomer<Status>(address, 'global-status').catch(() => null)
          const onFile = !!again && !/^(none|not_started|)$/.test(String(again.kyc?.status ?? 'none').toLowerCase())
          if (!onFile) throw e
          existing = true
        }
      }
      try {
        await callCustomer(address, 'global-kyc-doc', { key: 'proof_of_address', ...(await readDoc(proofFile)), submit: false })
        await callCustomer(address, 'global-kyc-doc', { key: 'identity', ...(await readDoc(idFile, idBack ? 2_000_000 : undefined)), ...(idBack ? { fileBackBase64: (await readDoc(idBack, 2_000_000)).fileBase64 } : {}), submit: true })
      } catch (e) {
        if (existing && !hasRecord) throw new Error(`This BVN, NIN or ID is already registered with our banking partner under another account, so these documents could not be added (${errText(e)}). If you are already verified, open an account in your Accounts list and choose "Already verified? Link your account". Otherwise please contact support.`)
        throw e
      }
      await clearDraft(address)
      notifyIdentitySent()
      await load()
    } catch (e) { setError(errText(e)); if (e instanceof CustomerError && e.code === 'identity_already_exists') setCanLink(true) }
    setBusy(false)
  }
  const sendDoc = async (key: string) => {
    const file = extra[key]
    if (!file) return
    setBusy(true); setError('')
    try {
      if (!isAllowedDoc(file)) throw new Error('Use a JPG, PNG, PDF or Word file.')
      if (docTooLarge(file)) throw new Error('That file is too large. PDF and Word files must be under 3 MB.')
      await callCustomer(address, 'global-kyc-doc', { key, ...(await readDoc(file)), submit: true })
      setExtra(p => ({ ...p, [key]: null })); await load()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  const next = () => { if (step < STEPS.length - 1) { setStep(step + 1); setError('') } else void submit() }

  const wrap = (children: ReactNode) => <div style={{ fontFamily: F, color: TEXT, paddingBottom: 8 }}>{children}</div>
  if (state === 'loading' || (state === 'ready' && st === null)) return wrap(<div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>)
  if (state === 'off') return wrap(<Banner>Identity checks are not available right now.</Banner>)
  if (state === 'locked') return wrap(<UnlockDevice onDone={reload} />)
  if (state === 'setup') return wrap(<>{setupError && <Err text={setupError} />}<Banner>First choose a <Hi>PIN</Hi> for your wallet. Then you can verify your identity.</Banner><Setup address={address} onDone={a => ready(a)} /></>)

  if (approved) return wrap(
    <div style={{ textAlign: 'center', padding: '36px 8px' }}>
      <BadgeCheck size={64} color={GREEN} />
      <div style={{ fontSize: 22, fontWeight: 600, margin: '14px 0 6px' }}>You are verified</div>
      <button onClick={() => setActiveView('home')} style={{ width: '100%', height: 52, borderRadius: 26, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Open my accounts</button>
    </div>,
  )

  if (unreadable) return wrap(
    <>
      {error && <Err text={error} />}
      <Banner>We could not read your verification status just now. If you have already verified, it will show here again in a moment.</Banner>
      <button onClick={() => { setSt(null); void load() }} style={{ width: '100%', height: 52, borderRadius: 26, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Try again</button>
    </>,
  )

  if (waiting) return wrap(
    <>
      {error && <Err text={error} />}
      {canLink && <LinkProxim address={address} onChanged={() => { setCanLink(false); setError('') }} />}
      <Banner>We are <Hi>CHECKING</Hi> your details. This usually does not take long, and you can leave this page.</Banner>
      <button onClick={() => setForceForm(true)} style={{ width: '100%', marginBottom: 12, minHeight: 0, padding: '8px 0', border: 'none', background: 'transparent', color: BLUE, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        Did you only do the BVN check? Fill in the full check with your photo ID
      </button>
      {missing.length > 0 && <Banner>Still needed: <Hi>{missing.map(m => m.name.replace(/_/g, ' ')).join(', ').toUpperCase()}</Hi></Banner>}
      {uploadable.map(m => (
        <Block key={m.key} title={m.key === 'proof_of_address' ? 'Upload proof of address' : 'Upload photo of your ID'} required>
          <Upload file={extra[m.key] ?? null} onFile={file => setExtra(p => ({ ...p, [m.key]: file }))} cta="Upload document" />
          <button onClick={() => void sendDoc(m.key)} disabled={busy || !extra[m.key]} style={{ marginTop: 12, width: '100%', height: 48, borderRadius: 24, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, opacity: busy || !extra[m.key] ? 0.45 : 1, cursor: 'pointer' }}>{busy ? 'Sending…' : 'Send document'}</button>
        </Block>
      ))}
    </>,
  )

  return wrap(
    <>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>{STEPS.map((_, i) => <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= step ? BLUE : SURF2, transition: 'background 0.25s' }} />)}</div>
      <div style={{ fontSize: 12.5, color: T3, marginBottom: 12 }}>Step {step + 1} of {STEPS.length} · {STEPS[step]}</div>
      {rejected && <Err text="Your last check was not approved. Check your details and try again." />}
      {error && <Err text={error} />}

      {step === 0 && (<>
        <Banner>Enter your details <Hi>EXACTLY</Hi> as they appear on your ID.</Banner>
        <Block title="Full name" required>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <input className="nan-fld" value={f.firstName} onChange={set('firstName')} placeholder="First name" aria-label="First name" autoComplete="given-name" style={{ ...fcStyle, marginBottom: 0 }} />
          <input className="nan-fld" value={f.lastName} onChange={set('lastName')} placeholder="Last name" aria-label="Last name" autoComplete="family-name" style={{ ...fcStyle, marginBottom: 0 }} />
          </div>
        </Block>
        <Block title="Contact" required>
          <input className="nan-fld" value={f.email} onChange={set('email')} type="email" placeholder="Email" aria-label="Email" autoComplete="email" style={{ ...fcStyle, marginBottom: 8 }} />
          <div style={{ marginBottom: 8 }}><CountrySelect value={f.countryCode} onChange={c => setF(p => ({ ...p, countryCode: c }))} label="Country" /></div>
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
            <span aria-hidden style={{ display: 'flex', alignItems: 'center', padding: '0 12px', borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontSize: 15, fontWeight: 600, minHeight: 46 }}>+{dialCode(f.countryCode)}</span>
            <input className="nan-fld" value={f.phoneNumber} onChange={set('phoneNumber')} inputMode="tel" placeholder="Phone number" aria-label="Phone number" autoComplete="tel-national" style={{ ...fcStyle, marginBottom: 0, flex: 1, minWidth: 0 }} />
          </div>
        </Block>
        <Block title="Date of birth" required>
          <DobSelect value={f.dateOfBirth} onChange={v => setF(p => ({ ...p, dateOfBirth: v }))} />
          {/^\d{4}-\d{2}-\d{2}$/.test(f.dateOfBirth) && !isAdult(f.dateOfBirth) && <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 8 }}>You must be 18 or older to open a bank account.</div>}
        </Block>
        <Block title="Gender" required>
          <PickerField title="Gender" placeholder="Gender" value={f.gender} onChange={v => setF(p => ({ ...p, gender: v }))} options={[{ value: 'f', label: 'Female' }, { value: 'm', label: 'Male' }]} />
        </Block>
      </>)}

      {step === 1 && (<>
        <Banner>Use your <Hi>CURRENT HOME ADDRESS</Hi>.</Banner>
        <Block title="Address" required>
          <input className="nan-fld" value={f.line1} onChange={set('line1')} placeholder="Street address" aria-label="Address" autoComplete="address-line1" style={{ ...fcStyle, marginBottom: 8 }} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="nan-fld" value={f.city} onChange={set('city')} placeholder="City" aria-label="City" autoComplete="address-level2" style={{ ...fcStyle, marginBottom: 0 }} />
            <input className="nan-fld" value={f.state} onChange={set('state')} placeholder="State" aria-label="State" autoComplete="address-level1" style={{ ...fcStyle, marginBottom: 0 }} />
          </div>
          <input className="nan-fld" value={f.postalCode} onChange={set('postalCode')} placeholder="Postal code (optional)" aria-label="Postal code" autoComplete="postal-code" style={{ ...fcStyle, marginTop: 8, marginBottom: 0 }} />
        </Block>
        {isNg && (
          <Block title="BVN and NIN" required>
            <input className="nan-fld" value={f.bvn} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 11); setF(p => ({ ...p, bvn: v })) }} inputMode="numeric" placeholder="11-digit BVN" aria-label="BVN" autoComplete="off" style={{ ...fcStyle, marginBottom: 8 }} />
            <input className="nan-fld" value={f.nin} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 11); setF(p => ({ ...p, nin: v })) }} inputMode="numeric" placeholder="11-digit NIN" aria-label="NIN" autoComplete="off" style={{ ...fcStyle, marginBottom: 0 }} />
          </Block>
        )}
      </>)}

      {step === 2 && (<>
        <Banner>Add a photo of your <Hi>ID</Hi> and a photo of a <Hi>BILL OR STATEMENT</Hi> with your home address.</Banner>
        <Block title="Your ID" required>
          <div style={{ marginBottom: 8 }}><PickerField title="Document type" placeholder="Document type" value={f.idType} onChange={v => setF(p => ({ ...p, idType: v }))} options={ID_TYPES.map(([v, n]) => ({ value: v, label: n }))} /></div>
          <input className="nan-fld" value={f.idNumber} onChange={set('idNumber')} placeholder="ID number" aria-label="ID number" autoComplete="off" style={{ ...fcStyle, marginBottom: 8 }} />
          <Block title="ID expiry date" required><input className="nan-fld" type="date" value={f.idExpiry} min={new Date().toISOString().slice(0, 10)} onChange={set('idExpiry')} aria-label="ID expiry date" style={{ ...fcStyle, marginBottom: 12 }} /></Block>
          <Upload file={idFile} onFile={pickId} cta={f.idType === 'passport' ? 'Add photo of ID' : 'Add front of ID'} />
          {f.idType !== 'passport' && (
            <div style={{ marginTop: 10 }}><Upload file={idBack} onFile={pickBack} cta="Add back of ID" /></div>
          )}
        </Block>
        <Block title="Proof of address" required>
          <div style={{ fontSize: 13, color: T2, background: 'rgba(18,89,245,0.08)', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>A utility bill or bank statement dated after {since.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.</div>
          <Upload file={proofFile} onFile={pickProof} cta="Add proof of address" />
        </Block>
      </>)}

      <div style={{ paddingTop: 4, paddingBottom: 4 }}>
        <button onClick={next} disabled={!valid || busy} style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer', opacity: !valid || busy ? 0.45 : 1, transition: 'opacity 0.2s' }}>
          {busy ? 'Sending…' : step === STEPS.length - 1 ? 'Submit' : 'Next'}
        </button>
        {step > 0 && <button onClick={() => { setStep(step - 1); setError('') }} style={{ width: '100%', marginTop: 4, height: 38, border: 'none', background: 'transparent', color: T2, fontFamily: F, fontSize: 14, cursor: 'pointer' }}>Previous step</button>}
        <div style={{ textAlign: 'center', fontSize: 12, color: T3, marginTop: 4 }}>Checked securely by our banking partner.</div>
      </div>
    </>,
  )
}
