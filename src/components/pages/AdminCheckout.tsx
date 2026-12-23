/**
 * AdminCheckout - the business account's Proxim checkout sessions and payment links: see what was paid, cancel an unpaid session,
 * deactivate a link and open the branded receipt. Creating a test session stays in the Proxim tools above.
 */
import { useCallback, useEffect, useState } from 'react'
import { adminJson } from '../../lib/admin-api'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)', B = 'var(--nan-bdr)'
const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12, fontFamily: SANS }
const btn: React.CSSProperties = { padding: '6px 12px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--nan-text3)' }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (o: Obj, ...keys: string[]): string => { for (const k of keys) { const v = o[k]; if (typeof v === 'string' && v) return v; if (typeof v === 'number') return String(v) } return '' }
const rows = (v: unknown, ...keys: string[]): Obj[] => {
  if (Array.isArray(v)) return v.filter(isObj)
  if (isObj(v)) for (const k of keys) { const x = v[k]; if (Array.isArray(x)) return x.filter(isObj) }
  return []
}

async function call(action: string, params: Obj = {}): Promise<Obj> {
  try { return await adminJson<Obj>('/api/admin/proxim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...params }) }) }
  catch { return { success: false, error: 'Could not reach the server.' } }
}
const failed = (r: Obj) => r.success === false
const why = (r: Obj) => text(r, 'error') || 'Something went wrong.'

export function AdminCheckout() {
  const [sessions, setSessions] = useState<Obj[]>([])
  const [links, setLinks] = useState<Obj[]>([])
  const [deliveries, setDeliveries] = useState<Obj[]>([])
  const [filter, setFilter] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [receipt, setReceipt] = useState('')

  const load = useCallback(async () => {
    setMsg('')
    const [s, l, d] = await Promise.all([call('checkout-list', { status: filter }), call('links-list'), call('deliveries')])
    if (failed(s)) setMsg(why(s)); else setSessions(rows(s, 'sessions', 'data'))
    if (!failed(l)) setLinks(rows(l, 'links', 'paymentLinks', 'data'))
    if (!failed(d)) setDeliveries(rows(d, 'deliveries', 'data'))
  }, [filter])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const act = async (key: string, fn: () => Promise<Obj>) => {
    setBusy(key); setMsg('')
    const r = await fn()
    if (failed(r)) setMsg(why(r)); else await load()
    setBusy('')
  }

  return (
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-text)' }}>Checkout and payment links</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Session status" style={{ ...btn, padding: '6px 8px' }}>
            <option value="">All sessions</option><option value="open">Open</option><option value="paid">Paid</option><option value="expired">Expired</option><option value="cancelled">Cancelled</option>
          </select>
          <button style={btn} onClick={() => void load()}>Refresh</button>
        </div>
      </div>
      {msg && <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginBottom: 8 }}>{msg}</div>}

      <div style={muted}>Sessions</div>
      {sessions.length === 0 && <div style={{ ...muted, padding: '6px 0' }}>None yet.</div>}
      {sessions.map((s, i) => {
        const id = text(s, 'sessionId', 'id'); const status = text(s, 'status')
        return (
          <div key={id || i} style={{ padding: '8px 0', borderTop: `1px solid ${B}`, fontSize: 13, color: 'var(--nan-text)', display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <span style={{ minWidth: 0 }}><b>{text(s, 'reference') || id}</b> <span style={muted}>{text(s, 'currency')} {text(s, 'amount')} · {status || 'unknown'}</span></span>
            {status === 'open' && <button style={btn} disabled={busy === id} onClick={() => void act(id, () => call('checkout-cancel', { id }))}>Cancel</button>}
          </div>
        )
      })}

      <div style={{ ...muted, marginTop: 12 }}>Payment links</div>
      {links.length === 0 && <div style={{ ...muted, padding: '6px 0' }}>None yet.</div>}
      {links.map((l, i) => {
        const id = text(l, 'linkId', 'id'); const url = text(l, 'url', 'paymentUrl', 'link')
        return (
          <div key={id || i} style={{ padding: '8px 0', borderTop: `1px solid ${B}`, fontSize: 13, color: 'var(--nan-text)', display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <span style={{ minWidth: 0, wordBreak: 'break-all' }}><b>{text(l, 'title', 'name', 'slug') || id}</b>{url && <> <a href={url} target="_blank" rel="noreferrer" style={{ color: 'var(--nan-blue)' }}>{url}</a></>}</span>
            {id && <button style={btn} disabled={busy === id} onClick={() => void act(id, () => call('link-delete', { id }))}>Deactivate</button>}
          </div>
        )
      })}

      <div style={{ ...muted, marginTop: 12 }}>Receipt</div>
      <form onSubmit={e => { e.preventDefault(); const id = (new FormData(e.currentTarget).get('rid') as string).trim(); if (id) void act('receipt', async () => { const r = await call('receipt', { id }); if (!failed(r)) setReceipt(text(r, 'dataUrl')); return r }) }} style={{ display: 'flex', gap: 6, marginTop: 4 }}>
        <input name="rid" placeholder="Transaction hash or id" aria-label="Receipt id" style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 9, border: `1px solid ${B}`, background: 'transparent', color: 'var(--nan-text)', fontSize: 13, fontFamily: SANS }} />
        <button type="submit" style={btn} disabled={busy === 'receipt'}>Open</button>
      </form>
      {receipt && <a href={receipt} download="receipt.png"><img src={receipt} alt="Receipt" style={{ maxWidth: '100%', marginTop: 8, borderRadius: 10, border: `1px solid ${B}` }} /></a>}

      <div style={{ ...muted, marginTop: 12 }}>Recent webhook deliveries from Proxim</div>
      {deliveries.length === 0 && <div style={{ ...muted, padding: '6px 0' }}>None.</div>}
      {deliveries.slice(0, 8).map((d, i) => (
        <div key={text(d, 'deliveryId', 'id') || i} style={{ padding: '6px 0', borderTop: `1px solid ${B}`, fontSize: 12.5, color: 'var(--nan-text)' }}>
          <b>{text(d, 'event', 'eventType') || 'event'}</b> <span style={muted}>HTTP {text(d, 'statusCode', 'status') || '-'} · attempt {text(d, 'attempt') || '1'}</span>
        </div>
      ))}
    </div>
  )
}
