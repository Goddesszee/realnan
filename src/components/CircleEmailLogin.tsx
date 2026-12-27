/**
 * Circle User-Controlled Wallet — Email OTP login
 *
 * Strictly follows the Circle reference implementation:
 * https://developers.circle.com/wallets/user-controlled/create-user-wallets-with-email
 *
 * Step 1  Enter email → handleRequestOtp  → POST /api/wallet (action=request-otp)
 *         Returns deviceToken, deviceEncryptionKey, otpToken → fed into sdk.updateConfigs
 * Step 2  Tap "Enter code" → handleVerifyOtp → sdk.verifyOtp()
 *         Circle popup opens. User enters OTP. SDK fires onLoginComplete(err, result).
 *         onLoginComplete ONLY stores result in loginResultRef and advances step.
 *         No async work, no changing deps — SDK is never recreated.
 * Step 3  onLoginComplete fires → handleInitializeUser → POST /api/wallet (action=initialize)
 *         code 155106 = existing user → skip to step 4 (load wallets)
 *         otherwise → returns challengeId
 * Step 4  sdk.setAuthentication + sdk.execute(challengeId) → wallet created
 *         → handleFinishAuth → GET /api/wallet → onSuccess
 */

import React, { useState, useEffect, useRef } from 'react'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { useAppStore } from '../store/appStore'
import { executeWithGuard } from '../lib/circle-execute'
import { fetchPrimaryWallet } from '../lib/circle-session'
import { bindCircleLogin } from '../lib/session-restore'
import { AuthError, bindBizCircle, pingSession } from '../lib/auth-client'
import { explainNoSession, rememberBusinessWallet, setBizCreds, signInAgain } from '../lib/business-wallet'
import { ArrowLeft, ArrowRight, Loader, Mail } from 'lucide-react'

const F     = "'DM Sans', -apple-system, sans-serif"
const BLUE  = 'var(--nan-blue)'
const TEXT  = 'var(--nan-text)'
const TEXT2 = '#8A8F9E'
const TEXT3 = '#50556A'
const SURF  = 'var(--nan-surface)'
const BDR   = 'var(--nan-bdr2)'

const CIRCLE_APP_ID = import.meta.env.VITE_CIRCLE_APP_ID as string | undefined

type Step = 'email' | 'otp_sent' | 'verifying' | 'wallet_setup' | 'done' | 'error'

interface LoginResult { userToken: string; encryptionKey: string; refreshToken?: string }
interface OtpTokens   { deviceToken: string; deviceEncryptionKey: string; otpToken: string }

interface Props {
  onBack?: () => void
  /** An email already typed on the sign-in card, so it is not asked for twice. */
  initialEmail?: string
  /** 'business': this is the business wallet's own Circle account (passkey and browser-wallet sign-ins). It is saved beside the account and never replaces the person's sign-in. */
  mode?: 'login' | 'business'
  /** When the email already belongs to an account that signs in another way, these let the person go straight to that way. */
  onUseGoogle?: () => void
  onUsePasskey?: () => void
  onSuccess: (walletAddress: string, userToken: string, email: string, encryptionKey?: string) => void
}

