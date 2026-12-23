/**
 * Google sign-in and account creation. Google proves the email, the server checks Google's signature
 * (against a one-time code only this page knows), and the account is created on first use.
 */
import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Loader } from 'lucide-react'
import { AuthError, googleSignIn, requestNonce, type AuthUser } from '../lib/auth-client'
import { AuthHeading, F, TEXT2 } from './auth/AuthFrame'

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
  hideBack?: boolean
  onSignedIn: (user: AuthUser, hasWallet: boolean) => void
}

export function GoogleAccountLogin({ onBack, onSignedIn, hideBack }: Props) {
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
        gsi.accounts.id.renderButton(holder.current, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(360, Math.max(240, holder.current.parentElement?.clientWidth ?? 320)) })
        setReady(true)
      } catch (e) {
        if (cancelled) return
        const why = e instanceof AuthError ? e.message : e instanceof Error ? e.message : ''
        setError(why === 'Google did not load'
          ? "Google's sign-in could not load. Turn off any ad blocker or data saver, or try another network, then reload."
          : `Could not start Google sign-in${why ? `: ${why}` : ''}. Please reload and try again.`)
      }
    })()
    return () => { cancelled = true }
  }, [])

  return (
    <div style={{ fontFamily: F }}>
      {!hideBack && <button onClick={onBack}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 20, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>}
      {!hideBack && <AuthHeading accent="Google" sub="Your Google email becomes your Nαn account. New here? We create it for you.">Continue with </AuthHeading>}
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
