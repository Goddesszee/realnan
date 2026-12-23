/**
 * Google sign-in and account creation. Google proves the email, the server checks Google's signature
 * (against a one-time code only this page knows), and the account is created on first use.
 */
import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Loader } from 'lucide-react'
import { AuthError, googleSignIn, requestNonce, type AuthUser } from '../lib/auth-client'

const F = "'DM Sans', -apple-system, sans-serif"
const TEXT = 'var(--nan-text)'
const TEXT2 = '#8A8F9E'
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

interface GsiApi {
  accounts: { id: {
    initialize: (cfg: { client_id: string; nonce: string; callback: (r: { credential?: string }) => void; use_fedcm_for_prompt?: boolean }) => void
    renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void
  } }
}
declare global { interface Window { google?: GsiApi } }

function loadGsi(): Promise<GsiApi> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) { resolve(window.google); return }
    const existing = document.querySelector<HTMLScriptElement>('script[data-gsi]')
    const s = existing ?? document.createElement('script')
    s.addEventListener('load', () => (window.google ? resolve(window.google) : reject(new Error('Google did not load'))))
    s.addEventListener('error', () => reject(new Error('Google did not load')))
    if (!existing) { s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.dataset.gsi = '1'; document.head.appendChild(s) }
  })
}

interface Props {
  onBack: () => void
  onSignedIn: (user: AuthUser, hasWallet: boolean) => void
}

export function GoogleAccountLogin({ onBack, onSignedIn }: Props) {
  const holder = useRef<HTMLDivElement>(null)
  const done = useRef(onSignedIn)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => { done.current = onSignedIn }, [onSignedIn])

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return
    let cancelled = false
    void (async () => {
      try {
        const [n, gsi] = await Promise.all([requestNonce('google'), loadGsi()])
        if (cancelled || !holder.current || !n.nonce) return
        gsi.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: n.nonce,
          use_fedcm_for_prompt: true,
          callback: (r) => {
            if (!r.credential) { setError('Google sign-in was cancelled.'); return }
            setBusy(true); setError('')
            googleSignIn(r.credential, n.nonceId)
              .then(res => done.current(res.user, res.hasWallet))
              .catch((e: unknown) => { setError(e instanceof AuthError ? e.message : 'Google sign-in failed. Please try again.'); setBusy(false) })
          },
        })
        gsi.accounts.id.renderButton(holder.current, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 320 })
        setReady(true)
      } catch {
        if (!cancelled) setError('Could not load Google sign-in. Check your connection and try again.')
      }
    })()
    return () => { cancelled = true }
  }, [])

  return (
    <div style={{ fontFamily: F }}>
      <button onClick={onBack}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 28, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>
      <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', margin: '0 0 6px', color: TEXT }}>Continue with Google</h2>
      <p style={{ fontSize: 14, color: TEXT2, margin: '0 0 22px', lineHeight: 1.6 }}>
        Your Google email becomes your NAN account. New here? We create it for you.
      </p>
      {!GOOGLE_CLIENT_ID && (
        <p style={{ fontSize: 12, color: TEXT2, lineHeight: 1.5 }}>Google sign-in is not switched on yet. Set <code>VITE_GOOGLE_CLIENT_ID</code> and redeploy.</p>
      )}
      <div style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }}>
        {busy ? <Loader size={22} style={{ animation: 'nan-spin 1s linear infinite', color: TEXT2 }} /> : <div ref={holder} style={{ opacity: ready ? 1 : 0 }} />}
      </div>
      {error && <p role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 12, lineHeight: 1.5, textAlign: 'center' }}>{error}</p>}
    </div>
  )
}
