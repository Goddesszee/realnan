/**
 * Circle User-Controlled Wallet — Google social login
 *
 * Prerequisites (Vercel env vars):
 *   CIRCLE_USER_CONTROLLED_API_KEY  — Circle API key
 *   VITE_CIRCLE_APP_ID              — App ID from Circle Console → Wallets → User Controlled → Configurator
 *   VITE_GOOGLE_CLIENT_ID           — Google OAuth client ID
 *
 * Circle Console setup:
 *   Wallets → User Controlled → Configurator → Authentication Methods → Social Logins → Google
 *   Paste your Google Client ID there. Authorized redirect URI must include this app's origin.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { SocialLoginProvider } from '@circle-fin/w3s-pw-web-sdk/dist/src/types'
import { useAppStore } from '../store/appStore'
import { executeWithGuard } from '../lib/circle-execute'
import { fetchPrimaryWallet } from '../lib/circle-session'
import { bindCircleLogin } from '../lib/session-restore'
import { AuthError } from '../lib/auth-client'
import { autoStartUsed, clearAutoStart, markAutoStart, tripClear, tripGet, tripSet } from '../lib/google-trip'
import { GOOGLE_TRIP_CAME_BACK_EMPTY, RETURNING_FROM_GOOGLE_WALLET } from '../lib/google-return'
import { ArrowLeft, Loader } from 'lucide-react'

const F     = "'DM Sans', -apple-system, sans-serif"
const BLUE  = 'var(--nan-blue)'
const TEXT  = 'var(--nan-text)'
const TEXT2 = '#8A8F9E'
const TEXT3 = '#50556A'
const SURFACE = 'var(--nan-surface)'
const BORDER  = 'var(--nan-bdr2)'

const CIRCLE_APP_ID    = import.meta.env.VITE_CIRCLE_APP_ID     as string | undefined
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID  as string | undefined

interface LoginResult { userToken: string; encryptionKey: string; refreshToken?: string }

type Step = 'idle' | 'waiting' | 'creating' | 'done' | 'error'

interface Props {
  onBack: () => void
  onSuccess: (walletAddress: string, userToken: string, email: string) => void
  /** Start Circle's Google step straight away (used right after the Google account sign-in, so it is one flow). */
  autoStart?: boolean
}

const clearDeviceKeys = () => { tripClear(); clearAutoStart() }

