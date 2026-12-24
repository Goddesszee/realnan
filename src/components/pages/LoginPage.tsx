import React, { useState, useEffect, useRef } from 'react'
import { ConnectKitButton } from 'connectkit'
import { useAccount, useDisconnect, useSignMessage } from 'wagmi'
import { Wallet, ArrowLeft, Fingerprint, Loader } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { CircleEmailLogin } from '../CircleEmailLogin'
import { CircleGoogleLogin } from '../CircleGoogleLogin'
import { GoogleAccountLogin } from '../GoogleAccountLogin'
import { PasskeyAccountLogin } from '../PasskeyAccountLogin'
import { Wordmark } from '../Wordmark'
import { AuthFrame, AuthHeading, btnPrimary, btnSecondary, textLink, inputStyle, F, TEXT2, TEXT3 } from '../auth/AuthFrame'
import { AuthError, getSession, prefersPasskey, signWithNonce, walletSignIn, type AuthUser } from '../../lib/auth-client'
import { authFromUser, restoreSession } from '../../lib/session-restore'
import { RETURNING_FROM_GOOGLE_WALLET } from '../../lib/google-return'
import { clearAutoStart } from '../../lib/google-trip'

type LoginMode = 'choose' | 'google' | 'google-wallet' | 'passkey' | 'email' | 'wallet'

/** Coming back from Google's wallet step (a full-page redirect), the wallet screen has to be open to finish it. */
const returningFromGoogleWallet = () => RETURNING_FROM_GOOGLE_WALLET

