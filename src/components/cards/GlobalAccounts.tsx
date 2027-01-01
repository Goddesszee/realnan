/** USD, GBP, EUR, CAD and AED receiving accounts. Needs a one-time identity check with a photo of an ID document. */
import { useCallback, useEffect, useState } from 'react'
import { accountCurrencyOpen, accountIsFree, accountUnavailableText } from '../../lib/account-currencies'
import { CustomerError, callCustomer, type GlobalAccount } from '../../lib/proxim-customer'
import { useAppStore } from '../../store/appStore'
import { DOC_ACCEPT, docTooLarge, isAllowedDoc, readDoc } from '../../lib/kyc-files'
import { notifyAccountReady } from '../../lib/notify'
import { useAccountKind } from '../../hooks/useAccountKind'
import { BusinessKyb } from './BusinessKyb'
import { ComplianceRequests } from './ComplianceRequests'
import { ProvisioningNotice, type Provisioning } from './ProvisioningNotice'
import { PROXIM_LINKED_EVENT } from './LinkProxim'
import { AcctFeePlan, AcctFeeRow, type AcctFees } from './AcctFeePanel'
import { Btn, Card, Err, F, Line, T2, T3, TEXT, errText, field, label } from './ui'
import { isApprovedStatus } from '../../lib/identity-status'

/** Used when the fees could not be read: the account then shows only its Close option. */
const NO_FEES: AcctFees = { openFeeUsd: 0, monthlyFeeUsd: 0, noticeDays: 2, exempt: true, creditUsd: 0, subs: [] }

/** Details Proxim can ask for when opening an account (a 422 names them). Each is sent with PATCH /global/kyc, never by registering the person again. */
const FIX_FIELDS: Array<{ test: RegExp; key: 'expiry' | 'issueDate' | 'idNumber' | 'phoneNumber' | 'bvn' | 'nin' | 'line1' | 'city' | 'state' | 'postalCode'; label: string; type: 'date' | 'text'; hint?: string }> = [
  { test: /expiry/i, key: 'expiry', label: 'ID expiry date', type: 'date' },
  { test: /issue/i, key: 'issueDate', label: 'ID issue date', type: 'date' },
  { test: /phone/i, key: 'phoneNumber', label: 'Phone number', type: 'text', hint: 'With country code, for example +2348012345678' },
  { test: /bvn/i, key: 'bvn', label: 'BVN (11 digits)', type: 'text' },
  { test: /(^|[._])nin($|[._])/i, key: 'nin', label: 'NIN (11 digits)', type: 'text' },
  { test: /id[._]?(document[._])?number|document[._]number/i, key: 'idNumber', label: 'ID number', type: 'text' },
  { test: /postal|zip/i, key: 'postalCode', label: 'Postal code', type: 'text' },
  { test: /line_?1|street|address[._]line/i, key: 'line1', label: 'Street address', type: 'text' },
  { test: /(^|[._])city($|[._])/i, key: 'city', label: 'City', type: 'text' },
  { test: /(^|[._])(state|province|region)($|[._])/i, key: 'state', label: 'State or region', type: 'text' },
]

interface GlobalStatus { /** The partner could not be asked just now: this says nothing about whether the person is verified. */ kycUnavailable?: boolean; kyc?: { status?: string; onboardingProgress?: { missingDocuments?: string[] } }; accounts?: GlobalAccount[]; acctFees?: AcctFees; provisioning?: Provisioning }

