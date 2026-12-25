import { useCallback, useEffect, useState } from 'react'
import { adminJson } from '../../lib/admin-api'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'
const BLUE = 'var(--nan-blue)'
const ref = (id: string) => `NAN-${id.padStart(6, '0')}`
const short = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : 'N/A')
const when = (iso: string) => new Date(iso).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const usd = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface ChainOrder { id: string; buyer: string; merchant: string; amount: number; createdAt: number; state: 'held' | 'released' | 'disputed' | 'refunded' }
interface Statement { id: string; side: 'buyer' | 'seller'; text: string; contact: string; wallet: string; photoId?: string; hasPhoto: boolean; at: string }
interface Case { orderId: string; createdAt: string; updatedAt: string; messages: Statement[]; publicNote: string; status: 'open' | 'closed'; order: ChainOrder | null }
interface Payload { cases: Case[]; noStatement: ChainOrder[]; chainError: string }

const STATE_LABEL: Record<ChainOrder['state'], string> = { held: 'Held', released: 'Paid to seller', disputed: 'In dispute', refunded: 'Refunded' }

const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12 }
const smallBtn: React.CSSProperties = { padding: '7px 12px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: SANS, textDecoration: 'none', display: 'inline-block' }

/** A link that opens the person's email or WhatsApp, depending on what they gave as contact. */
function contactLinks(contact: string, orderId: string) {
  const c = contact.trim()
  if (c.includes('@')) return [{ label: 'Email', href: `mailto:${c}?subject=${encodeURIComponent(`Your Nαn order ${ref(orderId)}`)}` }]
  const digits = c.replace(/[^0-9]/g, '')
  if (digits.length >= 7) {
    // Nigerian numbers written as 0801… need the country code for WhatsApp.
    const intl = digits.startsWith('0') ? `234${digits.slice(1)}` : digits
    return [
      { label: 'WhatsApp', href: `https://wa.me/${intl}?text=${encodeURIComponent(`Hello, this is Nαn about your order ${ref(orderId)}.`)}` },
      { label: 'Call', href: `tel:${c.replace(/\s/g, '')}` },
    ]
  }
  return []
}

function Photo({ pid }: { pid: string }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')
  const load = async () => {
    setError('')
    try {
      const d = await adminJson<{ photo?: string }>(`/api/admin/escrow/photo?pid=${encodeURIComponent(pid)}`)
      if (d.success && d.photo) setSrc(d.photo); else setError(d.error ?? 'Photo not available')
    } catch { setError('Could not load the photo') }
  }
  if (src) return <img src={src} alt="Statement photo" style={{ marginTop: 8, maxWidth: '100%', maxHeight: 360, borderRadius: 10, border: `1px solid ${B}` }} />
  return (
    <div style={{ marginTop: 8 }}>
      <button onClick={() => { void load() }} style={smallBtn}>View photo</button>
      {error && <span style={{ marginLeft: 8, fontSize: 12, color: '#EF4444' }}>{error}</span>}
    </div>
  )
}

function CaseCard({ c, onSaved }: { c: Case; onSaved: () => void }) {
  const [note, setNote] = useState(c.publicNote)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const save = async (status?: 'open' | 'closed') => {
    setBusy(true); setMsg('')
    try {
      const d = await adminJson<unknown>('/api/admin/escrow/note', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: c.orderId, publicNote: note, status }) })
      if (d.success) { setMsg('Saved'); onSaved() } else setMsg(d.error ?? 'Could not save')
    } catch { setMsg('Could not save') }
    finally { setBusy(false) }
  }

  const o = c.order
  return (
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>Order {ref(c.orderId)}{o ? ` · ${usd(o.amount)}` : ''}</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {o && <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 20, background: o.state === 'disputed' ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)', color: o.state === 'disputed' ? '#EF4444' : '#10B981' }}>{STATE_LABEL[o.state]}</span>}
          <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 20, background: 'var(--nan-surface2)', color: 'var(--nan-text2)' }}>{c.status === 'closed' ? 'Case closed' : 'Case open'}</span>
        </div>
      </div>
      {o && <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginTop: 4 }}>Buyer {short(o.buyer)} · Seller {short(o.merchant)} · paid {when(new Date(o.createdAt * 1000).toISOString())}</div>}

      {c.messages.length === 0 && <div style={{ marginTop: 10, fontSize: 13, color: 'var(--nan-text2)' }}>No statements yet.</div>}
      {c.messages.map(m => (
        <div key={m.id} style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--nan-surface2)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--nan-text2)', marginBottom: 4 }}>
            <strong style={{ color: m.side === 'buyer' ? BLUE : '#F59E0B', textTransform: 'capitalize' }}>{m.side}</strong>
            <span>{when(m.at)}</span>
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{m.text}</div>
          <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: 'var(--nan-text2)' }}>Contact: {m.contact}</span>
            {contactLinks(m.contact, c.orderId).map(l => <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" style={smallBtn}>{l.label}</a>)}
          </div>
          {m.wallet && <div style={{ marginTop: 4, fontSize: 11.5, color: 'var(--nan-text3)' }}>Wallet claimed: {short(m.wallet)}{o && ((m.side === 'buyer' && m.wallet.toLowerCase() === o.buyer.toLowerCase()) || (m.side === 'seller' && m.wallet.toLowerCase() === o.merchant.toLowerCase())) ? ' (matches the order)' : ' (does not match the order, unverified)'}</div>}
          {m.hasPhoto && m.photoId && <Photo pid={m.photoId} />}
        </div>
      ))}

      <div style={{ marginTop: 14 }}>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--nan-text2)', marginBottom: 6 }}>Note shown to the buyer and seller on the order (public)</label>
        <textarea value={note} onChange={e => { setNote(e.target.value); setMsg('') }} rows={2} maxLength={300} placeholder="e.g. We have asked the seller for proof of delivery." style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 13, outline: 'none', resize: 'vertical' }} />
        <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button disabled={busy} onClick={() => { void save() }} style={{ ...smallBtn, background: BLUE, color: '#fff', border: 'none' }}>Save note</button>
          <button disabled={busy} onClick={() => { void save(c.status === 'closed' ? 'open' : 'closed') }} style={smallBtn}>{c.status === 'closed' ? 'Reopen case' : 'Mark case closed'}</button>
          {msg && <span style={{ fontSize: 12, color: 'var(--nan-text2)' }}>{msg}</span>}
        </div>
      </div>
    </div>
  )
}