export function CircleGoogleLogin({ onBack, onSuccess, autoStart }: Props) {
  const { setAuth, profile } = useAppStore()
  const sdkRef     = useRef<W3SSdk | null>(null)
  const googleCbRef = useRef<never>()
  const loginRes   = useRef<LoginResult | null>(null)
  const startRef   = useRef<(quiet?: boolean) => Promise<void>>()
  // Callbacks and the one-time start live in refs so the login effect below runs once. Before, it re-ran on every
  // render of the sign-in page, which could start two Google logins with two device tokens, and Circle then rejects the token.
  const onSuccessRef = useRef(onSuccess)
  const startedRef  = useRef(false)
  // True when this page load is the return from a quiet (no prompt) try. If Google could not answer quietly, the loud one runs next, once.
  const quietTryRef = useRef(tripGet('nan_g_silent') === '1')
  const watchRef    = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => { onSuccessRef.current = onSuccess }, [onSuccess])

  // Device tokens are kept in cookies (Circle's guide) so they survive the OAuth redirect
  const [step,    setStep]   = useState<Step>('idle')
  const [error,   setError]  = useState(() => GOOGLE_TRIP_CAME_BACK_EMPTY ? 'Google sent you back without finishing the sign-in. Tap the button to try again.' : '')
  const [loading, setLoading] = useState(false)

  // ── load wallets and finish auth ────────────────────────────────────────────
  const finishAuth = useCallback(async (userToken: string, encryptionKey?: string, refreshToken?: string) => {
    try {
      const wallet = await fetchPrimaryWallet(userToken)
      if (!wallet) throw new Error('wallet pending')
      const addr   = wallet.address
      let deviceId: string | undefined
      // The device id was saved before the trip to Google. Asking the SDK again is only a fallback.
      deviceId = tripGet('nan_g_deviceId') || undefined
      if (!deviceId) { try { deviceId = await sdkRef.current?.getDeviceId() } catch { /* optional */ } }
      // The server checks the Circle session, ties this wallet to the signed-in Google account, and keeps the refresh token sealed.
      const bound = await bindCircleLogin({ userToken, refreshToken, deviceId })
      const prev = useAppStore.getState().auth
      setAuth({ ...prev, email: bound.user.email || prev?.email || '', uid: bound.user.uid, legacy: bound.user.legacy, sessionToken: bound.user.uid, userToken, encryptionKey, circleWalletAddress: addr, circleWalletId: wallet?.id ?? '', walletAddress: addr, walletId: wallet?.id ?? '' })
      // Circle's one-time device login secrets are not needed any more.
      tripClear(); clearAutoStart()
      setStep('done')
      onSuccessRef.current(addr, userToken, '')
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Your wallet is still being created. Please wait a few seconds and tap Try again.')
      setStep('error')
    }
  }, [setAuth])

  // ── init Circle Web SDK ────────────────────────────────────────────────────
  useEffect(() => {
    const appId        = CIRCLE_APP_ID    ?? 'pending-configuration'
    const googleId     = GOOGLE_CLIENT_ID ?? ''
    const storedDToken = tripGet('nan_g_deviceToken')
    const storedDKey   = tripGet('nan_g_deviceEncryptionKey')

    const onLoginComplete = (err: unknown, result: unknown) => {
      if (err && quietTryRef.current) {
        // Google needs the person to choose the account or approve the app: ask the normal way, automatically, one time.
        quietTryRef.current = false
        tripSet('nan_g_silent', '0')
        void startRef.current?.(false)
        return
      }
      if (err) {
        // Circle says why (wrong Google Client ID in Circle Console, unregistered redirect, expired login). Show it.
        const e = err as { code?: number | string; message?: string }
        setError(`Google login failed${e?.code ? ` (code ${e.code})` : ''}${e?.message ? `: ${String(e.message).slice(0, 200)}` : ''}. Please try again.`)
        setStep('error')
        return
      }
      const r = result as LoginResult
      loginRes.current = r
      if (watchRef.current) { clearTimeout(watchRef.current); watchRef.current = null }
      setStep('creating')

      void (async () => {
        setLoading(true)
        try {
          const res  = await fetch('/api/wallet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'initialize', userToken: r.userToken }),
          })
          const data = await res.json() as { challengeId?: string; code?: number; error?: string }

          if (data.code === 155106) {
            await finishAuth(r.userToken, r.encryptionKey, r.refreshToken)
            return
          }
          if (data.error || !data.challengeId) {
            setError(data.error ?? 'Wallet initialization failed')
            setStep('error')
            return
          }

          const sdk = sdkRef.current
          if (!sdk) return
          sdk.setAuthentication({ userToken: r.userToken, encryptionKey: r.encryptionKey })
          executeWithGuard(sdk, data.challengeId, async (execErr) => {
            if (execErr) {
              setError('Wallet creation failed. Please try again.')
              setStep('error')
              return
            }
            await finishAuth(r.userToken, r.encryptionKey, r.refreshToken)
          })
        } catch {
          setError('Network error. Please try again.')
          setStep('error')
        } finally {
          setLoading(false)
        }
      })()
    }

    const sdk = new W3SSdk(
      {
        appSettings: { appId },
        loginConfigs: {
          deviceToken: storedDToken,
          deviceEncryptionKey: storedDKey,
          google: {
            clientId: googleId,
            redirectUri: window.location.origin,
            // Circle's guide uses true. With false the SDK asks Google for prompt=none, which Google answers with an error
            // (and the SDK reports it as code 155140) whenever the person has not already approved this app silently.
            selectAccountPrompt: true,
          },
        },
      },
      onLoginComplete
    )
    sdkRef.current = sdk
    // W3SSdk is a singleton — keep our callback so it can be re-registered via updateConfigs
    googleCbRef.current = onLoginComplete as never

    if (RETURNING_FROM_GOOGLE_WALLET) {
      // Google just sent the person back. Creating the SDK above has already started Circle's check of Google's answer, and that check
      // runs inside the SDK's single hidden frame. Asking the SDK for the device id now would re-use that same frame for another page
      // and switch off its message listener, so the answer would never be checked and nothing would be reported at all: the
      // person just lands on this screen again. The device id was saved before the trip, so it is not needed here.
      // Network problems in that check come back through `onComplete`, not `onLoginComplete`, so they are listened for here too.
      ;(sdk as unknown as { onComplete?: (e: unknown, r: unknown) => void }).onComplete = (err: unknown) => {
        if (!err || loginRes.current) return
        const e = err as { code?: number | string; message?: string }
        setError(`Circle could not confirm your Google sign-in${e?.code ? ` (code ${e.code})` : ''}. Please tap the button to try again.`)
        setStep('error')
      }
      const watchdog = setTimeout(() => {
        if (loginRes.current) return
        setError('Circle did not answer after Google sign-in. Please tap the button to try again.')
        setStep('error')
      }, 30_000)
      watchRef.current = watchdog
      return () => clearTimeout(watchdog)
    }

    // Not coming back from Google: get the device id (needed to start the login) and keep it for the trip.
    sdk.getDeviceId()
      .then(id => {
        tripSet('nan_g_deviceId', id)
        // Coming straight from the Google account sign-in: carry on to the wallet step without another tap.
        if (autoStart && !startedRef.current && !tripGet('nan_g_deviceToken') && !autoStartUsed()) { startedRef.current = true; markAutoStart(); void startRef.current?.(true) }
      })
      .catch(() => setError('Could not initialise Circle SDK'))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishAuth])

  // ── start Google login ──────────────────────────────────────────────────────
  // `quiet` asks Google without a prompt: the person has just signed in to Google on this very page, so it can usually answer by itself and
  // the whole thing is one tap. If it cannot, onLoginComplete runs the normal prompt once.
  const startGoogleLogin = async (quiet = false) => {
    setLoading(true); setError('')
    try {
      const deviceId = tripGet('nan_g_deviceId')
      if (!deviceId) throw new Error('SDK not ready. Please try again in a moment.')

      // create device token for social login
      const res  = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'device-token', deviceId }),
      })
      const data = await res.json() as { deviceToken?: string; deviceEncryptionKey?: string; error?: string }
      if (data.error || !data.deviceToken) throw new Error(data.error ?? 'Could not create device token')

      tripSet('nan_g_deviceToken', data.deviceToken)
      tripSet('nan_g_deviceEncryptionKey', data.deviceEncryptionKey ?? '')

      // update SDK configs with the device token
      sdkRef.current?.updateConfigs({
        appSettings: { appId: CIRCLE_APP_ID! },
        loginConfigs: {
          deviceToken: data.deviceToken,
          deviceEncryptionKey: data.deviceEncryptionKey ?? '',
          google: {
            clientId: GOOGLE_CLIENT_ID ?? '',
            redirectUri: window.location.origin,
            // Circle's guide uses true. With false the SDK asks Google for prompt=none, which Google answers with an error
            // (and the SDK reports it as code 155140) whenever the person has not already approved this app silently.
            selectAccountPrompt: !quiet,
          },
        },
      }, googleCbRef.current)

      tripSet('nan_g_silent', quiet ? '1' : '0')
      setStep('waiting')
      void sdkRef.current?.performLogin(SocialLoginProvider.GOOGLE)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google login failed')
      setLoading(false)
    }
  }

  startRef.current = startGoogleLogin
  const notConfigured = !CIRCLE_APP_ID || !GOOGLE_CLIENT_ID

  return (
    <div style={{ width: '100%', maxWidth: 380, margin: '0 auto', fontFamily: F }}>

      {/* Back */}
      <button onClick={() => { clearDeviceKeys(); onBack() }}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
          cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 28, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>

      {/* ── idle / ready to start ────────────────────────────────────────────── */}
      {(step === 'idle') && (
        <>
          <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', marginBottom: 6, color: TEXT }}>
            Create your wallet
          </h2>
          <p style={{ fontSize: 14, color: TEXT2, marginBottom: 22 }}>
            Last step. Confirm with Google once more so Circle can create your non-custodial wallet.
          </p>
          {error && <p style={errS}>{error}</p>}
          {notConfigured && (
            <p style={{ fontSize: 12, color: TEXT3, marginBottom: 16, lineHeight: 1.5 }}>
              Add <code>VITE_CIRCLE_APP_ID</code>, <code>VITE_GOOGLE_CLIENT_ID</code>, and{' '}
              <code>CIRCLE_USER_CONTROLLED_API_KEY</code> in Vercel to activate Google login.
            </p>
          )}
          <button onClick={() => void startGoogleLogin(false)} disabled={loading}
            style={btnS(BLUE, '#fff')}>
            {loading
              ? <Loader size={16} style={{ animation: 'nan-spin 1s linear infinite' }} />
              : <GoogleIcon />}
            {loading ? 'Connecting…' : 'Sign in with Google'}
          </button>
        </>
      )}

      {/* ── waiting for OAuth redirect to return ─────────────────────────────── */}
      {step === 'waiting' && (
        <div style={{ textAlign: 'center', padding: '32px 0' }}>
          <Loader size={28} style={{ animation: 'nan-spin 1s linear infinite', color: BLUE, marginBottom: 16 }} />
          <p style={{ fontSize: 15, color: TEXT2 }}>Waiting for Google…</p>
          <p style={{ fontSize: 12, color: TEXT3, marginTop: 8 }}>Complete sign-in in the popup.</p>
        </div>
      )}

      {/* ── creating wallet ──────────────────────────────────────────────────── */}
      {step === 'creating' && (
        <div style={{ textAlign: 'center', padding: '32px 0' }}>
          <Loader size={28} style={{ animation: 'nan-spin 1s linear infinite', color: BLUE, marginBottom: 16 }} />
          <p style={{ fontSize: 15, color: TEXT2 }}>
            {loading ? 'Setting up your Circle wallet…' : 'Approve wallet creation in the popup…'}
          </p>
        </div>
      )}

      {/* ── success ─────────────────────────────────────────────────────────── */}
      {step === 'done' && (
        <div style={{ textAlign: 'center', padding: '32px 0' }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>✓</div>
          <p style={{ fontSize: 16, fontWeight: 600, color: TEXT }}>Wallet ready</p>
          <p style={{ fontSize: 13, color: TEXT2, marginTop: 4 }}>
            {profile.displayName ? `Welcome back, ${profile.displayName}` : 'Redirecting…'}
          </p>
        </div>
      )}

      {/* ── error ────────────────────────────────────────────────────────────── */}
      {step === 'error' && (
        <>
          <p style={errS}>{error}</p>
          <button onClick={() => { clearDeviceKeys(); setStep('idle'); setError(''); setLoading(false) }}
            style={{ ...btnS(SURFACE, TEXT, BORDER), marginTop: 16 }}>
            Try again
          </button>
        </>
      )}
    </div>
  )
}

// ── Google colour logo ──────────────────────────────────────────────────────────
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

// ── style helpers ──────────────────────────────────────────────────────────────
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

const errS: React.CSSProperties = { fontSize: 13, color: '#EF4444', marginTop: 8 }