export function GlobalAccounts({ address, currency, onChanged }: { address: string; /** The currency page this is shown on, so the right account can be opened. */ currency?: string; onChanged?: () => void }) {
  const [st, setSt] = useState<GlobalStatus | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /** A calm status after an account was asked for but the bank has not shown its details yet. */
  const [note, setNote] = useState('')
  /** The partner refused to open a foreign-currency account: the full identity check (a photo ID) is still needed, whatever the naira (BVN) check says. */
  const [needsGlobal, setNeedsGlobal] = useState(false)
  /** The currency whose fees are being shown before it is opened. */
  const [plan, setPlan] = useState<string | null>(null)
  const [extra, setExtra] = useState<Record<string, File | undefined>>({})
  /** The partner bank was busy opening this currency: shown as a calm message with a Retry button (a failed account is rolled back by the partner, so trying again is safe). */
  const [busyCur, setBusyCur] = useState<string | null>(null)
  /** When Retry may be used again: the partner's Retry-After is respected, so nobody hammers a bank that said it is down. */
  const [retryAt, setRetryAt] = useState(0)
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    if (!busyCur || retryAt <= Date.now()) return
    const t = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(t)
  }, [busyCur, retryAt])
  /** A missing detail Proxim asked for while opening this currency: the person adds it, it is patched onto their check, and the account is opened again. */
  const [fix, setFix] = useState<{ cur: string; fields: typeof FIX_FIELDS; values: Record<string, string> } | null>(null)
  // A business is checked as a company (documents and a director), so its screens differ from a person's.
  const [kind] = useAccountKind(address)
  const business = kind === 'business'

  const load = useCallback(async () => {
    try { setSt(await callCustomer<GlobalStatus>(address, 'global-status')); setError('') } catch (e) { setSt(prev => prev ?? { kycUnavailable: true }); setError(errText(e)) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])
  // Right after a Proxim profile is linked, forget the earlier "needs the full check" and read the status again.
  useEffect(() => {
    const again = () => { setNeedsGlobal(false); setError(''); void load() }
    window.addEventListener(PROXIM_LINKED_EVENT, again)
    return () => window.removeEventListener(PROXIM_LINKED_EVENT, again)
  }, [load])

  const status = String(st?.kyc?.status ?? 'none').toLowerCase()
  // Having any account already means the identity check passed, even when the status text is not one of the approved words.
  // This matches the Home list, which shows "Open this account" for the same person.
  const approved = !needsGlobal && (isApprovedStatus(status) || (st?.accounts ?? []).length > 0)
  // The status could not be read: offer to try again instead of asking someone who may already be verified to start over.
  const unreadable = st?.kycUnavailable === true && !approved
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
      if (docTooLarge(f)) throw new Error('That file is too large. PDF and Word files must be under 3 MB.')
      await callCustomer(address, business ? 'business-kyb-doc' : 'global-kyc-doc', { key, ...(await readDoc(f)), submit: true })
      setExtra(p => ({ ...p, [key]: undefined }))
      await load(); onChanged?.()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  /** African accounts (naira, Kenyan shilling, Ghana cedi, Tanzanian shilling) cost nothing, and the owner's own accounts pay none: those open at once. Every other account shows its fees first. */
  const needsFees = (cur: string) => !accountIsFree(cur) && !!st?.acctFees && !st.acctFees.exempt
  const startOpen = (cur: string) => { if (needsFees(cur)) { setPlan(cur); setError('') } else void openAccount(cur) }
  const openAccount = async (cur: string, agreed = false, how: { fundFrom?: 'held'; pin?: string; monthlyUsd?: number } = {}) => {
    setBusy(true); setError(''); setBusyCur(null); setNote('')
    try {
      await callCustomer(address, 'global-account-open', { currency: cur, ...(agreed ? { agree: true, attemptId: crypto.randomUUID().replace(/-/g, ''), ...how } : {}) })
      setPlan(null)
      // Tell the person, with the bank details, once the account is there.
      const fresh = await callCustomer<GlobalStatus>(address, 'global-status').catch(() => null)
      const made = (fresh?.accounts ?? []).find(a => String(a.currency).toUpperCase() === cur)
      if (made) notifyAccountReady(made)
      else setNote(`Your ${cur} account was asked for. The bank is setting it up, and its details will appear here as soon as they are ready.`)
      await load(); onChanged?.()
      setFix(null)
    } catch (e) {
      const text = errText(e)
      if (e instanceof CustomerError && (e.code === 'partner_busy' || e.code === 'partner_rail_temporarily_unavailable')) {
        setBusyCur(cur)
        const wait = Math.max(5, Math.min(600, e.retryAfterSeconds ?? (e.code === 'partner_rail_temporarily_unavailable' ? 60 : 10)))
        setRetryAt(Date.now() + wait * 1000); setClock(Date.now())
      } else if (e instanceof CustomerError && e.code === 'price_changed') {
        // The monthly price moved while the person was looking: show the new one and ask for the agreement again. Nothing was taken.
        setError(text)
        await load()
      } else if (e instanceof CustomerError && e.patchWith === 'kyc' && (e.validations ?? []).some(v => FIX_FIELDS.some(f => f.test.test(v)))) {
        // Proxim named what is missing: ask for just that.
        const fields = FIX_FIELDS.filter(f => (e.validations ?? []).some(v => f.test.test(v)))
        setFix({ cur, fields, values: {} })
      } else if (/identity verification is needed/i.test(text)) {
        // The BVN check opens the naira account only. Other currencies need the full identity check, so say so and offer it.
        setNeedsGlobal(true)
        setError(`A ${cur} account needs the full identity check with a photo ID. Your BVN check covers the naira account only.`)
      } else setError(text)
    }
    setBusy(false)
  }
  // Adds the missing details to the existing identity check (PATCH, never a second registration), then opens the account again.
  const saveFix = async () => {
    if (!fix) return
    const v = fix.values
    const body: Record<string, unknown> = {}
    const idDocument: Record<string, string> = {}
    const addr: Record<string, string> = {}
    for (const f of fix.fields) {
      const val = (v[f.key] ?? '').trim()
      if (!val) { setError(`Enter your ${f.label.toLowerCase()}.`); return }
      if (f.key === 'expiry') { if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) { setError('Enter the expiry date as a date.'); return } idDocument.expiryDate = val }
      else if (f.key === 'issueDate') { if (!/^\d{4}-\d{2}-\d{2}$/.test(val) || val > new Date().toISOString().slice(0, 10)) { setError('Enter the issue date as a day that has passed.'); return } idDocument.issueDate = val }
      else if (f.key === 'idNumber') idDocument.number = val
      else if (f.key === 'line1' || f.key === 'city' || f.key === 'state' || f.key === 'postalCode') addr[f.key] = val
      else if (f.key === 'bvn' || f.key === 'nin') { if (!/^\d{11}$/.test(val)) { setError(`${f.key.toUpperCase()} must be 11 digits.`); return } body[f.key] = val }
      else body[f.key] = val
    }
    if (Object.keys(idDocument).length) body.idDocument = idDocument
    if (Object.keys(addr).length) body.address2 = addr
    setBusy(true); setError('')
    try {
      await callCustomer(address, 'global-kyc-patch', body)
      const cur = fix.cur
      setFix(null); setBusy(false)
      await openAccount(cur)
      return
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  const wantCur = (currency ?? '').toUpperCase()
  const hasCur = (st?.accounts ?? []).some(a => String(a.currency).toUpperCase() === wantCur)

  if (business && st !== null && !approved && !waiting && !unreadable) return <><BusinessKyb address={address} onSubmitted={() => { void load(); onChanged?.() }} />{error && <Err text={error} />}</>

  return (
    <Card>
      <div style={label}>{business ? 'Business accounts' : 'Global accounts'}</div>
      <ComplianceRequests address={address} />
      {error && <Err text={error} />}
      {note && !error && <div role="status" style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45 }}>{note}</div>}
      {busyCur && (
        <div role="status" style={{ background: 'var(--nan-surface2)', borderRadius: 14, padding: '12px 14px', marginBottom: 12 }}>
          <div style={{ fontSize: 14, color: TEXT, fontFamily: F, marginBottom: 8 }}>This bank is temporarily unavailable. Nothing was charged. Please try again in a moment.</div>
          <Btn onClick={() => void openAccount(busyCur)} disabled={busy || clock < retryAt}>{busy ? 'Trying again…' : clock < retryAt ? `Retry in ${Math.ceil((retryAt - clock) / 1000)}s` : 'Retry'}</Btn>
        </div>
      )}
      {fix && (
        <div style={{ background: 'var(--nan-surface2)', borderRadius: 14, padding: '12px 14px', marginBottom: 12 }}>
          <div style={{ fontSize: 14, color: TEXT, fontFamily: F, marginBottom: 8 }}>To open your {fix.cur} account we need one more detail.</div>
          {fix.fields.map(f => (
            <label key={f.key} style={{ display: 'block', marginBottom: 8 }}>
              <span style={{ display: 'block', fontSize: 12.5, color: T2, marginBottom: 4 }}>{f.label}</span>
              <input type={f.type} value={fix.values[f.key] ?? ''} placeholder={f.hint ?? ''} onChange={e => setFix(p => (p ? { ...p, values: { ...p.values, [f.key]: e.target.value } } : p))}
                {...(f.type === 'date' ? (f.key === 'issueDate' ? { max: new Date().toISOString().slice(0, 10) } : { min: new Date().toISOString().slice(0, 10) }) : {})} aria-label={f.label} style={{ ...field, width: '100%' }} />
            </label>
          ))}
          <Btn onClick={() => void saveFix()} disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</Btn>
        </div>
      )}
      {st === null && <div style={{ fontSize: 13, color: T3 }}>Loading…</div>}
      {approved && st?.provisioning && st.provisioning.currencies.length > 0 && (!wantCur || st.provisioning.currencies.includes(wantCur)) && (
        <ProvisioningNotice address={address} provisioning={st.provisioning} action="african-accounts-retry" onChecked={() => { void load(); onChanged?.() }} />
      )}

      {plan && st?.acctFees && (
        <AcctFeePlan address={address} currency={plan} fees={st.acctFees} busy={busy} onCancel={() => setPlan(null)}
          onConfirm={async how => { await openAccount(plan, true, how) }} />
      )}

      {approved && wantCur && !hasCur && !plan && !accountCurrencyOpen(wantCur, business ? 'business' : 'personal') && (
        <div style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45 }}>{accountUnavailableText(wantCur, business ? 'business' : 'personal')}</div>
      )}
      {approved && wantCur && !hasCur && !plan && accountCurrencyOpen(wantCur, business ? 'business' : 'personal') && (
        <>
          <div style={{ fontSize: 14, color: T2, marginBottom: 12, lineHeight: 1.45 }}>You are verified. Open your {wantCur} account to get its bank details.</div>
          <Btn onClick={() => startOpen(wantCur)} disabled={busy}>{busy ? 'Opening…' : `Open ${wantCur} account`}</Btn>
        </>
      )}
      {approved && !wantCur && !plan && (
        <div style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 13, color: T3, marginBottom: 8 }}>{(st?.accounts ?? []).length === 0 ? (business ? 'Your business is verified. Open an account:' : 'You are verified. Open an account:') : 'Open another account:'}</div>
          {['NGN', 'KES', 'GHS', 'TZS', 'USD', 'GBP', 'EUR', 'CAD', 'AED', 'MXN'].filter(c => accountCurrencyOpen(c, business ? 'business' : 'personal') && !(st?.accounts ?? []).some(a => String(a.currency).toUpperCase() === c)).map(c => (
            <div key={c} style={{ marginBottom: 8 }}><Btn ghost onClick={() => startOpen(c)} disabled={busy}>{busy ? 'Opening…' : `Open ${c} account`}</Btn></div>
          ))}
        </div>
      )}
      {approved && (st?.accounts ?? []).filter(a => !wantCur || String(a.currency).toUpperCase() === wantCur).map(a => (
        <div key={a.id} style={{ padding: '10px 0', borderTop: '1px solid var(--nan-bdr)' }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, fontFamily: F }}>{a.currency}</div>
          <Line k="Bank" v={a.bankName} />
          <Line k="Name" v={a.beneficiaryName} />
          <Line k="Account number" v={a.accountNumber} mono copy />
          <Line k="Routing number" v={a.routingNumber} mono copy />
          <Line k="Sort code" v={a.sortCode} mono copy />
          <Line k="IBAN" v={a.iban} mono copy />
          <Line k="SWIFT / BIC" v={a.swiftCode} mono copy />
          {(a.extra ?? []).map(([k, v]) => <Line key={k} k={k} v={v} copy />)}
          <AcctFeeRow address={address} currency={String(a.currency).toUpperCase()} fees={st?.acctFees ?? NO_FEES} onChanged={() => { void load(); onChanged?.() }} />
        </div>
      ))}

      {st !== null && (needsGlobal || (waiting && !approved && uploadable.length === 0)) && !approved && (
        <div style={{ marginBottom: 12 }}>
          <Btn onClick={() => { try { sessionStorage.setItem('nan_verify_form', '1') } catch { /* private mode */ } useAppStore.getState().setActiveView('verify') }}>Complete the full verification</Btn>
        </div>
      )}

      {st !== null && waiting && !approved && (
        <div>
          <div style={{ fontSize: 14, color: T2, marginBottom: uploadable.length ? 12 : 0 }}>We are checking your details.{missing.length > 0 ? ` Still needed: ${missing.join(', ').replace(/_/g, ' ')}.` : ''}</div>
          {uploadable.map(m => (
            <div key={m.key} style={{ marginBottom: 10 }}>
              <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>{m.key === 'proof_of_address' ? 'Proof of address' : m.key === 'certificate_of_incorporation' ? 'Certificate of incorporation' : 'Photo of your ID'}</label>
              <input type="file" accept={DOC_ACCEPT} onChange={e => setExtra(p => ({ ...p, [m.key]: e.target.files?.[0] }))} aria-label={m.name} style={{ ...field, padding: 10 }} />
              <Btn onClick={() => void sendDoc(m.key)} disabled={busy || !extra[m.key]}>{busy ? 'Sending…' : 'Upload'}</Btn>
            </div>
          ))}
          {unsupported.length > 0 && <div style={{ fontSize: 13, color: T3 }}>Also needed: {unsupported.map(m => m.name.replace(/_/g, ' ')).join(', ')}. Contact support to send these.</div>}
        </div>
      )}

      {st !== null && unreadable && (
        <>
          <div style={{ fontSize: 14, color: T2, marginBottom: 12 }}>We could not read your verification status just now. If you have already verified, it will show here again in a moment.</div>
          <Btn onClick={() => { setSt(null); void load() }}>Try again</Btn>
        </>
      )}

      {st !== null && !approved && !waiting && !unreadable && (
        <>
          <Btn onClick={() => useAppStore.getState().setActiveView('verify')}>Start verification</Btn>
        </>
      )}
    </Card>
  )
}
