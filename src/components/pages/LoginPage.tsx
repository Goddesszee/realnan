import React, { useState, useEffect, useRef } from 'react'
import { ConnectKitButton } from 'connectkit'
import { useAccount, useDisconnect, useSignMessage } from 'wagmi'
import { Wallet, ArrowLeft, Fingerprint, Loader } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { CircleEmailLogin } from '../CircleEmailLogin'
import { CircleGoogleLogin } from '../CircleGoogleLogin'
import { GoogleAccountLogin } from '../GoogleAccountLogin'
import { PasskeyAccountLogin } from '../PasskeyAccountLogin'
import { AuthError, prefersPasskey, signWithNonce, walletSignIn, type AuthUser } from '../../lib/auth-client'
import { authFromUser, restoreSession } from '../../lib/session-restore'

const F     = "'DM Sans', -apple-system, sans-serif"
const BLUE  = 'var(--nan-blue)'
const TEXT  = 'var(--nan-text)'
const TEXT2 = '#8A8F9E'
const TEXT3 = '#50556A'
const SURFACE = 'var(--nan-surface)'
const BORDER  = 'var(--nan-bdr2)'
const BG    = 'var(--nan-bg)'

type LoginMode = 'choose' | 'google' | 'google-wallet' | 'passkey' | 'email' | 'wallet'

/** Coming back from Google's wallet step (a full-page redirect), the wallet screen has to be open to finish it. */
const returningFromGoogleWallet = () => { try { return !!sessionStorage.getItem('nan_g_deviceToken') } catch { return false } }

export function LoginPage() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const { signMessageAsync } = useSignMessage()
  const { setAuth, setActiveView, setShowWelcome } = useAppStore()
  const [mode, setMode] = useState<LoginMode>(() => (returningFromGoogleWallet() ? 'google-wallet' : 'choose'))
  const [walletBusy, setWalletBusy] = useState(false)
  const [walletError, setWalletError] = useState('')
  const signingFor = useRef('')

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
    if (!hasWallet) { setMode('google-wallet'); return }
    void restoreSession().then(enter)
  }

  const wrap = (children: React.ReactNode) => (
    <div style={{
      minHeight: '100dvh', background: BG, fontFamily: F,
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      overflowY: 'auto',
      padding: 'max(env(safe-area-inset-top,0px),32px) 20px max(env(safe-area-inset-bottom,0px),32px)',
    }}>
      <div style={{ width: '100%', maxWidth: 380, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {children}
      </div>
      <p style={{ fontSize: 11, color: TEXT3, marginTop: 24, textAlign: 'center' }}>
        Arc · Circle USDC
      </p>
    </div>
  )

  if (mode === 'google') return wrap(<GoogleAccountLogin onBack={() => setMode('choose')} onSignedIn={onGoogleSignedIn} />)
  if (mode === 'google-wallet') return wrap(<CircleGoogleLogin onBack={() => setMode('choose')} onSuccess={enter} />)
  if (mode === 'passkey') return wrap(<PasskeyAccountLogin onBack={() => setMode('choose')} />)
  if (mode === 'email') return wrap(<CircleEmailLogin onBack={() => setMode('choose')} onSuccess={enter} />)

  if (mode === 'wallet') {
    return wrap(
      <div>
        <button onClick={() => { setMode('choose'); setWalletError(''); signingFor.current = '' }}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
            cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 28, padding: 0, fontFamily: F }}>
          <ArrowLeft size={14} /> Back
        </button>
        <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', marginBottom: 6, color: TEXT }}>
          Connect your wallet
        </h2>
        <p style={{ fontSize: 14, color: TEXT2, marginBottom: 22 }}>
          Connect, then sign one free message to prove the wallet is yours.
        </p>
        {walletBusy ? (
          <div style={{ textAlign: 'center', padding: '20px 0', color: TEXT2, fontSize: 14 }}>
            <Loader size={22} style={{ animation: 'nan-spin 1s linear infinite', marginBottom: 10 }} />
            <div>Approve the signature in your wallet…</div>
          </div>
        ) : (
          <ConnectKitButton.Custom>
            {({ show }) => (
              <button onClick={show} style={btnS(BLUE, '#fff')}>
                <Wallet size={17} />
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
    <button key="google" onClick={() => setMode('google')} style={primary ? btnS(BLUE, '#fff') : btnS(SURFACE, TEXT, BORDER)}>
      <GoogleIcon />
      <span>Continue with Google</span>
    </button>
  )
  const passkeyBtn = (primary: boolean) => (
    <button key="passkey" onClick={() => setMode('passkey')} style={primary ? btnS(BLUE, '#fff') : btnS(SURFACE, TEXT, BORDER)}>
      <Fingerprint size={17} />
      <span>Continue with Passkey</span>
    </button>
  )

  // Choose mode: Google and passkey create accounts; the older ways stay for people who already have a wallet or email login.
  return wrap(
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ marginBottom: 16, textAlign: 'center' }}>
        <div style={{ fontSize: 28, fontWeight: 700, color: TEXT, letterSpacing: '-0.03em', lineHeight: 1.1 }}>NAN</div>
        <div style={{ fontSize: 13, color: TEXT2, marginTop: 6 }}>Pay with USDC on Arc</div>
      </div>

      {passkeyFirst ? [passkeyBtn(true), googleBtn(false)] : [googleBtn(true), passkeyBtn(false)]}

      <p style={{ fontSize: 12, color: TEXT3, textAlign: 'center', margin: '4px 0 0', lineHeight: 1.6 }}>
        New here? Google or a passkey creates your account. Your email is verified and tied to it.
      </p>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '10px 0 2px' }}>
        <div style={{ flex: 1, height: 1, background: BORDER }} />
        <span style={{ fontSize: 12, color: TEXT3, fontWeight: 500 }}>other ways to sign in</span>
        <div style={{ flex: 1, height: 1, background: BORDER }} />
      </div>

      <button onClick={() => setMode('wallet')} style={btnS(SURFACE, TEXT, BORDER)}>
        <Wallet size={17} />
        <span>Connect Wallet</span>
      </button>
      <button onClick={() => setMode('email')} style={btnS(SURFACE, TEXT, BORDER)}>
        <MailIcon />
        <span>Continue with Email</span>
      </button>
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

function btnS(bg: string, color: string, borderColor?: string): React.CSSProperties {
  return {
    width: '100%', padding: '13px 20px',
    background: bg, color,
    border: borderColor ? `1px solid ${borderColor}` : 'none',
    borderRadius: 12, fontSize: 15, fontWeight: 600,
    cursor: 'pointer', fontFamily: F,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
    transition: 'opacity 0.15s', letterSpacing: '-0.01em',
  }
}
