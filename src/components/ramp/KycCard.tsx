/**
 * KycCard - the identity check for bigger naira payouts. Shows the right thing for each status:
 * a short form, "we are reviewing it", the reason it was turned down, or a quiet tick once verified.
 * NAN keeps only the name, phone number and date of birth for the check, never an ID number.
 */
import { useEffect, useState } from 'react'
import { Check, Loader2, ShieldCheck } from 'lucide-react'
import { fetchKyc, submitKyc, type PublicKyc } from '../../lib/naira-ramp'

const F = "'Inter', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)', SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', minHeight: 46, borderRadius: 12, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15, outline: 'none', marginBottom: 10 }

interface Props {
  address: string
  status: PublicKyc
  freeUsdc: number
  onChange: (k: PublicKyc) => void
  /** Show a one-line summary instead of the form until the person chooses to start. */
  collapsed?: boolean
  onExpand?: () => void
}

export function KycCard({ address, status, freeUsdc, onChange, collapsed, onExpand }: Props) {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)

  // While the review is open, look again every 15 seconds
  useEffect(() => {
    if (status.status !== 'pending') return
    const t = setInterval(() => { fetchKyc(address).then(onChange).catch(() => undefined) }, 15_000)
    return () => clearInterval(t)
  }, [status.status, address, onChange])

  const submit = async () => {
    setError(''); setBusy(true)
    try { onChange(await submitKyc({ address, fullName, phone, dateOfBirth: dob })); setEditing(false) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send your details. Please try again.') }
    finally { setBusy(false) }
  }

  const shell = (children: React.ReactNode) => (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 14, padding: 16, marginBottom: 14, fontFamily: F }}>{children}</div>
  )

  if (status.status === 'verified') {
    return shell(<div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: GREEN, fontWeight: 600 }}><Check size={16} /> Identity verified</div>)
  }

  if (status.status === 'pending') {
    return shell(
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <Loader2 size={18} color={BLUE} style={{ flexShrink: 0, marginTop: 2, animation: 'spin 1s linear infinite' }} />
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT }}>We are checking your details</div>
          <div style={{ fontSize: 13, color: T2, lineHeight: 1.5, marginTop: 4 }}>This usually takes a short while. We may call or message the number you gave. {freeUsdc > 0 ? `You can send payouts up to ${freeUsdc.toLocaleString('en')} USDC a day in the meantime.` : 'You can send naira to a bank as soon as it is approved.'}</div>
        </div>
      </div>,
    )
  }

  if (collapsed && status.status === 'none' && onExpand) {
    return shell(
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <ShieldCheck size={18} color={T3} style={{ flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>Identity check: not done</div>
            <div style={{ fontSize: 12, color: T3, lineHeight: 1.4 }}>{freeUsdc > 0 ? `Needed for payouts above ${freeUsdc.toLocaleString('en')} USDC a day` : 'Required before you send naira to a bank'}</div>
          </div>
        </div>
        <button onClick={onExpand} style={{ flexShrink: 0, height: 36, padding: '0 14px', borderRadius: 10, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Verify now</button>
      </div>,
    )
  }

  const rejected = status.status === 'rejected' && !editing
  if (rejected) {
    return shell(
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: RED }}>We could not confirm your details</div>
        {status.note && <div style={{ fontSize: 13, color: T2, lineHeight: 1.5, marginTop: 4 }}>{status.note}</div>}
        <button onClick={() => setEditing(true)} style={{ marginTop: 10, height: 40, padding: '0 16px', borderRadius: 10, border: `1px solid ${BDR}`, background: SURF, color: TEXT, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Try again</button>
      </div>,
    )
  }

  return shell(
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <ShieldCheck size={18} color={BLUE} />
        <div style={{ fontSize: 15, fontWeight: 700, color: TEXT }}>Quick identity check</div>
      </div>
      <div style={{ fontSize: 13, color: T2, lineHeight: 1.5, marginBottom: 12 }}>
        {freeUsdc > 0 ? `Payouts above ${freeUsdc.toLocaleString('en')} USDC a day need a one-time check.` : 'Everyone who sends naira to a bank account needs a one-time identity check.'} Use your name exactly as it is on your ID. We do not ask for your ID number.
      </div>
      <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Full name" aria-label="Full name" autoComplete="name" style={field} />
      <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="Phone number" aria-label="Phone number" autoComplete="tel" style={field} />
      <label style={{ display: 'block', fontSize: 12, color: T3, marginBottom: 4 }}>Date of birth</label>
      <input value={dob} onChange={e => setDob(e.target.value)} type="date" aria-label="Date of birth" autoComplete="bday" style={field} />
      {error && <div role="alert" style={{ fontSize: 13, color: RED, marginBottom: 10 }}>{error}</div>}
      <button onClick={() => void submit()} disabled={busy || !fullName.trim() || !phone.trim() || !dob}
        style={{ width: '100%', height: 48, borderRadius: 12, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 700, cursor: busy ? 'wait' : 'pointer', opacity: busy || !fullName.trim() || !phone.trim() || !dob ? 0.5 : 1 }}>
        {busy ? 'Sending…' : 'Send for checking'}
      </button>
    </div>,
  )
}
