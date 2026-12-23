/**
 * Account security: shows the verified email on the account, lets an older account add Google so it gets one,
 * links a connected wallet as another way to sign in, and signs out everywhere.
 */
import React, { useState } from 'react'
import { useAccount, useSignMessage } from 'wagmi'
import { useAppStore } from '../store/appStore'
import { AuthError, linkWalletToAccount, signOutEverywhere, signWithNonce, type AuthUser } from '../lib/auth-client'
import { GoogleAccountLogin } from './GoogleAccountLogin'
import { restoreSession } from '../lib/session-restore'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)'
const BDR = 'var(--nan-bdr)'
const TEXT = 'var(--nan-text)'
const T2 = 'var(--nan-text2)'
const BLUE = 'var(--nan-blue)'

export function AccountSecurityCard() {
  const auth = useAppStore(s => s.auth)
  const logout = useAppStore(s => s.logout)
  const { address: wagmiAddress } = useAccount()
  const { signMessageAsync } = useSignMessage()
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  if (!auth?.uid) return null
  const linked = !!wagmiAddress && !!auth.walletAddress && wagmiAddress.toLowerCase() === auth.walletAddress.toLowerCase()

  const onGoogle = (_user: AuthUser) => { setAdding(false); setNote('Google added. Your account now has a verified email.'); void restoreSession() }

  const linkWallet = async () => {
    if (!wagmiAddress) return
    setBusy(true); setNote('')
    try {
      const proof = await signWithNonce('link', wagmiAddress, message => signMessageAsync({ message }))
      await linkWalletToAccount(proof)
      setNote('Wallet linked. You can now sign in with it.')
      void restoreSession()
    } catch (e) { setNote(e instanceof AuthError ? e.message : 'Could not link the wallet.') } finally { setBusy(false) }
  }

  const signOutAll = async () => {
    if (!window.confirm('Sign out of Nαn on every device?')) return
    setBusy(true)
    await signOutEverywhere()
    logout()
    setBusy(false)
  }

  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderBottom: `1px solid ${BDR}`, fontFamily: F }
  const link: React.CSSProperties = { background: 'none', border: 'none', color: BLUE, fontWeight: 600, fontSize: 13, cursor: busy ? 'not-allowed' : 'pointer', fontFamily: F, padding: 0 }

  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 14, overflow: 'hidden' }}>
      <div style={row}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>{auth.email || 'No verified email yet'}</div>
          <div style={{ fontSize: 12, color: T2, marginTop: 2 }}>
            {auth.legacy ? 'Add Google so your email is verified and tied to this account.' : 'Verified email tied to your account.'}
          </div>
        </div>
        {auth.legacy && <button style={link} onClick={() => setAdding(a => !a)}>{adding ? 'Close' : 'Add Google'}</button>}
      </div>
      {adding && <div style={{ padding: 16, borderBottom: `1px solid ${BDR}` }}><GoogleAccountLogin onBack={() => setAdding(false)} onSignedIn={onGoogle} /></div>}
      {wagmiAddress && !linked && (
        <div style={row}>
          <div style={{ fontSize: 13, color: T2 }}>Use the connected wallet to sign in too</div>
          <button style={link} onClick={() => void linkWallet()} disabled={busy}>Link wallet</button>
        </div>
      )}
      <div style={{ ...row, borderBottom: 'none' }}>
        <div style={{ fontSize: 13, color: T2 }}>Ends every session, on every device</div>
        <button style={{ ...link, color: 'var(--nan-red)' }} onClick={() => void signOutAll()} disabled={busy}>Sign out everywhere</button>
      </div>
      {note && <div role="status" style={{ padding: '10px 16px', fontSize: 12, color: T2, borderTop: `1px solid ${BDR}`, fontFamily: F }}>{note}</div>}
    </div>
  )
}
