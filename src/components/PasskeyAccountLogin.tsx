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
import { createPasskey, loginWithPasskey, signWithPasskeyWallet, storedPasskeyAddress } from './CirclePasskeyLogin'
import { AuthHeading, F, TEXT2, TEXT3, btnPrimary, btnSecondary, textLink } from './auth/AuthFrame'
import { GoogleAccountLogin } from './GoogleAccountLogin'
import type { AuthUser } from '../lib/auth-client'

interface Props { onBack: () => void; /** 'login': an account that exists. 'signup': a new account. */ intent?: 'login' | 'signup' }

export function PasskeyAccountLogin({ onBack, intent = 'login' }: Props) {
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

  /** The phone's own error name and message (and where it came from), so a failed prompt can be told apart from a cancelled one. */
  const detail = (e: unknown, step: string) => {
    const err = e as { name?: string; message?: string; cause?: { name?: string; message?: string } } | undefined
    const own = [err?.name, err?.message].filter(Boolean).join(': ')
    const cause = err?.cause ? [err.cause.name, err.cause.message].filter(Boolean).join(': ') : ''
    return `[${step}] ${[own, cause].filter(Boolean).join(' / ')}`.slice(0, 220)
  }

  const run = async (step: string, fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) {
      console.error('[passkey]', step, e)
      const msg = e instanceof Error ? e.message : String(e)
      const kind = passkeyErrorKind(e)
      const why = e instanceof AuthError ? '' : ` (${detail(e, step)})`
      if (e instanceof AuthError) setError(e.message)
      else if (kind === 'cancelled') setError(`The passkey prompt was cancelled. Try again.${why}`)
      else if (kind === 'domain') setError(`This site is not allowed to make passkeys yet: set the Passkey Domain in Circle Console to nanarc.xyz.${why}`)
      else if (kind === 'exists') setError(`This device already has a passkey for Nαn. Tap "Continue with passkey" to sign in.${why}`)
      else setError(`${explainPasskeyError(msg).slice(0, 320) || 'Passkey did not work. Please try again.'}${why}`)
    } finally { setBusy(false) }
  }

  const keyOrThrow = () => {
    const problem = clientKeyProblem(clientKey)
    if (problem || !clientKey) throw new AuthError(problem ?? 'Passkeys are not set up on this app yet.', 400)
    return clientKey
  }

  const signIn = (choose = false) => run('sign-in', async () => {
    const key = keyOrThrow()
    // A passkey this browser used before: one prompt is enough (the one that proves it to the server). No separate "pick a passkey" prompt first.
    if (!choose) {
      const known = await storedPasskeyAddress({ clientKey: key })
      if (known) {
        try {
          const proof = await signWithNonce('passkey', known, message => signWithPasskeyWallet({ clientKey: key, message }))
          const r = await passkeyAuth({ mode: 'login', ...proof })
          finish(known, r.user)
          return
        } catch (e) {
          // The remembered passkey has no Nαn account here: fall through to choosing one. Anything else (a cancelled prompt, no network) is shown as it is.
          if (!(e instanceof AuthError && e.code === 'no_account')) throw e
        }
      }
    }
    let address: string
    try { address = await loginWithPasskey({ clientKey: key }) } catch (e) {
      // Browsers report "no passkey here" and "you closed the prompt" with the same error, so both lead to the create option.
      if (passkeyErrorKind(e) === 'domain') throw e
      setCanCreate(true)
      console.error('[passkey] choose', e)
      setError(`${passkeyErrorKind(e) === 'cancelled' ? 'No passkey was chosen. Try again, or create a new passkey account.' : 'No passkey found on this device.'} (${detail(e, 'choose')})`)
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

  const create = () => run('create', async () => {
    const key = keyOrThrow()
    const address = await createPasskey({ clientKey: key, username: `nan-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}` })
    const proof = await signWithNonce('passkey', address, message => signWithPasskeyWallet({ clientKey: key, message }))
    const r = await passkeyAuth({ mode: 'register', ...proof })
    setSecure({ address, user: r.user })
  })

  if (secure) {
    return (
      <div style={{ fontFamily: F }}>
        <AuthHeading accent="account" sub="Confirm with Google to keep your account yours.">Secure your </AuthHeading>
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

      {intent === 'login'
        ? <AuthHeading accent="passkey" sub="Use Face ID or your fingerprint.">Log in with a </AuthHeading>
        : <AuthHeading accent="passkey" sub="Face ID or your fingerprint. No password to remember.">Create a </AuthHeading>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {intent === 'login' ? (
          <>
            <button onClick={() => void signIn()} disabled={busy} style={btnPrimary(busy)}>
              {busy && !canCreate ? <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={20} />}
              <span>Log in with passkey</span>
            </button>
            {canCreate && (
              <button onClick={() => void create()} disabled={busy} style={btnSecondary(busy)}>
                <Fingerprint size={20} />
                <span>Create a new account instead</span>
              </button>
            )}
            <button onClick={() => void signIn(true)} disabled={busy} style={textLink}>Use a different passkey</button>
          </>
        ) : (
          <>
            <button onClick={() => void create()} disabled={busy} style={btnPrimary(busy)}>
              {busy ? <Loader size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={20} />}
              <span>Create my passkey account</span>
            </button>
            <button onClick={() => void signIn()} disabled={busy} style={textLink}>I already have an account</button>
          </>
        )}
      </div>

      {error && <p role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 12, lineHeight: 1.5 }}>{error}</p>}
      <p style={{ fontSize: 12, color: TEXT3, textAlign: 'center', marginTop: 16, lineHeight: 1.5 }}>
        Back up each wallet with a recovery phrase in Settings.
      </p>
    </div>
  )
}
