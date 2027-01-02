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
import { ChevronRight, KeyRound, Link2, LogOut, UserPlus } from 'lucide-react'
import { SettingText, settingRow } from './ui/SettingRow'

const F = "'DM Sans', -apple-system, sans-serif"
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

  const link: React.CSSProperties = { background: 'none', border: 'none', color: BLUE, fontWeight: 600, fontSize: 14, cursor: busy ? 'not-allowed' : 'pointer', fontFamily: F, padding: 0 }
  const pill: React.CSSProperties = { border: 'none', borderRadius: 18, background: '#2563EB', color: '#fff', fontFamily: F, fontSize: 12.5, fontWeight: 600, padding: '9px 10px', whiteSpace: 'nowrap', cursor: 'pointer' }
  const tap: React.CSSProperties = { ...settingRow, cursor: busy ? 'not-allowed' : 'pointer' }
  const end = <ChevronRight size={16} color="var(--nan-text2)" aria-hidden />

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--nan-surface)', borderRadius: 18, padding: 12, fontFamily: F }}>
        <span aria-hidden style={{ width: 40, height: 40, borderRadius: '50%', flexShrink: 0, background: '#2563EB', color: '#fff', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{(auth.email?.[0] ?? 'N').toUpperCase()}</span>
        <div style={{ flex: '1 1 0', minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, overflowWrap: 'anywhere' }}>{auth.email || 'No email yet'}</div>
          <div style={{ fontSize: 12, color: T2 }}>{auth.legacy ? 'Email not verified' : 'Verified email'}</div>
        </div>
        {auth.legacy && (
          <div style={{ display: 'flex', gap: 8 }}>
            {!auth.email && <button style={pill} onClick={() => setEmailOpen(true)}>Add email</button>}
            <button style={pill} onClick={() => setAdding(a => !a)}>{adding ? 'Close' : 'Add Google'}</button>
          </div>
        )}
      </div>
      {emailOpen && <AddEmailSheet onClose={() => setEmailOpen(false)} onDone={() => setNote('Email added. Thank you.')} />}
      {adding && <div style={{ padding: '16px 0' }}><GoogleAccountLogin onBack={() => setAdding(false)} onSignedIn={onGoogle} /></div>}
      {auth.isPasskeyUser && !recovered && !phrase && (
        <button type="button" style={tap} onClick={() => void backUp()} disabled={busy}>
          <SettingText icon={<KeyRound size={20} />} label={busy ? 'Setting up…' : 'Back up your passkey wallet'} sub="A lost passkey without it means a lost wallet" />{end}
        </button>
      )}
      {phrase && (
        <div style={{ padding: '14px 0', fontFamily: F }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: TEXT, marginBottom: 6 }}>Your recovery phrase</div>
          <div style={{ fontSize: 15, lineHeight: 1.8, color: TEXT, background: 'var(--nan-surface2)', border: `1px solid ${BDR}`, borderRadius: 12, padding: 12, wordSpacing: 4 }}>{phrase}</div>
          <div style={{ fontSize: 12, color: 'var(--nan-red)', marginTop: 8, lineHeight: 1.5 }}>Write it down. It shows once. Never share it.</div>
          <button style={{ ...link, marginTop: 10 }} onClick={savedPhrase}>I have saved it</button>
        </div>
      )}
      {wagmiAddress && !linked && (
        <button type="button" style={tap} onClick={() => void linkWallet()} disabled={busy}>
          <SettingText icon={<Link2 size={20} />} label="Link connected wallet" sub="Use it to sign in too" />{end}
        </button>
      )}
      <button type="button" style={tap} onClick={addAnother} disabled={busy}>
        <SettingText icon={<UserPlus size={20} />} label="Add another account" sub="New passkey account" />{end}
      </button>
      <button type="button" style={tap} onClick={() => void signOutAll()} disabled={busy}>
        <SettingText icon={<LogOut size={20} />} label="Sign out everywhere" sub="All devices" danger />{end}
      </button>
      {note && <div role="status" style={{ padding: '10px 0', fontSize: 12, color: T2, fontFamily: F }}>{note}</div>}
    </div>
  )
}
