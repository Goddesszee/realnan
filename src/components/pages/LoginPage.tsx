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
import { AuthFrame, AuthHeading, btnPrimary, btnSecondary, textLink, F, TEXT2, TEXT3 } from '../auth/AuthFrame'
import { AuthError, prefersPasskey, signWithNonce, walletSignIn, type AuthUser } from '../../lib/auth-client'
import { authFromUser, restoreSession } from '../../lib/session-restore'

type LoginMode = 'choose' | 'google' | 'google-wallet' | 'passkey' | 'email' | 'wallet'

/** Coming back from Google's wallet step (a full-page redirect), the wallet screen has to be open to finish it. */
const returningFromGoogleWallet = () => { try { return !!sessionStorage.getItem('nan_g_deviceToken') } catch { return false } }

export function LoginPage() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const { signMessageAsync } = useSignMessage()
  const { setAuth, setActiveView, setShowWelcome } = useAppStore()
  const [mode, setMode] = useState<LoginMode>(() => (returningFromGoogleWallet() ? 'google-wallet' : 'choose'))
  const [more, setMore] = useState(false)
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
    const prev = useAppStore.getState().auth
    setAuth({ ...authFromUser(user, 'google', prev), email: user.email })
    if (!hasWallet) { setFromGoogle(true); setMode('google-wallet'); return }
    void restoreSession().then(enter)
  }

  const wrap = (children: React.ReactNode) => <AuthFrame>{children}</AuthFrame>

  if (mode === 'google') return wrap(<GoogleAccountLogin onBack={() => setMode('choose')} onSignedIn={onGoogleSignedIn} />)
  if (mode === 'google-wallet') return wrap(<CircleGoogleLogin onBack={() => { useAppStore.getState().logout(); setFromGoogle(false); setMode('choose') }} onSuccess={enter} autoStart={fromGoogle} />)
  if (mode === 'passkey') return wrap(<PasskeyAccountLogin onBack={() => setMode('choose')} />)
  if (mode === 'email') return wrap(<CircleEmailLogin onBack={() => setMode('choose')} onSuccess={enter} />)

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
  const googleBtn = (primary: boolean) => (
    <button key="google" onClick={() => setMode('google')} style={primary ? btnPrimary() : btnSecondary()}>
      <GoogleIcon />
      <span>Continue with Google</span>
    </button>
  )
  const passkeyBtn = (primary: boolean) => (
    <button key="passkey" onClick={() => setMode('passkey')} style={primary ? btnPrimary() : btnSecondary()}>
      <Fingerprint size={19} />
      <span>Continue with Passkey</span>
    </button>
  )

  // Google and passkey create accounts; the older ways stay for people who already have a wallet or email login.
  return wrap(
    <div>
      <button onClick={() => setActiveView('landing')}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 20, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>
      <AuthHeading accent={<Wordmark />} sub="Pay anyone with USDC. Sign in or create your account in seconds.">Welcome to </AuthHeading>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {passkeyFirst ? [passkeyBtn(true), googleBtn(false)] : [googleBtn(true), passkeyBtn(false)]}
      </div>

      <p style={{ fontSize: 13, color: TEXT3, textAlign: 'center', margin: '16px 0 0', lineHeight: 1.6 }}>
        Google verifies your email. A passkey needs no email at all.
      </p>

      <div style={{ textAlign: 'center', marginTop: 8 }}>
        {!more && <button onClick={() => setMore(true)} style={textLink}>Use a wallet or email instead</button>}
      </div>
      {more && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
          <button onClick={() => setMode('wallet')} style={btnSecondary()}>
            <Wallet size={18} />
            <span>Connect Wallet</span>
          </button>
          <button onClick={() => setMode('email')} style={btnSecondary()}>
            <MailIcon />
            <span>Continue with Email</span>
          </button>
        </div>
      )}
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

function MailIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2"/>
      <path d="M2 7l10 7 10-7"/>
    </svg>
  )
}
