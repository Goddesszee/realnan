/**
 * Passkey sign-in and account creation. One tap tries the passkeys already on this device. Only a brand new
 * account is asked for an email, once, with a 6-digit code, so every account has one verified email.
 */
import React, { useState } from 'react'
import { ArrowLeft, Fingerprint, Loader } from 'lucide-react'
import { AuthError, passkeyAuth, sendEmailCode, signWithNonce, verifyEmailCode } from '../lib/auth-client'
import { authFromUser } from '../lib/session-restore'
import { useAppStore } from '../store/appStore'
import { getClientKey, clientKeyProblem } from '../lib/circle-session'
import { createPasskey, loginWithPasskey, signWithPasskeyWallet } from './CirclePasskeyLogin'
import { AuthHeading, F, TEXT2, TEXT3, btnPrimary, inputStyle, textLink } from './auth/AuthFrame'

type Step = 'start' | 'email' | 'code'

interface Props { onBack: () => void }

export function PasskeyAccountLogin({ onBack }: Props) {
  const { setAuth, setActiveView, setShowWelcome } = useAppStore()
  const [step, setStep] = useState<Step>('start')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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
      else setError('Passkey did not work. Please try again.')
    } finally { setBusy(false) }
  }

  // One tap: use a passkey already on this device. If there is none, or no NAN account uses it, move on to creating one.
  const signIn = () => run(async () => {
    const problem = clientKeyProblem(clientKey)
    if (problem || !clientKey) throw new AuthError(problem ?? 'Passkeys are not set up on this app yet.', 400)
    let address: string
    try { address = await loginWithPasskey({ clientKey }) } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (/NotAllowed|cancel/i.test(msg)) throw e
      setNotice('No passkey found on this device. Create your NAN account to get one.')
      setStep('email')
      return
    }
    try {
      const proof = await signWithNonce('passkey', address, message => signWithPasskeyWallet({ clientKey, message }))
      const r = await passkeyAuth({ mode: 'login', ...proof })
      finish(address, r.user)
    } catch (e) {
      if (e instanceof AuthError && e.code === 'no_account') {
        setNotice('No NAN account uses this passkey yet. Add your email to create one.')
        setStep('email')
        return
      }
      throw e
    }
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

  const back = () => {
    setError(''); setNotice('')
    if (step === 'code') setStep('email')
    else if (step === 'email') setStep('start')
    else onBack()
  }

  return (
    <div style={{ fontFamily: F }}>
      <button onClick={back}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 20, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>

      {step === 'start' && (
        <>
          <AuthHeading accent="passkey" sub="Use Face ID, your fingerprint or Windows Hello. No password to remember or steal.">Continue with a </AuthHeading>
          <button onClick={() => void signIn()} disabled={busy} style={btnPrimary(busy)}>
            {busy ? <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={20} />}
            <span>Continue with passkey</span>
          </button>
          <div style={{ textAlign: 'center', marginTop: 8 }}>
            <button onClick={() => { setStep('email'); setError(''); setNotice('') }} disabled={busy} style={textLink}>New to NAN? Create an account</button>
          </div>
        </>
      )}

      {step === 'email' && (
        <>
          <AuthHeading accent="account" sub="Add your email once. We send a code to confirm it is yours, so your account and passkey are tied to a verified address.">Create your </AuthHeading>
          {notice && <p style={{ fontSize: 13, color: TEXT2, margin: '0 0 12px', lineHeight: 1.5 }}>{notice}</p>}
          <input style={{ ...inputStyle, marginBottom: 12 }} type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
          <button onClick={() => void sendCode()} disabled={busy || !email.includes('@')} style={btnPrimary(busy || !email.includes('@'))}>
            {busy && <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} />}
            <span>Send code</span>
          </button>
        </>
      )}

      {step === 'code' && (
        <>
          <AuthHeading accent="code" sub={`We sent a 6-digit code to ${email}.`}>Enter your </AuthHeading>
          <input style={{ ...inputStyle, marginBottom: 12, letterSpacing: 8, textAlign: 'center', fontSize: 22, fontWeight: 700 }} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
          <button onClick={() => void createAccount()} disabled={busy || code.length !== 6} style={btnPrimary(busy || code.length !== 6)}>
            {busy ? <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={20} />}
            <span>Verify and create passkey</span>
          </button>
          <p style={{ fontSize: 12, color: TEXT3, textAlign: 'center', marginTop: 12 }}>Your device will ask you to confirm with Face ID, fingerprint or Windows Hello.</p>
        </>
      )}

      {error && <p role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 12, lineHeight: 1.5 }}>{error}</p>}
    </div>
  )
}