/** Disputes: what buyers and sellers said about each reported problem, how to reach them, and a public note for both sides. */
export function AdminEscrowPanel() {
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const d = await adminJson<Payload>('/api/admin/escrow/cases')
      if (d.success) { setData({ cases: d.cases ?? [], noStatement: d.noStatement ?? [], chainError: d.chainError ?? '' }); setError('') }
      else setError(d.error ?? 'Could not load disputes')
    } catch { setError('Could not load disputes') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    let live = true
    adminJson<Payload>('/api/admin/escrow/cases')
      .then(d => {
        if (!live) return
        if (d.success) setData({ cases: d.cases ?? [], noStatement: d.noStatement ?? [], chainError: d.chainError ?? '' })
        else setError(d.error ?? 'Could not load disputes')
      })
      .catch(() => { if (live) setError('Could not load disputes') })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [])

  const open = data?.cases.filter(c => c.status === 'open') ?? []
  const closed = data?.cases.filter(c => c.status === 'closed') ?? []

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em' }}>Disputes</div>
        <button onClick={() => { void load() }} style={smallBtn}>Refresh</button>
      </div>
      <div style={{ fontSize: 13, color: 'var(--nan-text2)', marginBottom: 16, lineHeight: 1.5 }}>
        Read what each side says, contact them, and leave a note they can both see. To pay the seller or refund the buyer, open <strong>Sell safely</strong> in the app with the escrow owner wallet and use the <strong>Disputes</strong> tab. Money only moves from there.
      </div>

      {loading && <div style={{ fontSize: 13, color: 'var(--nan-text2)' }}>Loading…</div>}
      {error && <div role="alert" style={{ ...card, color: '#EF4444', fontSize: 13 }}>{error}</div>}
      {data?.chainError && <div style={{ ...card, fontSize: 13, color: '#F59E0B' }}>{data.chainError} Order states may be out of date. Try Refresh.</div>}

      {data && data.noStatement.length > 0 && (
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Problem reported, no message yet ({data.noStatement.length})</div>
          {data.noStatement.map(o => (
            <div key={o.id} style={{ fontSize: 13, padding: '6px 0', borderTop: `1px solid ${B}` }}>
              Order {ref(o.id)} · {usd(o.amount)} · Buyer {short(o.buyer)} · Seller {short(o.merchant)}
            </div>
          ))}
          <div style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 6 }}>These buyers put the order on hold but did not send a reason. You can still decide from Sell safely.</div>
        </div>
      )}

      {data && open.length === 0 && data.noStatement.length === 0 && !loading && <div style={{ ...card, fontSize: 14, color: 'var(--nan-text2)' }}>No open disputes.</div>}
      {open.map(c => <CaseCard key={c.orderId} c={c} onSaved={() => { void load() }} />)}

      {closed.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--nan-text2)', marginBottom: 10 }}>Closed cases ({closed.length})</summary>
          {closed.map(c => <CaseCard key={c.orderId} c={c} onSaved={() => { void load() }} />)}
        </details>
      )}
    </div>
  )
}
