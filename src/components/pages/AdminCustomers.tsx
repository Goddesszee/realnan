/**
 * AdminCustomers - customer management and webhook set-up for the Proxim account (admin only).
 * Lists customers, freezes or unfreezes one, sets the webhook address, replays a delivery and (sandbox key only) fires a test event.
 * Nothing here moves money.
 */
import { useState } from 'react'
import { adminJson } from '../../lib/admin-api'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)', B = 'var(--nan-bdr)'
const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12, fontFamily: SANS }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }
const input: React.CSSProperties = { padding: '9px 11px', borderRadius: 9, border: `1px solid ${B}`, background: 'transparent', color: 'var(--nan-text)', fontSize: 13, fontFamily: SANS, minWidth: 0, flex: 1 }
const h: React.CSSProperties = { fontSize: 14, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 8 }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--nan-text3)' }

type Reply = { success?: boolean; error?: string; code?: string } & Record<string, unknown>
interface Customer { userId?: number | string; externalId?: string; displayName?: string; frozen?: boolean; kycStatus?: string }

async function call(action: string, params: Record<string, unknown> = {}): Promise<Reply> {
  try { return await adminJson<Reply>('/api/admin/proxim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...params }) }) } catch { return { success: false, error: 'Could not reach the server.' } }
}

export function AdminCustomers() {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [search, setSearch] = useState('')
  const [list, setList] = useState<Customer[]>([])
  const [hook, setHook] = useState('')
  const [delivery, setDelivery] = useState('')
  const [evt, setEvt] = useState('deposit.completed')

  const run = async (key: string, fn: () => Promise<void>) => { setBusy(key); setMsg(''); try { await fn() } finally { setBusy('') } }
  const fail = (r: Reply) => setMsg(`${r.error ?? 'Something went wrong.'}${r.code ? ` (${r.code})` : ''}`)

  const load = () => run('list', async () => {
    const r = await call('wallets-list', { search, limit: 25 })
    if (r.success === false) return fail(r)
    const rows = (Array.isArray(r.wallets) ? r.wallets : Array.isArray(r.users) ? r.users : Array.isArray(r.customers) ? r.customers : []) as Customer[]
    setList(rows); if (!rows.length) setMsg('No customers found.')
  })
  const freeze = (c: Customer, on: boolean) => run(`f${c.userId}`, async () => {
    const r = await call(on ? 'wallet-freeze' : 'wallet-unfreeze', { userId: String(c.userId), reason: 'Frozen from the Nαn admin page' })
    if (r.success === false) return fail(r)
    setList(l => l.map(x => (x.userId === c.userId ? { ...x, frozen: on } : x))); setMsg(on ? 'Frozen: outgoing payments are blocked.' : 'Unfrozen.')
  })
  const simple = (key: string, action: string, params: Record<string, unknown>, ok: string) => run(key, async () => { const r = await call(action, params); if (r.success === false) return fail(r); setMsg(ok) })

  return (
    <div style={card}>
      <div style={h}>Customers and webhooks</div>
      {msg && <div style={{ ...muted, marginBottom: 8 }}>{msg}</div>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input style={input} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customers" aria-label="Search customers" />
        <button style={btn} disabled={busy === 'list'} onClick={() => void load()}>List</button>
      </div>
      {list.map(c => (
        <div key={String(c.userId)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderTop: `1px solid ${B}`, fontSize: 13, color: 'var(--nan-text)' }}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.displayName || c.externalId || c.userId}{c.frozen ? ' (frozen)' : ''}</span>
          <button style={btn} disabled={busy === `f${c.userId}`} onClick={() => void freeze(c, !c.frozen)}>{c.frozen ? 'Unfreeze' : 'Freeze'}</button>
        </div>
      ))}
      <div style={{ ...h, marginTop: 14 }}>Webhook address</div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input style={input} value={hook} onChange={e => setHook(e.target.value)} placeholder="https://your-site/api/proxim-webhook (empty clears it)" aria-label="Webhook address" />
        <button style={btn} disabled={busy === 'hook'} onClick={() => void simple('hook', 'webhook-config', { webhookUrl: hook.trim() }, hook.trim() ? 'Webhook address saved.' : 'Webhook address cleared.')}>Save</button>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input style={input} value={delivery} onChange={e => setDelivery(e.target.value)} placeholder="Delivery id (wh_...)" aria-label="Delivery id" />
        <button style={btn} disabled={busy === 'replay' || !delivery.trim()} onClick={() => void simple('replay', 'webhook-replay', { deliveryId: delivery.trim() }, 'Replay sent.')}>Replay</button>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input style={input} value={evt} onChange={e => setEvt(e.target.value)} placeholder="Event, for example payout.completed" aria-label="Event to simulate" />
        <button style={btn} disabled={busy === 'sim'} onClick={() => void simple('sim', 'sandbox-simulate', { event: evt.trim() }, 'Test event sent (test key only).')}>Simulate</button>
      </div>
    </div>
  )
}