export function LoginPage() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const { signMessageAsync } = useSignMessage()
  const { setAuth, setActiveView, setShowWelcome } = useAppStore()
  const [mode, setMode] = useState<LoginMode>(() => (returningFromGoogleWallet() ? 'google-wallet' : 'choose'))
  const [emailInput, setEmailInput] = useState('')
  const [fromGoogle, setFromGoogle] = useState(false)
  const [walletBusy, setWalletBusy] = useState(false)
  const [walletError, setWalletError] = useState('')
  const signingFor = useRef('')
  const needsWallet = useAppStore(st => !!st.auth?.uid && !st.auth.walletAddress && !st.auth.circleWalletAddress)

  // Signed in with Google but the wallet step never finished (closed the tab, popup blocked): pick up where it stopped.
  useEffect(() => {
    if (needsWallet && mode === 'choose') { setFromGoogle(true); setMode('google-wallet') }
  }, [needsWallet, mode])

  const enter = () => { setShowWelcome(true); setActiveView('home') }

  // A connected browser wallet signs a one-time message from the server. Connecting alone proves nothing.
  useEffect(() => {
    if (mode !== 'wallet' || !isConnected || !address || signingFor.current === address) return
    signingFor.current = address
    setWalletBusy(true); setWalletError('')
    void (async () => {
      try {
        const proof = await signWithNonce('wallet', address, message => signMessageAsync({ message }))
        const r = await walletSignIn(proof)
        const next = authFromUser(r.user, 'wallet', useAppStore.getState().auth)
        setAuth({ ...next, walletAddress: address, walletId: address })
        enter()
      } catch (e) {
        signingFor.current = ''
        setWalletError(e instanceof AuthError ? e.message : 'The wallet did not sign. Please try again.')
        disconnect()
      } finally { setWalletBusy(false) }
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, isConnected, address])

  const onGoogleSignedIn = (user: AuthUser, hasWallet: boolean) => {
    clearAutoStart() // this came from a tap, so one automatic trip to Google is allowed again
    const prev = useAppStore.getState().auth
    setAuth({ ...authFromUser(user, 'google', prev), email: user.email })
    if (!hasWallet) { setFromGoogle(true); setMode('google-wallet'); return }
    void (async () => {
      // A wallet only signs with a live Circle login (its user token and key). If this Google account has a Circle wallet
      // but the server holds no Circle session for it (after signing out, say), Circle's Google login has to run again.
      const s = await getSession()
      if (s?.authenticated && !s.circle && user.methods.includes('circle') && user.methods.includes('google') && !user.methods.includes('passkey')) {
        setFromGoogle(true); setMode('google-wallet'); return
      }
      await restoreSession()
      // The server kept this account's Circle session from last time. If it still refreshes, that is the whole sign-in: no second Google step.
      // If it no longer does (it expired while away), Circle's Google step has to run once more.
      if (s?.authenticated && s.circle) {
        const live = await useAppStore.getState().refreshCircleToken()
        if (!live) { setFromGoogle(true); setMode('google-wallet'); return }
      }
      enter()
    })()
  }

  const wrap = (children: React.ReactNode) => <AuthFrame>{children}</AuthFrame>

  if (mode === 'google') return wrap(<GoogleAccountLogin onBack={() => setMode('choose')} onSignedIn={onGoogleSignedIn} />)
  if (mode === 'google-wallet') return wrap(<CircleGoogleLogin onBack={() => { useAppStore.getState().logout(); setFromGoogle(false); setMode('choose') }} onSuccess={enter} autoStart={fromGoogle} />)
  if (mode === 'passkey') return wrap(<PasskeyAccountLogin onBack={() => setMode('choose')} />)
  if (mode === 'email') return wrap(<CircleEmailLogin initialEmail={emailInput.trim()} onBack={() => setMode('choose')} onSuccess={enter} />)

  if (mode === 'wallet') {
    return wrap(
      <div>
        <button onClick={() => { setMode('choose'); setWalletError(''); signingFor.current = '' }}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 20, padding: 0, fontFamily: F }}>
          <ArrowLeft size={14} /> Back
        </button>
        <AuthHeading accent="wallet" sub="Connect, then sign one free message to prove the wallet is yours.">Connect your </AuthHeading>
        {walletBusy ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: TEXT2, fontSize: 14 }}>
            <Loader size={22} style={{ animation: 'nan-spin 1s linear infinite', marginBottom: 10 }} />
            <div>Approve the signature in your wallet…</div>
          </div>
        ) : (
          <ConnectKitButton.Custom>
            {({ show }) => (
              <button onClick={show} style={btnPrimary()}>
                <Wallet size={18} />
                <span>Connect Wallet</span>
              </button>
            )}
          </ConnectKitButton.Custom>
        )}
        {walletError && <p role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 12, lineHeight: 1.5 }}>{walletError}</p>}
      </div>
    )
  }

  const passkeyFirst = prefersPasskey()
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailInput.trim())
  const method = (key: string, icon: React.ReactNode, label: string, go: () => void) => (
    <button key={key} onClick={go} style={btnSecondary()}>
      {icon}
      <span>{label}</span>
    </button>
  )
  const google = method('google', <GoogleIcon />, 'Continue with Google', () => setMode('google'))
  const passkey = method('passkey', <Fingerprint size={19} color="#0B4FE0" />, 'Continue with passkey', () => setMode('passkey'))

  // One small card: Google or a passkey (these create the account), or an email code or a wallet you already had.
  return wrap(
    <div>
      <button onClick={() => setActiveView('landing')}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 13.5, marginBottom: 6, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>
      <AuthHeading accent={<Wordmark />} sub="Google or a passkey creates your account.">Welcome to </AuthHeading>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {passkeyFirst ? [passkey, google] : [google, passkey]}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '12px 0 10px' }}>
        <div style={{ flex: 1, height: 1, background: '#E6EAF1' }} />
        <span style={{ fontSize: 11.5, color: TEXT3, fontWeight: 600, letterSpacing: '0.08em' }}>OR</span>
        <div style={{ flex: 1, height: 1, background: '#E6EAF1' }} />
      </div>

      <input type="email" inputMode="email" autoComplete="email" value={emailInput} onChange={e => setEmailInput(e.target.value)}
        placeholder="Email address" aria-label="Email address" style={inputStyle} />
      <button onClick={() => setMode('email')} disabled={!validEmail}
        style={{ ...btnPrimary(!validEmail), marginTop: 8, opacity: validEmail ? 1 : 0.45, boxShadow: validEmail ? '0 6px 18px rgba(11,79,224,0.30)' : 'none' }}>
        Continue with email
      </button>

      <div style={{ textAlign: 'center', marginTop: 8 }}>
        <button onClick={() => setMode('wallet')} style={{ ...textLink, display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 14, padding: '6px 0' }}>
          <Wallet size={15} /> Connect a wallet
        </button>
      </div>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" fill="none">
      <path d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" fill="#FFC107"/>
      <path d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" fill="#FF3D00"/>
      <path d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" fill="#4CAF50"/>
      <path d="M43.611 20.083H42V20H24v8h11.303a11.966 11.966 0 01-4.087 5.571l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" fill="#1976D2"/>
    </svg>
  )
}

