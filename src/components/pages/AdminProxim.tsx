/**
 * AdminProxim - admin tools for the Proxim Developer API: key status, naira bank lookup, a test checkout
 * session, a webhook test ping and the webhook events the site has received. Nothing here sends a payout.
 */
import { useCallback, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { adminJson } from '../../lib/admin-api'
import { payerAddress } from '../../lib/ramp-fund'
import { setToken } from '../../lib/proxim-customer'
import { AdminFundsCheck } from './AdminFundsCheck'
import { AdminCheckout } from './AdminCheckout'
import { AdminCustomers } from './AdminCustomers'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)', B = 'var(--nan-bdr)'
const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12, fontFamily: SANS }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }
const input: React.CSSProperties = { padding: '9px 11px', borderRadius: 9, border: `1px solid ${B}`, background: 'transparent', color: 'var(--nan-text)', fontSize: 13, fontFamily: SANS, minWidth: 0 }
const h: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: 'var(--nan-text)', marginBottom: 8 }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--nan-text3)' }

type Reply = { success?: boolean; error?: string; code?: string; retryAfterSeconds?: number } & Record<string, unknown>
interface Bank { code: string; name: string }
interface Evt { deliveryId?: string; event?: string; receivedAt?: number; payload?: unknown }

async function call(action: string, params: Record<string, unknown> = {}): Promise<Reply> {
  try {
    return await adminJson<Reply>('/api/admin/proxim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...params }) })
  } catch { return { success: false, error: 'Could not reach the server.' } }
}
/** One readable line for a failed call, using Proxim's own error text. */
const problem = (r: Reply) => `${r.error ?? 'Something went wrong.'}${r.code ? ` (${r.code})` : ''}${r.retryAfterSeconds ? ` Try again in ${r.retryAfterSeconds}s.` : ''}`

export function AdminProxim() {
  const [env, setEnv] = useState<{ configured: boolean; environment: string } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [search, setSearch] = useState('gtb')
  const [banks, setBanks] = useState<Bank[]>([])
  const [acct, setAcct] = useState({ bankCode: '058', accountNumber: '' })
  const [holder, setHolder] = useState('')
  const [amount, setAmount] = useState('25000')
  const [session, setSession] = useState<{ sessionId?: string; checkoutUrl?: string; status?: string } | null>(null)
  const [events, setEvents] = useState<Evt[]>([])
  const [ownerId, setOwnerId] = useState('')
  const [ownerInfo, setOwnerInfo] = useState('')
  const { address: wagmiAddress } = useAccount()
  const ownerAddress = () => { try { return payerAddress({ address: wagmiAddress }) } catch { return '' } }

  const run = async (name: string, fn: () => Promise<void>) => { setBusy(name); setMsg(null); await fn(); setBusy('') }
  const fail = (r: Reply) => setMsg({ ok: false, text: problem(r) })

  const loadEvents = useCallback(async () => {
    const r = await call('events')
    if (r.success) setEvents((r.events as Evt[]) ?? [])
  }, [])

  useEffect(() => {
    const t = setTimeout(() => {
      void call('status').then(r => { if (r.success) setEnv({ configured: Boolean(r.configured), environment: String(r.environment) }) })
      void loadEvents()
    }, 0)
    return () => clearTimeout(t)
  }, [loadEvents])

  return (
    <div style={{ fontFamily: SANS }}>
      <AdminFundsCheck />
      <div style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={h}>Proxim API</div>
          <div style={muted}>
            {env === null ? 'Checking...' : !env.configured ? 'PROXIM_API_KEY is not set on the server.' : env.environment === 'test' ? 'Sandbox key: nothing here moves real money.' : env.environment === 'live' ? 'LIVE key: sessions you create are real.' : 'Key found, but it does not start with prx_test_ or prx_live_.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={btn} disabled={busy === 'me'} onClick={() => void run('me', async () => {
            const r = await call('me')
            if (!r.success) return fail(r)
            const c = (r.compliance ?? {}) as { tier?: string; nairaKycStatus?: string; businessKybStatus?: string }
            // Any whole-number id Proxim names for this key (for example the account that owns it), with where it was found.
            const ids: string[] = []
            const walk = (o: unknown, path: string, depth: number) => {
              if (!o || typeof o !== 'object' || depth > 2) return
              for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
                if (typeof v === 'number' && Number.isSafeInteger(v) && /id$/i.test(k)) ids.push(`${path}${k}: ${v}`)
                else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, `${path}${k}.`, depth + 1)
              }
            }
            walk(r, '', 0)
            setMsg({ ok: true, text: `Key OK (${String(r.environment)}). Tier ${c.tier ?? '?'}, naira KYC ${c.nairaKycStatus ?? '?'}, KYB ${c.businessKybStatus ?? '?'}. Scopes: ${((r.allowedFeatures as string[]) ?? []).join(', ') || 'none'}. ${ids.length ? `Ids Proxim shows: ${ids.join(', ')}.` : 'Proxim shows no account id for this key.'}` })
          })}>Test key</button>
          <button style={btn} disabled={busy === 'ping'} onClick={() => void run('ping', async () => {
            const r = await call('ping')
            if (!r.success) return fail(r)
            setMsg({ ok: r.sent === true, text: r.sent === true ? 'Test ping delivered. Refresh the events list below.' : 'Ping was not delivered. Check the webhook URL on your key.' })
            setTimeout(() => { void loadEvents() }, 1500)
          })}>Send test ping</button>
        </div>
      </div>

      {msg && <div role="alert" style={{ ...card, fontSize: 13, color: msg.ok ? '#10B981' : '#EF4444' }}>{msg.text}</div>}

      <div style={card}>
        <div style={h}>Use the business account as my NAN account</div>
        <div style={{ ...muted, marginBottom: 10, lineHeight: 1.5 }}>
          For the wallet you are signed in with: NAN uses the Proxim account that owns this API key, and counts you as verified when Proxim's own record of that account shows it. Everyone else still verifies normally. Sending money out of that account still needs its Proxim PIN.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input style={{ ...input, width: 190 }} value={ownerId} onChange={e => setOwnerId(e.target.value.replace(/[^\d.-]/g, ''))} placeholder="Proxim user id (optional)" />
          <button style={btn} disabled={busy === 'owner'} onClick={() => void run('owner', async () => {
            const address = ownerAddress(); if (!address) return setMsg({ ok: false, text: 'Sign in with your own wallet first.' })
            const r = await call('link-owner', { address, userId: ownerId.replace(/\.0+$/, '') })
            if (!r.success || typeof r.token !== 'string') { setOwnerInfo(Array.isArray(r.ids) ? `Ids Proxim shows: ${(r.ids as string[]).join(', ') || 'none'}` : ''); return fail(r) }
            setToken(address, r.token)
            setMsg({ ok: true, text: `Linked to Proxim account ${String(r.userId)}. Open the NGN account or Cards page.` })
          })}>Link this wallet</button>
          <button style={btn} disabled={busy === 'myaccts'} onClick={() => void run('myaccts', async () => {
            const address = ownerAddress(); if (!address) return setMsg({ ok: false, text: 'Sign in with your own wallet first.' })
            const r = await call('my-accounts', { address, userId: ownerId.replace(/\.0+$/, '') })
            if (!r.success) return fail(r)
            const cur = (r.currencies as string[] | undefined) ?? []
            setOwnerInfo(JSON.stringify({ developerUserId: r.developerUserId, compliance: r.compliance, naira: r.naira, global: cur, balance: r.balance, held: r.held, shape: r.shape, source: r.source, tried: r.tried }, null, 1))
            setMsg(r.saved ? (r.ownerIdSaved ? { ok: true, text: `Saved your verified accounts for this wallet${r.naira ? ': naira' : ''}${cur.length ? `, ${cur.join(', ')}` : ''}. Opening accounts, sending money and cards now use your business account.` } : { ok: false, text: `Saved your accounts${cur.length ? ` (${cur.join(', ')})` : ''}, but Proxim did not name your business account id, so cards, sending money and opening accounts still ask for verification. Type the id in the box above and tap Pull again.` }) : { ok: false, text: 'Proxim returned no verified accounts to save.' })
          })}>Pull my verified accounts</button>
          <button style={btn} disabled={busy === 'ownercheck'} onClick={() => void run('ownercheck', async () => {
            const address = ownerAddress(); if (!address) return setMsg({ ok: false, text: 'Sign in with your own wallet first.' })
            const r = await call('owner-check', { address })
            if (!r.success) return fail(r)
            setOwnerInfo(r.linked === false ? 'This wallet is not linked.' : JSON.stringify({ savedUserId: r.userId, ownerLink: r.owner, compliance: r.compliance, naira: r.naira, balance: r.balance }, null, 1))
          })}>What does Proxim say?</button>
          <button style={btn} disabled={busy === 'unlink'} onClick={() => void run('unlink', async () => {
            const address = ownerAddress(); if (!address) return setMsg({ ok: false, text: 'Sign in with your own wallet first.' })
            const r = await call('unlink-owner', { address })
            if (!r.success) return fail(r)
            setToken(address, ''); setOwnerInfo('')
            setMsg({ ok: true, text: 'Unlinked. Open the NGN account page to set up as a normal customer.' })
          })}>Unlink</button>
        </div>
        {ownerInfo && <pre style={{ marginTop: 12, padding: '12px 14px', maxHeight: 320, overflow: 'auto', borderRadius: 12, background: 'var(--nan-surface2)', border: `1px solid ${B}`, color: 'var(--nan-text2)', fontSize: 12, lineHeight: 1.55, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", whiteSpace: 'pre-wrap', wordBreak: 'break-word', userSelect: 'text' }}>{ownerInfo}</pre>}
      </div>

      <div style={card}>
        <div style={h}>Bank lookup</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input style={input} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search banks" />
          <button style={btn} disabled={busy === 'banks'} onClick={() => void run('banks', async () => {
            const r = await call('banks', { search })
            if (!r.success) return fail(r)
            const list = (r.banks as Bank[]) ?? []
            setBanks(list)
            if (!list.length) setMsg({ ok: false, text: 'No banks matched.' })
          })}>Search</button>
        </div>
        {banks.length > 0 && (
          <div style={{ ...muted, marginBottom: 10 }}>
            {banks.slice(0, 8).map(b => (
              <button key={b.code} style={{ ...btn, marginRight: 6, marginBottom: 6, fontSize: 12 }} onClick={() => setAcct(a => ({ ...a, bankCode: b.code }))}>{b.name} ({b.code})</button>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input style={{ ...input, width: 90 }} value={acct.bankCode} onChange={e => setAcct(a => ({ ...a, bankCode: e.target.value }))} placeholder="Bank code" />
          <input style={input} inputMode="numeric" maxLength={10} value={acct.accountNumber} onChange={e => setAcct(a => ({ ...a, accountNumber: e.target.value.replace(/\D/g, '') }))} placeholder="10-digit account number" />
          <button style={btn} disabled={busy === 'resolve'} onClick={() => void run('resolve', async () => {
            setHolder('')
            const r = await call('resolve', acct)
            if (!r.success) return fail(r)
            const name = [r.accountName, r.account_name].find((v): v is string => typeof v === 'string' && v.length > 0)
            setHolder(name ?? JSON.stringify(r))
          })}>Check name</button>
        </div>
        {holder && <div style={{ marginTop: 10, fontSize: 13, color: 'var(--nan-text)' }}>Account holder: <b>{holder}</b></div>}
      </div>

      <div style={card}>
        <div style={h}>Test checkout</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input style={{ ...input, width: 120 }} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          <span style={muted}>NGN</span>
          <button style={btn} disabled={busy === 'checkout'} onClick={() => void run('checkout', async () => {
            setSession(null)
            const r = await call('checkout-create', { amount: Number(amount), currency: 'NGN', origin: window.location.origin, reference: `nan_admin_${Date.now()}` })
            if (!r.success) return fail(r)
            setSession(r.session as typeof session)
          })}>Create checkout</button>
        </div>
        {session?.checkoutUrl && (
          <div style={{ marginTop: 10, fontSize: 13 }}>
            <div style={muted}>{session.sessionId} ({session.status})</div>
            <a href={session.checkoutUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--nan-blue)', wordBreak: 'break-all' }}>{session.checkoutUrl}</a>
          </div>
        )}
      </div>

      <AdminCheckout />
      <AdminCustomers />

      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div style={{ ...h, marginBottom: 0 }}>Webhook events received</div>
          <button style={btn} onClick={() => void loadEvents()}>Refresh</button>
        </div>
        {events.length === 0 && <div style={muted}>None yet. Send a test ping, or pay a test checkout.</div>}
        {events.map((e, i) => (
          <div key={e.deliveryId ?? i} style={{ padding: '8px 0', borderTop: i ? `1px solid ${B}` : 'none', fontSize: 13, color: 'var(--nan-text)' }}>
            <b>{e.event ?? 'event'}</b> <span style={muted}>{e.receivedAt ? new Date(e.receivedAt).toLocaleString() : ''}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