export function CircleEmailLogin({ onBack, onSuccess, initialEmail, mode = 'login', onUseGoogle, onUsePasskey }: Props) {
  const { setAuth, profile } = useAppStore()

  // Refs — never cause re-renders, safe to use inside SDK callbacks
  const sdkRef          = useRef<W3SSdk | null>(null)
  const loginResultRef  = useRef<LoginResult | null>(null)
  const otpTokensRef    = useRef<OtpTokens | null>(null)
  const emailRef        = useRef('')
  const sendRef         = useRef<() => Promise<void>>()
  const encKeyRef       = useRef<string | undefined>()
  const onSuccessRef    = useRef(onSuccess)
  const setAuthRef      = useRef(setAuth)
  const loginCbRef      = useRef<((err: unknown, result: unknown) => void) | null>(null)
  const cfgRef          = useRef<Parameters<W3SSdk['updateConfigs']>[0] | undefined>()
  const watchRef        = useRef<ReturnType<typeof setInterval> | null>(null)

  // Keep refs in sync with latest props/store without changing SDK deps
  useEffect(() => { onSuccessRef.current = onSuccess }, [onSuccess])
  useEffect(() => { setAuthRef.current   = setAuth   }, [setAuth])

  const [email,     setEmail]     = useState(initialEmail ?? '')
  const [step,      setStep]      = useState<Step>('email')
  const [error,     setError]     = useState('')
  const [loading,   setLoading]   = useState(false)
  // The server said this email already belongs to an account that signs in with Google or a passkey.
  const [taken,     setTaken]     = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [trace,     setTrace]     = useState('')
  // Business setup only: the server ended the sign-in, so the wallet could not be saved to the account.
  const [signedOut, setSignedOut] = useState(false)
  const traceRef      = useRef<((e: MessageEvent) => void) | null>(null)

  useEffect(() => () => {
    if (watchRef.current) clearInterval(watchRef.current)
    if (traceRef.current) window.removeEventListener('message', traceRef.current)
  }, [])

  // Keep emailRef in sync with controlled input
  useEffect(() => { emailRef.current = email }, [email])

  // Business setup: the sign-in is checked and kept open while the person fetches the code (reading an email can take a while).
  // If the server has already ended it, say so now instead of after the code is typed.
  useEffect(() => {
    if (mode !== 'business') return
    const beat = () => {
      pingSession().catch(e => {
        if (e instanceof AuthError && e.code === 'no_session') { void explainNoSession().then(why => { setSignedOut(why.signedOut); setError(why.message); setStep(s => (s === 'done' ? s : 'error')) }) }
      })
    }
    beat()
    const id = setInterval(beat, 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') beat() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
  }, [mode])

  // ── Step 4b: load wallets and call onSuccess ──────────────────────────────
  const handleFinishAuth = async (userToken: string, encryptionKey?: string) => {
    setStep('wallet_setup')
    setStatusMsg('Loading your wallet…')
    if (encryptionKey) encKeyRef.current = encryptionKey
    try {
      // First-time users: the wallet is created asynchronously — wait for it to show up.
      const wallet = await fetchPrimaryWallet(userToken)
      if (!wallet) throw new Error('Your wallet is still being created. Please wait a few seconds and tap Try again.')
      const addr   = wallet.address
      const wid    = wallet.id
      const ek     = encKeyRef.current
      const em     = emailRef.current
      const refreshToken = loginResultRef.current?.refreshToken
      let deviceId: string | undefined
      try { deviceId = await sdkRef.current?.getDeviceId() } catch { /* optional */ }
      // The server checks the Circle session itself and sets the signed-in cookie. Without it there is no sign-in.
      if (mode === 'business') {
        // The business wallet's own Circle account: the server checks it with Circle and keeps it beside the signed-in account.
        const saved = await bindBizCircle({ userToken, refreshToken, deviceId })
        rememberBusinessWallet({ walletId: saved.walletId, address: saved.address, session: 'biz' })
        setBizCreds({ userToken, encryptionKey: ek })
        setStep('done')
        onSuccessRef.current(saved.address, userToken, em, ek)
        return
      }
      const bound = await bindCircleLogin({ userToken, refreshToken, deviceId })
      setAuthRef.current({
        email:               bound.user.email || em,
        uid:                 bound.user.uid,
        legacy:              bound.user.legacy,
        sessionToken:        bound.user.uid,
        userToken,
        encryptionKey:       ek,
        refreshToken,
        deviceId,
        circleWalletAddress: addr,
        circleWalletId:      wid,
        walletAddress:       addr,
        walletId:            wid,
      })
      setStep('done')
      onSuccessRef.current(addr, userToken, em, ek)
    } catch (e) {
      if (mode === 'business' && e instanceof AuthError && e.code === 'no_session') { const why = await explainNoSession(); setSignedOut(why.signedOut); setError(why.message); setStep('error'); return }
      setError(e instanceof Error ? e.message : 'Could not load wallet. Please try again.')
      setStep('error')
    }
  }

  // ── Step 4a: execute wallet creation challenge ────────────────────────────
  const handleCreateWallet = (loginRes: LoginResult, challengeId: string) => {
    const sdk = sdkRef.current
    if (!sdk) { setError('SDK not ready. Please refresh.'); setStep('error'); return }
    setStatusMsg('Complete wallet setup in the popup…')
    sdk.setAuthentication({ userToken: loginRes.userToken, encryptionKey: loginRes.encryptionKey })
    executeWithGuard(sdk, challengeId, (execErr) => {
      if (execErr) {
        const msg = execErr instanceof Error ? execErr.message : String(execErr)
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('155106')) {
          void handleFinishAuth(loginRes.userToken, loginRes.encryptionKey)
          return
        }
        setError('Wallet setup failed. Please try again.')
        setStep('error')
        return
      }
      void handleFinishAuth(loginRes.userToken, loginRes.encryptionKey)
    })
  }

  // ── Step 3: initialize user ───────────────────────────────────────────────
  const handleInitializeUser = async (loginRes: LoginResult) => {
    setStep('wallet_setup')
    setStatusMsg('Setting up your account…')
    try {
      const res  = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'initialize', userToken: loginRes.userToken }),
      })
      const data = await res.json() as { challengeId?: string; code?: number; error?: string }

      // Existing user (error 155106) — load wallets directly
      if (data.code === 155106) {
        await handleFinishAuth(loginRes.userToken, loginRes.encryptionKey)
        return
      }
      if (data.error?.toLowerCase().includes('already') || data.error?.toLowerCase().includes('initialized')) {
        await handleFinishAuth(loginRes.userToken, loginRes.encryptionKey)
        return
      }
      if (data.error || !data.challengeId) {
        throw new Error(data.error ?? 'Wallet initialization failed')
      }

      // New user — execute wallet creation challenge
      handleCreateWallet(loginRes, data.challengeId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Setup error. Please try again.')
      setStep('error')
    }
  }

  // ── SDK init — stable empty deps, onLoginComplete never causes re-init ────
  // Per Circle reference: SDK created once. onLoginComplete ONLY stores the
  // result and advances the step — no async calls, no changing deps.
  useEffect(() => {
    const appId = CIRCLE_APP_ID ?? 'pending-configuration'

    const onLoginComplete = (err: unknown, result: unknown) => {
      if (!err && watchRef.current) { clearInterval(watchRef.current); watchRef.current = null }
      if (err) {
        const msg = err instanceof Error ? err.message : JSON.stringify(err)
        // "already initialized" error still gives us a valid userToken
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('155106')) {
          const res = result as LoginResult | undefined
          if (res?.userToken) {
            loginResultRef.current = res
            void handleFinishAuth(res.userToken, res.encryptionKey)
            return
          }
        }
        // Circle keeps its popup open on a wrong code — stay on this screen, let them retype
        if (document.getElementById('sdkIframe')) {
          setStatusMsg(`${msg || 'Verification failed'}. Please try again in the popup.`)
          return
        }
        setError('Verification failed. Please check your code and try again.')
        setStep('otp_sent')
        return
      }
      const res = result as LoginResult
      loginResultRef.current = res
      // Advance to initialize — async work done outside this callback
      void handleInitializeUser(res)
    }

    loginCbRef.current = onLoginComplete
    // W3SSdk is a SINGLETON: if another component (e.g. AgentWalletExperience, created
    // at module load) built it first, this constructor returns THAT instance and drops
    // onLoginComplete — so the callback is re-registered via updateConfigs() before
    // sendOtp / verifyOtp below.
    const sdk = new W3SSdk({ appSettings: { appId } }, onLoginComplete)
    sdkRef.current = sdk

    // Eagerly establish device session per Circle docs
    // An email typed on the sign-in card: ask Circle to send the code straight away.
    void sdk.getDeviceId().then(() => { if (initialEmail && /.+@.+\..+/.test(initialEmail)) void sendRef.current?.() }).catch(() => undefined)

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // STABLE empty deps — SDK never recreated

  // ── Step 1: send OTP ──────────────────────────────────────────────────────
  const sendOtp = async () => {
    if (!email.trim()) return
    setLoading(true); setError(''); setTaken(false)

    const sdk = sdkRef.current
    if (!sdk) { setError('SDK not ready. Please refresh the page.'); setLoading(false); return }

    let deviceId: string
    try {
      deviceId = await sdk.getDeviceId()
    } catch {
      setError('Could not initialise Circle SDK. Please refresh the page.')
      setLoading(false)
      return
    }

    try {
      const res  = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request-otp', deviceId, email: email.trim(), ...(mode === 'login' ? { purpose: 'login' } : {}) }),
      })
      const data = await res.json() as OtpTokens & { error?: string; code?: string }
      if (data.code === 'email_taken') setTaken(true)
      if (data.error) throw new Error(data.error)

      otpTokensRef.current = data

      cfgRef.current = {
        appSettings: { appId: CIRCLE_APP_ID ?? 'pending-configuration' },
        loginConfigs: {
          deviceToken:         data.deviceToken,
          deviceEncryptionKey: data.deviceEncryptionKey,
          otpToken:            data.otpToken,
        },
      }
      sdk.updateConfigs(cfgRef.current, loginCbRef.current as never)
      setStep('otp_sent')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send code. Please check your email address.')
    } finally {
      setLoading(false)
    }
  }

  sendRef.current = sendOtp

  // ── Step 2: open Circle OTP popup ────────────────────────────────────────
  const stopTrace = () => {
    if (traceRef.current) { window.removeEventListener('message', traceRef.current); traceRef.current = null }
  }
  const startTrace = () => {
    stopTrace(); setTrace('')
    const fn = (e: MessageEvent) => {
      if (e.origin !== 'https://pw-auth.circle.com') return
      const keys = Object.keys((e.data ?? {}) as object).filter(k => k !== 'w3s')
      if (keys.length) setTrace(t => (t ? t + ' → ' : '') + keys.join(','))
    }
    traceRef.current = fn
    window.addEventListener('message', fn)
  }
  const stopWatch = () => { if (watchRef.current) { clearInterval(watchRef.current); watchRef.current = null } }

  const verifyOtp = () => {
    if (!otpTokensRef.current) { setError('Please request a code first.'); return }
    const sdk = sdkRef.current
    if (!sdk) { setError('SDK not ready. Please refresh the page.'); return }

    setError('')
    loginResultRef.current = null
    setStep('verifying')
    setStatusMsg('Waiting for verification…')

    // The Circle SDK reports verifyOtp() network errors / popup errors to its
    // *challenge* callback (onComplete), NOT onLoginComplete — so without this
    // they are swallowed and the UI spins forever.
    ;(sdk as unknown as { onComplete?: (e: unknown, r: unknown) => void }).onComplete = (err: unknown) => {
      if (!err || loginResultRef.current) return
      stopWatch()
      const e = err as { code?: number; message?: string }
      console.error('[CircleEmailLogin] verifyOtp error', err)
      setError(`Verification failed${e?.code ? ` (code ${e.code})` : ''}${e?.message ? `: ${e.message}` : ''}. Check VITE_CIRCLE_APP_ID and try again.`)
      setStep('otp_sent')
    }

    // re-claim the singleton SDK's login callback right before opening the popup
    if (cfgRef.current && loginCbRef.current) sdk.updateConfigs(cfgRef.current, loginCbRef.current)
    startTrace()
    sdk.verifyOtp()

    // Popup closed (or never appeared) without a result → don't spin forever
    stopWatch()
    const started = Date.now()
    let seen = false
    watchRef.current = setInterval(() => {
      const el = document.getElementById('sdkIframe')
      if (el) seen = true
      const closed = seen && !el
      const neverOpened = !seen && Date.now() - started > 15000
      if (!closed && !neverOpened) return
      // give the success callback a moment to land before declaring failure
      setTimeout(() => {
        if (loginResultRef.current) return
        stopWatch()
        setError(closed
          ? 'Verification was closed before finishing. Tap the button to try again.'
          : 'The verification popup did not open. Check that VITE_CIRCLE_APP_ID is correct, then try again.')
        setStep('otp_sent')
      }, 1500)
      stopWatch()
    }, 400)
  }

  const notConfigured = !CIRCLE_APP_ID

  return (
    <div style={{ width: '100%', maxWidth: 380, margin: '0 auto', fontFamily: F }}>

      {onBack && step === 'email' && (
        <button onClick={onBack}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
            cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 28, padding: 0, fontFamily: F }}>
          <ArrowLeft size={14} /> Back
        </button>
      )}

      {/* ── email entry ──────────────────────────────────────────────────── */}
      {step === 'email' && (
        <>
          <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', marginBottom: 6, color: TEXT }}>
            {mode === 'business' ? 'Create your business wallet' : 'Enter your email'}
          </h2>
          <p style={{ fontSize: 14, color: TEXT2, marginBottom: 22, lineHeight: 1.55 }}>
            {mode === 'business' ? (
              <>Enter your email, then choose a PIN.</>
            ) : (
              <>Enter your email to sign in or create your wallet.</>
            )}
          </p>

          {notConfigured && (
            <div style={{ background: 'rgba(255,180,0,0.1)', border: '1px solid rgba(255,180,0,0.3)',
              borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#F59E0B', lineHeight: 1.5 }}>
              Add <code>VITE_CIRCLE_APP_ID</code> and <code>CIRCLE_USER_CONTROLLED_API_KEY</code> in Vercel to activate live email login.
            </div>
          )}

          <div style={{ position: 'relative', marginBottom: 12 }}>
            <Mail size={15} color={TEXT3} style={{ position: 'absolute', left: 14, top: '50%',
              transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && void sendOtp()}
              autoFocus
              style={{ ...inputS, paddingLeft: 40 }}
            />
          </div>

          {error && <p style={errS}>{error}</p>}

          {taken && (onUseGoogle || onUsePasskey) && (
            <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
              {onUseGoogle && (
                <button onClick={onUseGoogle} style={{ ...btnS(SURF, TEXT, BDR), flex: 1 }}>Use Google</button>
              )}
              {onUsePasskey && (
                <button onClick={onUsePasskey} style={{ ...btnS(SURF, TEXT, BDR), flex: 1 }}>Use passkey</button>
              )}
            </div>
          )}

          <button
            onClick={() => void sendOtp()}
            disabled={loading || !email.trim()}
            style={btnS(loading || !email.trim() ? SURF : BLUE,
              loading || !email.trim() ? TEXT3 : '#fff',
              loading || !email.trim() ? BDR : undefined)}
          >
            {loading
              ? <><Loader size={15} style={{ animation: 'nan-spin 1s linear infinite' }} /> Sending…</>
              : <><ArrowRight size={15} /> Continue</>}
          </button>
        </>
      )}

      {/* ── OTP sent ─────────────────────────────────────────────────────── */}
      {step === 'otp_sent' && (
        <>
          <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', marginBottom: 6, color: TEXT }}>
            Check your inbox
          </h2>
          <p style={{ fontSize: 14, color: TEXT2, marginBottom: 22, lineHeight: 1.55 }}>
            A verification code was sent to <strong style={{ color: TEXT }}>{email}</strong>.<br />
            Tap below to enter your code.
          </p>

          <div style={{ background: 'rgba(18,89,245,0.08)', border: '1px solid rgba(18,89,245,0.2)',
            borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: BLUE, lineHeight: 1.5 }}>
            Code sent. Check inbox and spam folder.
          </div>

          {error && <p style={errS}>{error}</p>}

          <button onClick={verifyOtp} style={btnS(BLUE, '#fff')}>
            Enter verification code →
          </button>

          <button onClick={() => void sendOtp()}
            style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer',
              color: TEXT2, fontSize: 13, marginTop: 14, fontFamily: F, textDecoration: 'underline' }}>
            Resend code
          </button>

          <button onClick={() => { setStep('email'); setError('') }}
            style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer',
              color: TEXT3, fontSize: 12, marginTop: 8, fontFamily: F }}>
            ← Use a different email
          </button>
        </>
      )}

      {/* ── verifying / wallet setup ──────────────────────────────────────── */}
      {(step === 'verifying' || step === 'wallet_setup') && (
        <div style={{ textAlign: 'center', padding: '40px 0' }}>
          <Loader size={30} color={BLUE} style={{ animation: 'nan-spin 1s linear infinite', marginBottom: 18 }} />
          <p style={{ fontSize: 15, color: TEXT2, lineHeight: 1.6 }}>
            {step === 'verifying' ? 'Waiting for verification…' : statusMsg || 'Setting up your wallet…'}
          </p>
          {step === 'verifying' && trace && (
            <p style={{ fontSize: 11, color: TEXT3, marginTop: 10, wordBreak: 'break-word' }}>Circle: {trace}</p>
          )}
          {step === 'verifying' && (
            <button onClick={() => { stopWatch(); document.getElementById('sdkIframe')?.remove(); setStep('otp_sent') }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: TEXT2,
                fontSize: 13, marginTop: 14, fontFamily: F, textDecoration: 'underline' }}>
              Cancel
            </button>
          )}
          {step === 'wallet_setup' && statusMsg.includes('popup') && (
            <p style={{ fontSize: 12, color: TEXT3, marginTop: 8 }}>
              Complete the steps in the Circle popup to finish.
            </p>
          )}
        </div>
      )}

      {/* ── success ──────────────────────────────────────────────────────── */}
      {step === 'done' && (
        <div style={{ textAlign: 'center', padding: '40px 0' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(16,185,129,0.12)',
            border: '2px solid rgba(16,185,129,0.4)', display: 'flex', alignItems: 'center',
            justifyContent: 'center', margin: '0 auto 18px', fontSize: 24 }}>✓</div>
          <p style={{ fontSize: 17, fontWeight: 600, color: TEXT, marginBottom: 4 }}>
            {profile.displayName ? `Welcome back, ${profile.displayName}!` : 'Wallet ready!'}
          </p>
          <p style={{ fontSize: 13, color: TEXT2 }}>Taking you in…</p>
        </div>
      )}

      {/* ── error ────────────────────────────────────────────────────────── */}
      {step === 'error' && (
        <>
          <p style={errS}>{error}</p>
          {signedOut
            ? <button onClick={signInAgain} style={{ ...btnS(BLUE, '#fff'), marginTop: 16 }}>Sign in again</button>
            : <button onClick={() => { setStep('email'); setError(''); loginResultRef.current = null; otpTokensRef.current = null }}
                style={{ ...btnS(SURF, TEXT, BDR), marginTop: 16 }}>
                Try again
              </button>}
        </>
      )}
    </div>
  )
}

function btnS(bg: string, color: string, bdr?: string): React.CSSProperties {
  return {
    width: '100%', padding: '13px 20px',
    background: bg, color,
    border: bdr ? `1px solid ${bdr}` : 'none',
    borderRadius: 12, fontSize: 15, fontWeight: 600,
    cursor: 'pointer', fontFamily: F,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    transition: 'opacity 0.15s', letterSpacing: '-0.01em',
  }
}

const inputS: React.CSSProperties = {
  width: '100%', padding: '13px 16px',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 12, fontSize: 16, fontFamily: F,
  color: '#F2F3F5', background: '#13151A', outline: 'none',
  boxSizing: 'border-box',
}

const errS: React.CSSProperties = {
  fontSize: 13, color: '#EF4444', marginTop: 8, marginBottom: 8, lineHeight: 1.5,
}
