/**
 * A friendly reminder to sign in again, shown when a payment finds that the wallet session has ended. One tap on "Sign in again" signs out and opens the
 * sign-in screen, where the email code or Google step gives the wallet a fresh session. Nothing is sent or lost.
 */
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { SESSION_LOST_EVENT } from '../lib/session-lost'

const F = "'DM Sans', -apple-system, sans-serif"

export function SessionReminder() {
  const [open, setOpen] = useState(false)
  const signedIn = useAppStore(s => !!s.auth)
  useEffect(() => {
    const on = () => setOpen(true)
    window.addEventListener(SESSION_LOST_EVENT, on)
    return () => window.removeEventListener(SESSION_LOST_EVENT, on)
  }, [])
  if (!open || !signedIn) return null
  return (
    <div role="status" style={{ position: 'fixed', left: 12, right: 12, top: 'max(12px, env(safe-area-inset-top))', zIndex: 100002, maxWidth: 456, margin: '0 auto', background: 'var(--nan-surface, #fff)', color: 'var(--nan-text, #111827)', border: '1px solid var(--nan-bdr, rgba(0,0,0,0.12))', borderRadius: 18, boxShadow: '0 10px 30px rgba(15,23,42,0.18)', padding: '14px 14px 14px 16px', fontFamily: F, display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em' }}>Please sign in again</div>
        <div style={{ fontSize: 12, color: 'var(--nan-text2, #6B7280)', marginTop: 2, lineHeight: 1.45 }}>Your money is safe. We just need to confirm it is you, then you can finish what you were doing.</div>
      </div>
      <button onClick={() => { setOpen(false); useAppStore.getState().logout() }} style={{ flexShrink: 0, minHeight: 44, padding: '0 16px', borderRadius: 22, border: 'none', background: '#1259F5', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>Sign in again</button>
      <button onClick={() => setOpen(false)} aria-label="Dismiss" style={{ flexShrink: 0, width: 36, height: 44, border: 'none', background: 'none', color: 'var(--nan-text3, #9CA3AF)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><X size={18} /></button>
    </div>
  )
}
