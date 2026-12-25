/**
 * AddEmailPrompt - asks people who signed in without an email (passkey, wallet) to add one, so Nαn can reach them.
 * The email is confirmed with a 6-digit code before it is saved to the account. A phone number is optional.
 * "Not now" hides the prompt for three days. AddEmailSheet is shared with Settings.
 */
import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { attachEmail, AuthError, sendEmailCode, verifyEmailCode } from '../lib/auth-client'
import { restoreSession } from '../lib/session-restore'
import { hasDeviceKey } from '../lib/device-unlock'
import { hasPinTrust, offerSkipped, quickEnabled } from '../lib/quick-signin'
import { useAppLocked } from '../lib/app-lock'

const F = "'DM Sans', -apple-system, sans-serif"
const SKIP_KEY = (uid: string) => `nan_email_skip:${uid}`
const SKIP_MS = 3 * 24 * 3600 * 1000

const skipped = (uid: string) => { try { return Date.now() - Number(localStorage.getItem(SKIP_KEY(uid)) ?? 0) < SKIP_MS } catch { return false } }
const skip = (uid: string) => { try { localStorage.setItem(SKIP_KEY(uid), String(Date.now())) } catch { /* storage blocked */ } }

const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', height: 50, padding: '0 14px', borderRadius: 12, border: '1px solid var(--nan-bdr, #D9DEE8)', background: 'var(--nan-surface2, #F4F6FA)', color: 'var(--nan-text, #1A1A2E)', fontFamily: F, fontSize: 16, outline: 'none' }

export function AddEmailSheet({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim())
  const fail = (e: unknown) => setError(e instanceof AuthError ? e.message : e instanceof Error ? e.message.slice(0, 160) : 'Something went wrong. Please try again.')

  const send = async () => {
    setBusy(true); setError('')
    try { await sendEmailCode(email.trim()); setStep('code') } catch (e) { fail(e) }
    setBusy(false)
  }
  const confirm = async () => {
    setBusy(true); setError('')
    try {
      const { proofId } = await verifyEmailCode(email.trim(), code.trim())
      await attachEmail(proofId, phone.trim() || undefined)
      await restoreSession()
      onDone?.(); onClose()
    } catch (e) { fail(e) }
    setBusy(false)
  }
  const primary: React.CSSProperties = { width: '100%', minHeight: 52, borderRadius: 26, border: 'none', background: '#1259F5', color: '#fff', fontFamily: F, fontSize: 15.5, fontWeight: 600, cursor: busy ? 'default' : 'pointer' }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 99990, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Add your email"
        style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: 'var(--nan-surface, #fff)', color: 'var(--nan-text, #1A1A2E)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: '22px 20px calc(22px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em' }}><Mail size={22} aria-hidden /> Add your email</div>
        {step === 'email' ? (
          <>
            <p style={{ margin: '8px 0 16px', fontSize: 14.5, color: 'var(--nan-text2, #5B6475)', lineHeight: 1.5 }}>
              So Nαn can send you receipts and security alerts, and help you if you ever lose your phone. We never share it.
            </p>
            <input type="email" inputMode="email" autoComplete="email" autoFocus value={email} onChange={e => { setEmail(e.target.value); setError('') }} placeholder="you@example.com" aria-label="Email address" style={{ ...input, marginBottom: 10 }} />
            <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => { setPhone(e.target.value); setError('') }} placeholder="Phone number (optional)" aria-label="Phone number, optional" style={{ ...input, marginBottom: 14 }} />
            {error && <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginBottom: 10 }}>{error}</div>}
            <button onClick={() => void send()} disabled={!validEmail || busy} style={{ ...primary, opacity: !validEmail || busy ? 0.6 : 1 }}>{busy ? 'Sending…' : 'Send me a code'}</button>
          </>
        ) : (
          <>
            <p style={{ margin: '8px 0 16px', fontSize: 14.5, color: 'var(--nan-text2, #5B6475)', lineHeight: 1.5 }}>We sent a 6-digit code to {email.trim()}. It works for 10 minutes.</p>
            <input inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={code} onChange={e => { setCode(e.target.value.replace(/\D/g, '')); setError('') }} placeholder="6-digit code" aria-label="6-digit code" style={{ ...input, marginBottom: 14, letterSpacing: 4, textAlign: 'center', fontSize: 20 }} />
            {error && <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginBottom: 10 }}>{error}</div>}
            <button onClick={() => void confirm()} disabled={code.length !== 6 || busy} style={{ ...primary, opacity: code.length !== 6 || busy ? 0.6 : 1 }}>{busy ? 'Checking…' : 'Confirm'}</button>
            <button onClick={() => { setStep('email'); setCode(''); setError('') }} disabled={busy} style={{ width: '100%', minHeight: 44, border: 'none', background: 'none', color: 'var(--nan-text2, #5B6475)', fontFamily: F, fontSize: 14.5, cursor: 'pointer', marginTop: 4 }}>Use a different email</button>
          </>
        )}
      </div>
    </div>
  )
}

export function AddEmailPrompt() {
  const auth = useAppStore(s => s.auth)
  const view = useAppStore(s => s.activeView)
  const locked = useAppLocked()
  const uid = auth?.uid
  const [open, setOpen] = useState(false)

  // The "sign in faster" sheet goes first, so two sheets never open together.
  const quickPending = !!uid && !auth?.isPasskeyUser && quickEnabled() && !hasDeviceKey(uid) && !hasPinTrust(uid) && !offerSkipped(uid)
  const eligible = !!uid && !auth?.email && !locked && view === 'home' && !quickPending && !skipped(uid)
  useEffect(() => {
    if (!eligible) return
    const t = setTimeout(() => setOpen(true), 4000)
    return () => clearTimeout(t)
  }, [eligible])

  if (!open || !uid || auth?.email) return null
  return <AddEmailSheet onClose={() => { skip(uid); setOpen(false) }} />
}
