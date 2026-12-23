/**
 * Passkey sign-in and account creation. One tap uses a passkey already on this device. If there is none, one more tap
 * makes a new passkey and the account. Right after, the person is asked to confirm with Google, which attaches a verified
 * email to the same account so a lost phone or passkey never means a lost account.
 */
import React, { useState } from 'react'
import { ArrowLeft, Fingerprint, Loader } from 'lucide-react'
import { AuthError, passkeyAuth, signWithNonce } from '../lib/auth-client'
import { authFromUser } from '../lib/session-restore'
import { useAppStore } from '../store/appStore'
import { getClientKey, clientKeyProblem, explainPasskeyError, passkeyErrorKind } from '../lib/circle-session'
import { createPasskey, loginWithPasskey, signWithPasskeyWallet } from './CirclePasskeyLogin'
import { AuthHeading, F, TEXT2, TEXT3, btnPrimary, btnSecondary, textLink } from './auth/AuthFrame'
import { GoogleAccountLogin } from './GoogleAccountLogin'
import type { AuthUser } from '../lib/auth-client'

interface Props { onBack: () => void }

export function PasskeyAccountLogin({ onBack }: Props) {
  const { setAuth, setActiveView, setShowWelcome } = useAppStore()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Set when no passkey (or no NAN account) was found, so the person can choose to create one.
  const [canCreate, setCanCreate] = useState(false)
  // After a new account is made: hold the result while Google is offered as the way back in.
  const [secure, setSecure] = useState<{ address: string; user: AuthUser } | null>(null)

  const clientKey = getClientKey()

  const finish = (address: string, user: Parameters<typeof authFromUser>[0]) => {
    const next = authFromUser(user, 'passkey', useAppStore.getState().auth)
    setAuth({ ...next, walletAddress: address, walletId: address, circleWalletAddress: address, circleWalletId: address, isPasskeyUser: true })
    setShowWelcome(true)
    setActiveView('home')
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const kind = passkeyErrorKind(e)
      if (e instanceof AuthError) setError(e.message)
      else if (kind === 'cancelled') setError('The passkey prompt was cancelled. Try again.')
      else if (kind === 'domain') setError('This site is not allowed to make passkeys yet: set the Passkey Domain in Circle Console to nanarc.xyz.')
      else if (kind === 'exists') setError('This device already has a passkey for Nαn. Tap "Continue with passkey" to sign in.')
      else setError(explainPasskeyError(msg).slice(0, 320) || 'Passkey did not work. Please try again.')
    } finally { setBusy(false) }
  }

  const keyOrThrow = () => {
    const problem = clientKeyProblem(clientKey)
    if (problem || !clientKey) throw new AuthError(problem ?? 'Passkeys are not set up on this app yet.', 400)
    return clientKey
  }

  const signIn = () => run(async () => {
    const key = keyOrThrow()
    let address: string
    try { address = await loginWithPasskey({ clientKey: key }) } catch (e) {
      // Browsers report "no passkey here" and "you closed the prompt" with the same error, so both lead to the create option.
      if (passkeyErrorKind(e) === 'domain') throw e
      setCanCreate(true)
      setError(passkeyErrorKind(e) === 'cancelled' ? 'No passkey was chosen. Try again, or create a new passkey account.' : 'No passkey found on this device.')
      return
    }
    try {
      const proof = await signWithNonce('passkey', address, message => signWithPasskeyWallet({ clientKey: key, message }))
      const r = await passkeyAuth({ mode: 'login', ...proof })
      finish(address, r.user)
    } catch (e) {
      if (e instanceof AuthError && e.code === 'no_account') { setCanCreate(true); setError('No Nαn account uses this passkey yet.'); return }
      throw e
    }
  })

  const create = () => run(async () => {
    const key = keyOrThrow()
    const address = await createPasskey({ clientKey: key, username: `nan-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}` })
    const proof = await signWithNonce('passkey', address, message => signWithPasskeyWallet({ clientKey: key, message }))
    const r = await passkeyAuth({ mode: 'register', ...proof })
    setSecure({ address, user: r.user })
  })

  if (secure) {
    return (
      <div style={{ fontFamily: F }}>
        <AuthHeading accent="account" sub="Your passkey lives on this device. Confirm with Google so your account is always yours. Next, back up the wallet with a recovery phrase in Settings.">Secure your </AuthHeading>
        <GoogleAccountLogin hideBack onBack={() => finish(secure.address, secure.user)} onSignedIn={user => finish(secure.address, user)} />
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <button onClick={() => finish(secure.address, secure.user)} style={textLink}>Skip for now</button>
        </div>
        <p style={{ fontSize: 12, color: TEXT3, textAlign: 'center', marginTop: 4, lineHeight: 1.5 }}>You can add it later in Settings, then Account security.</p>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: F }}>
      <button onClick={onBack}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 20, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>

      <AuthHeading accent="passkey" sub="Use Face ID, your fingerprint or Windows Hello. No password to remember or steal.">Continue with a </AuthHeading>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <button onClick={() => void signIn()} disabled={busy} style={btnPrimary(busy)}>
          {busy && !canCreate ? <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={20} />}
          <span>Continue with passkey</span>
        </button>
        <button onClick={() => void create()} disabled={busy} style={btnSecondary(busy)}>
          {busy && canCreate ? <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={20} />}
          <span>Create a new passkey account</span>
        </button>
      </div>

      {error && <p role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 12, lineHeight: 1.5 }}>{error}</p>}
      <p style={{ fontSize: 12, color: TEXT3, textAlign: 'center', marginTop: 16, lineHeight: 1.5 }}>
        You can make as many passkey accounts as you like, each with its own Google email. Back each wallet up with a recovery phrase in Settings.
      </p>
    </div>
  )
}
