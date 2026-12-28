/**
 * AdminKycPanel - identity checks for bigger naira payouts. People who asked for a check wait here until
 * an admin approves or rejects them. Only the name, phone number and date of birth are kept (no ID numbers).
 */
import { useCallback, useEffect, useState } from 'react'
import { adminJson } from '../../lib/admin-api'
import { useAppStore } from '../../store/appStore'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)', B = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12, fontFamily: SANS }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: SANS, textDecoration: 'none', display: 'inline-block' }

interface Item {
  address: string; status: 'pending' | 'verified' | 'rejected'; fullName: string; phone: string; dateOfBirth: string
  provider: string; note?: string; submittedAt?: number; decidedAt?: number
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const when = (ms?: number) => (ms ? new Date(ms).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const COLOR = { pending: '#F59E0B', verified: '#10B981', rejected: '#EF4444' } as const

export function AdminKycPanel() {
  const [items, setItems] = useState<Item[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [reason, setReason] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setError('')
    try {
      const d = await adminJson<{ items?: Item[] }>('/api/admin/kyc')
      if (d.success) setItems(d.items ?? []); else setError(d.error ?? 'Could not load identity checks')
    } catch { setError('Could not load identity checks') }
  }, [])
  useEffect(() => {
    const t = setTimeout(() => { void load() }, 0)
    return () => clearTimeout(t)
  }, [load])

  const decide = async (address: string, decision: 'approve' | 'reject') => {
    setBusy(address)
    try {
      const d = await adminJson('/api/admin/kyc/decision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address, decision, note: reason[address] ?? '' }) })
      if (!d.success) setError(d.error ?? 'Could not save the decision')
      await load()
    } catch { setError('Could not save the decision') }
    setBusy('')
  }

  const waiting = items.filter(i => i.status === 'pending').length
  return (
    <div style={{ fontFamily: SANS }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--nan-text)' }}>Identity checks</div>
          <div style={{ fontSize: 13, color: 'var(--nan-text3)' }}>{waiting} waiting. Contact the person to confirm their details, then approve or reject.</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button style={btn} onClick={() => { try { sessionStorage.setItem('nan_verify_form', '1') } catch { /* private mode */ } useAppStore.getState().setActiveView('verify') }}>Verify my own account</button>
          <button style={btn} onClick={() => void load()}>Refresh</button>
        </div>
      </div>
      <div style={{ ...card, fontSize: 13, color: 'var(--nan-text2)', lineHeight: 1.6 }}>
        These checks are for naira payout limits and you decide them here. The full identity check with a photo ID (needed for USD, EUR, GBP, CAD and AED accounts) is sent to our banking partner, who approves it. Use <b>Verify my own account</b> to send yours.
      </div>
      {error && <div role="alert" style={{ ...card, color: '#EF4444', fontSize: 13 }}>{error}</div>}
      {items.length === 0 && !error && <div style={{ ...card, color: 'var(--nan-text3)', fontSize: 14 }}>No identity checks yet.</div>}
      {items.map(i => {
        const digits = i.phone.replace(/\D/g, '')
        return (
          <div key={i.address} style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>{i.fullName}</div>
              <span style={{ fontSize: 12, fontWeight: 600, color: COLOR[i.status], textTransform: 'capitalize' }}>{i.status}</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--nan-text2)', lineHeight: 1.7, marginTop: 4 }}>
              Wallet {short(i.address)} · Phone {i.phone} · Born {i.dateOfBirth}<br />
              Sent {when(i.submittedAt)}{i.decidedAt ? ` · Decided ${when(i.decidedAt)}` : ''} · Provider: {i.provider}
              {i.note ? <><br />Reason: {i.note}</> : null}
            </div>
            {i.status === 'pending' && (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                  <a style={btn} href={`https://wa.me/${digits}?text=${encodeURIComponent('Hello, this is Nαn. We are confirming your details for your naira payout limit.')}`} target="_blank" rel="noreferrer">WhatsApp</a>
                  <a style={btn} href={`tel:${i.phone}`}>Call</a>
                </div>
                <input value={reason[i.address] ?? ''} onChange={e => setReason(r => ({ ...r, [i.address]: e.target.value }))} placeholder="Reason, shown to the person if you reject"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: `1px solid ${B}`, background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14, marginBottom: 10 }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button style={{ ...btn, background: BLUE, color: '#fff', border: 'none' }} disabled={busy === i.address} onClick={() => void decide(i.address, 'approve')}>Approve</button>
                  <button style={{ ...btn, color: '#EF4444' }} disabled={busy === i.address} onClick={() => void decide(i.address, 'reject')}>Reject</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
