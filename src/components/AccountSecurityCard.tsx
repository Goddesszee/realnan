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
import { getClientKey } from '../lib/circle-session'
import { registerPasskeyRecovery } from './CirclePasskeyLogin'
import { AddEmailSheet } from './AddEmailPrompt'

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
  const [emailOpen, setEmailOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // The recovery phrase is held here only while it is on screen, then dropped. It is never stored or sent anywhere.
  const [phrase, setPhrase] = useState('')
  const doneKey = auth?.walletAddress ? `nan_recovery_${auth.walletAddress.toLowerCase()}` : ''
  const [recovered, setRecovered] = useState(() => { try { return !!doneKey && localStorage.getItem(doneKey) === '1' } catch { return false } })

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

  const backUp = async () => {
    const key = getClientKey()
    if (!key) { setNote('Passkeys are not set up on this app yet.'); return }
    setBusy(true); setNote('')
    try { setPhrase(await registerPasskeyRecovery({ clientKey: key })) }
    catch (e) { setNote(e instanceof Error ? e.message : 'Could not set up recovery.') }
    finally { setBusy(false) }
  }
  const savedPhrase = () => {
    setPhrase(''); setRecovered(true)
    try { if (doneKey) localStorage.setItem(doneKey, '1') } catch { /* ignore */ }
    setNote('Recovery is on. Keep your phrase safe.')
  }

  // Signs this account out on this device and opens the passkey screen, where "Create a new passkey account" starts another one.
  const addAnother = () => {
    if (!window.confirm('Sign out and make another passkey account?')) return
    void fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) }).catch(() => undefined)
    logout()
    useAppStore.getState().setActiveView('login')
  }

  const signOutAll = async () => {
    if (!window.confirm('Sign out of Nαn on every device?')) return
    setBusy(true)
    await signOutEverywhere()
    logout()
    setBusy(false)
  }

  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 18px', borderBottom: `1px solid ${BDR}`, fontFamily: F }
  const link: React.CSSProperties = { background: 'none', border: 'none', color: BLUE, fontWeight: 600, fontSize: 14, cursor: busy ? 'not-allowed' : 'pointer', fontFamily: F, padding: 0 }

  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 20, overflow: 'hidden' }}>
      <div style={row}>
        <div>
          <div style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT }}>{auth.email || 'No verified email yet'}</div>
          <div style={{ fontSize: 12, color: T2, marginTop: 2 }}>
            {auth.legacy ? 'Add Google so your email is verified and tied to this account.' : 'Verified email tied to your account.'}
          </div>
        </div>
        {auth.legacy && (
          <div style={{ display: 'flex', gap: 14 }}>
            {!auth.email && <button style={link} onClick={() => setEmailOpen(true)}>Add email</button>}
            <button style={link} onClick={() => setAdding(a => !a)}>{adding ? 'Close' : 'Add Google'}</button>
          </div>
        )}
      </div>
      {emailOpen && <AddEmailSheet onClose={() => setEmailOpen(false)} onDone={() => setNote('Email added. Thank you.')} />}
      {adding && <div style={{ padding: 16, borderBottom: `1px solid ${BDR}` }}><GoogleAccountLogin onBack={() => setAdding(false)} onSignedIn={onGoogle} /></div>}
      {auth.isPasskeyUser && !recovered && !phrase && (
        <div style={row}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: TEXT }}>Back up your passkey wallet</div>
            <div style={{ fontSize: 12, color: T2, marginTop: 2 }}>Without a recovery phrase, a lost passkey means a lost wallet.</div>
          </div>
          <button style={link} onClick={() => void backUp()} disabled={busy}>{busy ? 'Setting up…' : 'Back up'}</button>
        </div>
      )}
      {phrase && (
        <div style={{ padding: 16, borderBottom: `1px solid ${BDR}`, fontFamily: F }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: TEXT, marginBottom: 6 }}>Your recovery phrase</div>
          <div style={{ fontSize: 15, lineHeight: 1.8, color: TEXT, background: 'var(--nan-surface2)', border: `1px solid ${BDR}`, borderRadius: 12, padding: 12, wordSpacing: 4 }}>{phrase}</div>
          <div style={{ fontSize: 12, color: 'var(--nan-red)', marginTop: 8, lineHeight: 1.5 }}>Write it down. It shows once. Never share it.</div>
          <button style={{ ...link, marginTop: 10 }} onClick={savedPhrase}>I have saved it</button>
        </div>
      )}
      {wagmiAddress && !linked && (
        <div style={row}>
          <div style={{ fontSize: 13, color: T2 }}>Use the connected wallet to sign in too</div>
          <button style={link} onClick={() => void linkWallet()} disabled={busy}>Link wallet</button>
        </div>
      )}
      <div style={row}>
        <div style={{ fontSize: 13, color: T2 }}>Make another passkey account, with its own Google email</div>
        <button style={link} onClick={addAnother} disabled={busy}>Add account</button>
      </div>
      <div style={{ ...row, borderBottom: 'none' }}>
        <div style={{ fontSize: 13, color: T2 }}>Ends every session, on every device</div>
        <button style={{ ...link, color: 'var(--nan-red)' }} onClick={() => void signOutAll()} disabled={busy}>Sign out everywhere</button>
      </div>
      {note && <div role="status" style={{ padding: '10px 16px', fontSize: 12, color: T2, borderTop: `1px solid ${BDR}`, fontFamily: F }}>{note}</div>}
    </div>
  )
}
