/**
 * Passkey sign-in and account creation. A passkey is a key held by the device (Face ID, Touch ID, Windows Hello).
 * New accounts first prove their email with a 6-digit code, so every account has one verified email.
 */
import React, { useState } from 'react'
import { ArrowLeft, Fingerprint, Loader, LogIn } from 'lucide-react'
import { AuthError, passkeyAuth, sendEmailCode, signWithNonce, verifyEmailCode } from '../lib/auth-client'
import { authFromUser } from '../lib/session-restore'
import { useAppStore } from '../store/appStore'
import { getClientKey, clientKeyProblem } from '../lib/circle-session'
import { createPasskey, loginWithPasskey, signWithPasskeyWallet } from './CirclePasskeyLogin'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)'
const TEXT2 = '#8A8F9E'
const SURFACE = 'var(--nan-surface)'
const BORDER = 'var(--nan-bdr2)'

type Step = 'start' | 'email' | 'code'

interface Props { onBack: () => void }

export function PasskeyAccountLogin({ onBack }: Props) {
  const { setAuth, setActiveView, setShowWelcome } = useAppStore()
  const [step, setStep] = useState<Step>('start')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const clientKey = getClientKey()

  const finish = (address: string, user: Parameters<typeof authFromUser>[0]) => {
    const next = authFromUser(user, 'passkey', useAppStore.getState().auth)
    setAuth({ ...next, walletAddress: address, walletId: address, isPasskeyUser: true })
    setShowWelcome(true)
    setActiveView('home')
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (e instanceof AuthError) setError(e.message)
      else if (/NotAllowed|cancel/i.test(msg)) setError('The passkey prompt was cancelled. Try again.')
      else setError('Passkey sign-in did not work. Please try again.')
    } finally { setBusy(false) }
  }

  const signIn = () => run(async () => {
    const problem = clientKeyProblem(clientKey)
    if (problem || !clientKey) throw new AuthError(problem ?? 'Passkeys are not set up on this app yet.', 400)
    const address = await loginWithPasskey({ clientKey })
    const proof = await signWithNonce('passkey', address, message => signWithPasskeyWallet({ clientKey, message }))
    const r = await passkeyAuth({ mode: 'login', ...proof })
    finish(address, r.user)
  })

  const sendCode = () => run(async () => {
    const r = await sendEmailCode(email.trim())
    if (r.devCode) setCode(r.devCode)
    setStep('code')
  })

  const createAccount = () => run(async () => {
    const problem = clientKeyProblem(clientKey)
    if (problem || !clientKey) throw new AuthError(problem ?? 'Passkeys are not set up on this app yet.', 400)
    const { proofId } = await verifyEmailCode(email.trim(), code.trim())
    const address = await createPasskey({ clientKey, username: email.trim().toLowerCase() })
    const proof = await signWithNonce('passkey', address, message => signWithPasskeyWallet({ clientKey, message }))
    const r = await passkeyAuth({ mode: 'register', ...proof, proofId })
    finish(address, r.user)
  })

  const btn = (primary: boolean): React.CSSProperties => ({
    width: '100%', padding: '13px 20px', borderRadius: 12, fontSize: 15, fontWeight: 600, fontFamily: F,
    cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.6 : 1, letterSpacing: '-0.01em',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
    background: primary ? BLUE : SURFACE, color: primary ? '#fff' : TEXT, border: primary ? 'none' : `1px solid ${BORDER}`,
  })
  const input: React.CSSProperties = { width: '100%', padding: '13px 14px', borderRadius: 12, border: `1px solid ${BORDER}`, background: SURFACE, color: TEXT, fontSize: 15, fontFamily: F, marginBottom: 12, boxSizing: 'border-box' }

  return (
    <div style={{ fontFamily: F }}>
      <button onClick={step === 'start' ? onBack : () => { setStep('start'); setError('') }}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 28, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>

      <div style={{ textAlign: 'center', marginBottom: 26 }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
          <Fingerprint size={26} color="#fff" />
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', margin: '0 0 6px', color: TEXT }}>Passkey</h2>
        <p style={{ fontSize: 14, color: TEXT2, lineHeight: 1.6, margin: 0 }}>
          Sign in with Face ID, Touch ID or Windows Hello. No password to steal.
        </p>
      </div>

      {step === 'start' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button onClick={() => void signIn()} disabled={busy} style={btn(true)}>
            {busy ? <Loader size={16} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <LogIn size={17} />}
            <span>Sign in with passkey</span>
          </button>
          <button onClick={() => { setStep('email'); setError('') }} disabled={busy} style={btn(false)}>
            <Fingerprint size={17} /><span>Create account with a passkey</span>
          </button>
        </div>
      )}

      {step === 'email' && (
        <>
          <label style={{ fontSize: 13, color: TEXT2, display: 'block', marginBottom: 8 }}>Your email. We send a code to confirm it is yours.</label>
          <input style={input} type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
          <button onClick={() => void sendCode()} disabled={busy || !email.includes('@')} style={btn(true)}>Send code</button>
        </>
      )}

      {step === 'code' && (
        <>
          <label style={{ fontSize: 13, color: TEXT2, display: 'block', marginBottom: 8 }}>Enter the 6-digit code sent to {email}</label>
          <input style={{ ...input, letterSpacing: 6, textAlign: 'center', fontSize: 20 }} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
          <button onClick={() => void createAccount()} disabled={busy || code.length !== 6} style={btn(true)}>
            {busy ? <Loader size={16} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={17} />}
            <span>Verify and create passkey</span>
          </button>
        </>
      )}

      {error && <p role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 12, lineHeight: 1.5 }}>{error}</p>}
    </div>
  )
}
