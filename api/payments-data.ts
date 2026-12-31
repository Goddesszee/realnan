/**
 * api/payments-data.ts — merged handler for payment-requests and recurring-tasks
 * Replaces api/payment-requests.ts and api/recurring-tasks.ts (both deleted).
 *
 * Route selection via query param:  ?type=payment-requests | recurring-tasks
 * All CRUD operations use the same method semantics as before.
 * The id for PATCH/DELETE is passed as ?id=<id>.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { randomBytes } from 'crypto'
import { getRedis } from './_redis.js'
import { invoiceClaimEmail, invoiceReceiptEmail } from './_emails.js'
import { clientIpOf, getCaller, limit, sameSiteOnly, walletFor } from './_caller.js'
import { payEnough } from './_pay-tolerance.js'
import { ownerLogo } from './_logo.js'

// ── Invoice-claim helpers (merged from api/invoice-claim.ts) ──────────────────
const ARC_CHAIN_ID  = 5042
const USDC_ARC      = '0x3600000000000000000000000000000000000000' // arc-studio-allow-onchain-literal
const TRANSFER_SIG  = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // arc-studio-allow-onchain-literal
const USDC_DECIMALS = 6

function arcRpcUrl(): string {
  const base  = process.env.RPC_PROXY_BASE_URL
  const token = process.env.RPC_PROXY_TOKEN
  const chains = process.env.RPC_PROXY_CHAINS ?? ''
  if (base && token && chains.split(',').map(s => s.trim()).includes(String(ARC_CHAIN_ID)))
    return `${base}/api/rpc/${ARC_CHAIN_ID}?_rpc_token=${token}`
  return 'https://rpc.mainnet.arc.io' // arc-studio-allow-onchain-literal
}

async function arcRpc(method: string, params: unknown[]): Promise<unknown> {
  const r = await fetch(arcRpcUrl(), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const j = await r.json() as { result?: unknown; error?: { message: string } }
  if (j.error) throw new Error(j.error.message)
  return j.result
}

function addrTopic(addr: string) { return '0x' + addr.replace(/^0x/, '').toLowerCase().padStart(64, '0') }

interface LogEntry { topics: string[]; data: string; transactionHash: string }

/** A transfer that pays at least the amount due, to the invoice's wallet, that no other invoice has already used (`used` says so). */
async function findMatchingTransfer(toAddress: string, expectedAmount: number, issuedAt: string, used: (txHash: string) => Promise<boolean> = async () => false) {
  try {
    const expectedRaw = BigInt(Math.round(expectedAmount * Math.pow(10, USDC_DECIMALS)))
    const nowBlock    = Number(await arcRpc('eth_blockNumber', []))
    const ageSeconds  = Math.max(0, (Date.now() - new Date(issuedAt || 0).getTime()) / 1000)
    const fromBlock   = Math.max(0, nowBlock - Math.min(Math.ceil(ageSeconds / 1.4) + 200, Math.ceil(30 * 86400 / 1.4)))
    const logs = await arcRpc('eth_getLogs', [{
      fromBlock: '0x' + fromBlock.toString(16), toBlock: 'latest',
      address: USDC_ARC, topics: [TRANSFER_SIG, null, addrTopic(toAddress)],
    }]) as LogEntry[]
    for (const log of (logs ?? []).reverse()) {
      const amount = BigInt('0x' + log.data.replace(/^0x/, '').padStart(64, '0'))
      // What is due, or up to 2% short (a card or bank can take a small fee), and a payment can settle only one invoice.
      if (payEnough(amount, expectedRaw) && !(await used(log.transactionHash)))
        return { matched: true, txHash: log.transactionHash, foundAmount: Number(amount) / Math.pow(10, USDC_DECIMALS) }
    }
    return { matched: false, txHash: undefined as string | undefined, foundAmount: undefined as number | undefined }
  } catch { return { matched: false, txHash: undefined as string | undefined, foundAmount: undefined as number | undefined } }
}

async function buildClaimAiSummary(opts: { matched: boolean; txHash?: string; foundAmount?: number; expectedAmount: number; currency: string; invoiceNumber: string; customerName: string; merchantName: string }): Promise<string> {
  const { matched, txHash, foundAmount, expectedAmount, currency, invoiceNumber, customerName, merchantName } = opts
  const prompt = matched
    ? `Invoice ${invoiceNumber} for ${merchantName}: ${customerName} claimed payment. Onchain scan confirmed ${foundAmount?.toFixed(2)} ${currency} (tx ${txHash?.slice(0, 14)}). One sentence confirming funds are in the wallet.`
    : `Invoice ${invoiceNumber} for ${merchantName}: ${customerName} claimed to send ${expectedAmount.toFixed(2)} ${currency} but no matching transfer found yet. One sentence telling merchant to check wallet soon.`
  const call = async (key: string, base: string, model: string) => {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: 'Nαn reconciliation AI. One sentence, no markdown.' }, { role: 'user', content: prompt }], max_tokens: 80 }),
    })
    const d = await r.json() as { choices?: Array<{ message: { content: string } }>; error?: { message: string } }
    if (d.error) throw new Error(d.error.message)
    return d.choices?.[0]?.message?.content?.trim() ?? ''
  }
  if (process.env.OPENAI_API_KEY) try { const s = await call(process.env.OPENAI_API_KEY, 'https://api.openai.com/v1', 'gpt-4o-mini'); if (s) return s } catch { /* fallthrough */ }
  if (process.env.GROQ_API_KEY)   try { const s = await call(process.env.GROQ_API_KEY, 'https://api.groq.com/openai/v1', 'llama-3.1-8b-instant'); if (s) return s } catch { /* fallthrough */ }
  return matched
    ? `Payment of ${(foundAmount ?? expectedAmount).toFixed(2)} ${currency} confirmed on Arc — funds are in your wallet.`
    : `${customerName} claims to have sent ${expectedAmount.toFixed(2)} ${currency} — no matching transfer found yet, check your wallet in a few minutes.`
}

async function sendClaimEmail(to: string, subject: string, html: string) {
  if (process.env.RESEND_API_KEY) {
    try { await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Nαn Payments <notifications@nanarc.xyz>', to, subject, html }) }) } catch { /* ignore */ }
    return
  }
  if (process.env.SMTP_USER) {
    try {
      const nm = await import('nodemailer')
      const t = nm.default.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_PORT === '465', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
      await t.sendMail({ from: `Nαn <${process.env.SMTP_USER}>`, to, subject, html })
    } catch { /* ignore */ }
  }
}

function walletKey(req: VercelRequest): string {
  return (req.headers['x-wallet-address'] as string | undefined ?? '').toLowerCase()
}

// ── Payment Request types ──────────────────────────────────────────────────────
interface StoredPR {
  id: string; refNumber: string; title: string; description?: string
  recipientName?: string; amount: number; currency: string; note?: string
  reference?: string; dueDate?: string; createdAt: string; status: string
  paidAt?: string; paidTxHash?: string; paidAmount?: number; creatorAddress?: string
  updatedAt: string
}

// ── Recurring Task types ───────────────────────────────────────────────────────
interface StoredTask {
  id: string; name: string; recipient: string; amount: string
  active: boolean; frequency: string; nextRunAt?: string
  lastRun?: string; lastTxHash?: string; runCount: number; createdAt: string
}

/** Only these fields can be changed by an update; ids, owners and anything else the page sends are ignored. */
const PR_FIELDS = ['title', 'description', 'recipientName', 'amount', 'currency', 'note', 'reference', 'dueDate', 'status', 'paidAt', 'paidTxHash', 'paidAmount']
const TASK_FIELDS = ['name', 'recipient', 'amount', 'active', 'frequency', 'nextRunAt', 'lastRun', 'lastTxHash', 'runCount']
const GROUP_FIELDS = ['title', 'description', 'amount', 'currency', 'note', 'status', 'members', 'participants', 'dueDate', 'updatedAt', 'paid', 'payments', 'total', 'splitType']
function pick(body: Record<string, unknown> | undefined, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of keys) if (body && Object.prototype.hasOwnProperty.call(body, k)) out[k] = body[k]
  return out
}
const INV_ID = /^[A-Za-z0-9_-]{6,80}$/

function rand() { return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }

// ── NAN AI chat history (private to the signed-in user) ─────────────────────
// Only for people with a NAN session token. The token is checked against the session record
// the login step wrote, so nobody can read or write a chat by guessing an address.
interface ChatSession { email?: string; walletAddress?: string }
const CHAT_MAX_MESSAGES = 60
const CHAT_MAX_BYTES = 150_000

async function handleAgentChat(req: VercelRequest, res: VercelResponse) {
  const kv = getRedis()
  if (!kv) return res.json({ success: true, messages: [], warning: 'storage_not_configured' })
  // The signed-in cookie first. Older email-code logins keep working through their own session record.
  const caller = await getCaller(kv, req)
  let identity = caller ? (caller.email || caller.wallets[0] || '').toLowerCase() : ''
  if (!identity) {
    const auth = req.headers.authorization
    const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
    if (!token || token.length > 200) return res.status(401).json({ success: false, error: 'Sign in to sync your chat' })
    let session: ChatSession | null = null
    try { session = await kv.get<ChatSession>(`session:${token}`) } catch { /* treated as signed out */ }
    identity = (session?.email || session?.walletAddress || '').toLowerCase()
  }
  if (!identity) return res.status(401).json({ success: false, error: 'Session expired. Sign in again.' })
  const key = `chat:${identity}`

  if (req.method === 'GET') {
    const stored = await kv.get<{ messages: unknown[]; updatedAt: number }>(key)
    return res.json({ success: true, messages: stored?.messages ?? [], updatedAt: stored?.updatedAt ?? 0 })
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const body = req.body as { messages?: unknown }
    if (!Array.isArray(body?.messages)) return res.status(400).json({ success: false, error: 'messages must be a list' })
    const clean = (body.messages as Record<string, unknown>[])
      .filter(m => m && typeof m.id === 'string' && (m.role === 'user' || m.role === 'agent') && typeof m.content === 'string')
      .slice(-CHAT_MAX_MESSAGES)
      .map(m => ({ ...m, id: String(m.id).slice(0, 80), content: String(m.content).slice(0, 4000) }))
    if (JSON.stringify(clean).length > CHAT_MAX_BYTES) return res.status(413).json({ success: false, error: 'Chat is too large to sync' })
    const updatedAt = Date.now()
    await kv.set(key, { messages: clean, updatedAt }, { ex: 60 * 60 * 24 * 90 })
    return res.json({ success: true, updatedAt })
  }

  if (req.method === 'DELETE') {
    await kv.del(key)
    return res.json({ success: true })
  }
  return res.status(405).json({ success: false, error: 'Method not allowed' })
}

// ── Bank details people publish so a pay link can show "pay by bank transfer" (naira and international accounts) ──
type PayAccountRow = { code: string; title: string; rows: Array<[string, string]> }
function cleanPayAccounts(v: unknown): PayAccountRow[] {
  if (!Array.isArray(v)) return []
  // eslint-disable-next-line no-control-regex
  const text = (x: unknown, n: number) => String(x ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n)
  const out: PayAccountRow[] = []
  for (const a of v.slice(0, 10) as Array<{ code?: unknown; title?: unknown; rows?: unknown }>) {
    const code = text(a?.code, 6).toUpperCase()
    if (!/^[A-Z]{3}$/.test(code) || !Array.isArray(a.rows)) continue
    const rows: Array<[string, string]> = []
    for (const r of (a.rows as unknown[]).slice(0, 12)) {
      if (!Array.isArray(r)) continue
      const k = text(r[0], 40), val = text(r[1], 160)
      if (k && val) rows.push([k, val])
    }
    if (rows.length) out.push({ code, title: text(a.title, 40) || code, rows })
  }
  return out
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Only the app's own pages may call this from a browser, and the answer is never shared with another site.
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-wallet-address, authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()

  const type = (req.query.type ?? '') as string
  // A pay link is opened by people who are not signed in (and may be on another site): the public invoice read and the payer's claim.
  const isPublicRoute =
    (type === 'invoices' && req.method === 'GET' && !!(req.query.id ?? '')) ||
    (type === 'invoice-claim' && req.method === 'POST') ||
    (type === 'pay-details' && req.method === 'GET')
  if (!isPublicRoute && !sameSiteOnly(req, res)) return
  if (isPublicRoute) res.setHeader('Access-Control-Allow-Origin', '*')
  if (type === 'agent-chat') return handleAgentChat(req, res)

  const kv = getRedis()

  // Everything else belongs to a signed-in person. The wallet the page names (x-wallet-address) is only a hint: it is used
  // when it is one of the caller's own wallets and refused otherwise, so nobody can read or change another wallet's data.
  let caller: Awaited<ReturnType<typeof getCaller>> = null
  let wallet = ''
  if (!isPublicRoute && kv) {
    caller = await getCaller(kv, req)
    if (!caller) return res.status(401).json({ success: false, error: 'Please sign in.', code: 'no_session' })
    const w = walletFor(caller, walletKey(req), res)
    if (!w) return
    wallet = w
  } else if (!isPublicRoute) {
    wallet = walletKey(req)
    if (!wallet) return res.status(401).json({ success: false, error: 'Please sign in.' })
  }

  // ── PAY DETAILS (public read by wallet address; only the wallet's owner can save) ──
  if (type === 'pay-details') {
    if (!kv) return res.json({ success: true, accounts: [] })
    if (req.method === 'GET') {
      const a = String(req.query.address ?? '').toLowerCase()
      if (!/^0x[0-9a-f]{40}$/.test(a)) return res.status(400).json({ success: false, accounts: [] })
      if (!(await limit(kv, 'paydet', clientIpOf(req), 120, 600))) return res.status(429).json({ success: false, accounts: [] })
      res.setHeader('Cache-Control', 'public, max-age=60')
      return res.json({ success: true, accounts: (await kv.get<PayAccountRow[]>(`paydet:${a}`)) ?? [] })
    }
    if (req.method === 'POST') {
      const accounts = cleanPayAccounts((req.body as { accounts?: unknown } | undefined)?.accounts)
      const key = `paydet:${wallet.toLowerCase()}`
      if (accounts.length) await kv.set(key, accounts); else await kv.del(key)
      return res.json({ success: true, saved: accounts.length })
    }
    return res.status(405).json({ success: false })
  }

  // ── PAYMENT REQUESTS ────────────────────────────────────────────────────────
  if (type === 'payment-requests') {
    const storeKey = `pr:${wallet}`

    if (!kv) {
      if (req.method === 'GET') return res.json({ success: true, requests: [], warning: 'storage_not_configured' })
      return res.json({ success: true, warning: 'storage_not_configured' })
    }

    if (req.method === 'GET') {
      const list = (await kv.get<StoredPR[]>(storeKey)) ?? []
      return res.json({ success: true, requests: list })
    }

    if (req.method === 'POST') {
      const body = req.body as Partial<StoredPR>
      if (!body.title || !body.amount || !body.currency)
        return res.status(400).json({ success: false, error: 'title, amount, currency required' })
      const list = (await kv.get<StoredPR[]>(storeKey)) ?? []
      const seq = (list.length + 1).toString().padStart(4, '0')
      const pr: StoredPR = {
        id: body.id ?? `pr-${rand()}`,
        refNumber: body.refNumber ?? `NAN-PR-${seq}`,
        title: body.title, description: body.description,
        recipientName: body.recipientName, amount: Number(body.amount),
        currency: body.currency, note: body.note, reference: body.reference,
        dueDate: body.dueDate, createdAt: body.createdAt ?? new Date().toISOString(),
        status: body.status ?? 'pending', paidAt: body.paidAt, paidTxHash: body.paidTxHash,
        paidAmount: body.paidAmount, creatorAddress: body.creatorAddress ?? wallet,
        updatedAt: new Date().toISOString(),
      }
      list.unshift(pr)
      await kv.set(storeKey, list.slice(0, 500), { ex: 60 * 60 * 24 * 90 })
      return res.json({ success: true, request: pr })
    }

    if (req.method === 'PATCH') {
      const id = (req.query.id ?? (req.url ?? '').split('/').pop()) as string
      const list = (await kv.get<StoredPR[]>(storeKey)) ?? []
      const idx = list.findIndex(r => r.id === id)
      if (idx === -1) return res.status(404).json({ success: false, error: 'Not found' })
      list[idx] = { ...list[idx], ...pick(req.body as Record<string, unknown>, PR_FIELDS) as Partial<StoredPR>, id, updatedAt: new Date().toISOString() }
      await kv.set(storeKey, list, { ex: 60 * 60 * 24 * 90 })
      return res.json({ success: true, request: list[idx] })
    }

    if (req.method === 'DELETE') {
      const id = (req.query.id ?? (req.url ?? '').split('/').pop()) as string
      const list = (await kv.get<StoredPR[]>(storeKey)) ?? []
      await kv.set(storeKey, list.filter(r => r.id !== id), { ex: 60 * 60 * 24 * 90 })
      return res.json({ success: true })
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' })
  }

  // ── RECURRING TASKS ─────────────────────────────────────────────────────────
  if (type === 'recurring-tasks') {
    const storeKey = `rt:${wallet}`

    if (!kv) {
      if (req.method === 'GET') return res.json({ success: true, tasks: [], warning: 'storage_not_configured' })
      return res.json({ success: true, warning: 'storage_not_configured' })
    }

    if (req.method === 'GET') {
      const list = (await kv.get<StoredTask[]>(storeKey)) ?? []
      return res.json({ success: true, tasks: list })
    }

    if (req.method === 'POST') {
      const body = req.body as Partial<StoredTask> & { workspace?: string }
      // A business schedule is paid with a PIN each time and stays on the person's device. The server never keeps one.
      if (body.workspace === 'business') return res.status(400).json({ success: false, error: 'Business schedules stay on your device.' })
      if (!body.name || !body.recipient || !body.amount)
        return res.status(400).json({ success: false, error: 'name, recipient, amount required' })
      const list = (await kv.get<StoredTask[]>(storeKey)) ?? []
      const task: StoredTask = {
        id: body.id ?? `rec-${rand()}`,
        name: body.name, recipient: body.recipient, amount: body.amount,
        active: body.active ?? true, frequency: body.frequency ?? 'manual',
        nextRunAt: body.nextRunAt, lastRun: body.lastRun, lastTxHash: body.lastTxHash,
        runCount: body.runCount ?? 0, createdAt: body.createdAt ?? new Date().toISOString(),
      }
      list.push(task)
      await kv.set(storeKey, list.slice(0, 200), { ex: 60 * 60 * 24 * 365 })
      // Register this wallet in the global cron index so the hourly cron can find it
      if (task.active && task.frequency !== 'manual') {
        try { await kv.sadd('rt_index', wallet) } catch { /* non-fatal */ }
      }
      return res.json({ success: true, task })
    }

    if (req.method === 'PATCH') {
      const id = (req.query.id ?? (req.url ?? '').split('/').pop()) as string
      const list = (await kv.get<StoredTask[]>(storeKey)) ?? []
      const idx = list.findIndex(t => t.id === id)
      if (idx === -1) return res.status(404).json({ success: false, error: 'Not found' })
      list[idx] = { ...list[idx], ...pick(req.body as Record<string, unknown>, TASK_FIELDS) as Partial<StoredTask>, id }
      await kv.set(storeKey, list, { ex: 60 * 60 * 24 * 365 })
      return res.json({ success: true, task: list[idx] })
    }

    if (req.method === 'DELETE') {
      const id = (req.query.id ?? (req.url ?? '').split('/').pop()) as string
      const list = (await kv.get<StoredTask[]>(storeKey)) ?? []
      await kv.set(storeKey, list.filter(t => t.id !== id), { ex: 60 * 60 * 24 * 365 })
      return res.json({ success: true })
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' })
  }

  // ── INVOICES ──────────────────────────────────────────────────────────────────
  // GET    /api/invoices/:id  — public (no wallet header needed) — used by pay-link recipients
  // POST   /api/invoices      — upsert (wallet header used as owner key)
  // DELETE /api/invoices/:id  — requires wallet header matching creator
  if (type === 'invoices') {
    // Extract id from query or URL path segment
    const id = (req.query.id ?? (req.url ?? '').split('?')[0].split('/').filter(Boolean).pop()) as string | undefined

    // GET by id — public: the person paying opens a pay link. Owner details and the customer's email are not part of it.
    if (req.method === 'GET' && id) {
      if (!kv) return res.json({ success: false, error: 'storage_not_configured' })
      if (!INV_ID.test(id)) return res.status(404).json({ success: false, error: 'Invoice not found' })
      if (!(await limit(kv, 'invget', clientIpOf(req), 120, 600))) return res.status(429).json({ success: false, error: 'Too many requests. Please wait a moment.' })
      const inv = await kv.get<Record<string, unknown>>(`inv:${id}`)
      if (!inv) return res.status(404).json({ success: false, error: 'Invoice not found' })
      const { _owner: _o, _ownerEmail: _e, customerEmail: _c, ...publicInvoice } = inv
      // The logo belongs to the business: only a business invoice shows one.
      const logoUrl = inv.workspace === 'business' ? await ownerLogo(kv, _e, _o) : ''
      void _o; void _e; void _c
      // The logo shown is always the owner's saved one, never a value that came in with the invoice.
      return res.json({ success: true, invoice: { ...publicInvoice, logoUrl: logoUrl || undefined } })
    }

    // POST — create or update an invoice. Only the wallet that made it can change it.
    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>
      const invId = (body.id as string | undefined) ?? `inv-${rand()}`
      if (!INV_ID.test(invId)) return res.status(400).json({ success: false, error: 'Invalid invoice id' })
      if (!body.businessName || !body.customerName) {
        return res.status(400).json({ success: false, error: 'businessName and customerName required' })
      }
      if (kv) {
        const existing = await kv.get<Record<string, unknown>>(`inv:${invId}`)
        // An existing invoice belongs to whoever made it. Anyone else (and any older invoice saved with no owner) gets a refusal, not an overwrite.
        if (existing && existing._owner !== wallet) return res.status(403).json({ success: false, error: 'This invoice belongs to another account.' })
      }
      // The owner and the owner's email come from the sign-in, never from what the page sends.
      // Whether it is a business invoice is set once, when it is made, and only ever 'business' or nothing.
      const existingWs = kv ? (await kv.get<{ workspace?: string }>(`inv:${invId}`))?.workspace : undefined
      const workspace = (existingWs ?? (body as { workspace?: unknown }).workspace) === 'business' ? 'business' : undefined
      const toStore = { ...body, workspace, logoUrl: undefined, id: invId, _owner: wallet, _ownerEmail: caller?.email || undefined, _savedAt: new Date().toISOString() }
      if (kv) {
        await kv.set(`inv:${invId}`, toStore, { ex: 60 * 60 * 24 * 180 }) // 180 days TTL
      }
      return res.json({ success: true, invoice: toStore })
    }

    // DELETE — only the wallet that made it
    if (req.method === 'DELETE' && id) {
      if (!kv) return res.json({ success: true })
      const existing = await kv.get<Record<string, unknown>>(`inv:${id}`)
      if (existing && existing._owner !== wallet)
        return res.status(403).json({ success: false, error: 'Forbidden' })
      await kv.del(`inv:${id}`)
      return res.json({ success: true })
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' })
  }

  // ── INVOICE CLAIM ─────────────────────────────────────────────────────────────
  // POST /api/invoice-claim  { invoiceId, txHash?, payerName? }
  if (type === 'invoice-claim') {
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' })
    const { invoiceId, txHash: claimedTxHash, payerName } =
      (req.body ?? {}) as { invoiceId?: string; txHash?: string; payerName?: string }
    if (!invoiceId || !INV_ID.test(invoiceId)) return res.status(400).json({ success: false, error: 'invoiceId required' })
    if (!kv) return res.status(503).json({ success: false, error: 'storage_not_configured' })
    // Anyone with the pay link can claim, so each claim is limited per person and per invoice (it sends an email and runs the summary).
    if (!(await limit(kv, 'claimip', clientIpOf(req), 10, 3600)) || !(await limit(kv, 'claiminv', invoiceId, 20, 86400)))
      return res.status(429).json({ success: false, error: 'Too many claims. Please wait and try again.' })
    if (claimedTxHash !== undefined && !/^0x[0-9a-fA-F]{64}$/.test(String(claimedTxHash))) return res.status(400).json({ success: false, error: 'Invalid transaction hash' })

    interface ClaimInvoice {
      id: string; number: string; businessName: string; businessEmail?: string
      customerName: string; customerEmail?: string; amountDue: number; total: number; currency: string
      payToAddress?: string; issuedDate?: string; createdAt?: string
      _owner?: string; _ownerEmail?: string; status?: string; workspace?: string
    }
    interface ClaimNotif {
      id: string; userEmail: string; type: string; title: string; body: string
      read: boolean; createdAt: string; invoiceId?: string; claimId?: string
      matched?: boolean; txHash?: string; aiSummary?: string; workspace?: 'personal' | 'business'
    }

    const inv = await kv.get<ClaimInvoice>(`inv:${invoiceId}`)
    if (!inv) return res.status(404).json({ success: false, error: 'Invoice not found' })

    const claimId  = `claim-${randomBytes(6).toString('hex')}`
    const issuedAt = inv.issuedDate ?? inv.createdAt ?? new Date(Date.now() - 7 * 86400_000).toISOString()

    const usedBy = async (h: string) => { const v = await kv.get<string>(`invpaid:${h.toLowerCase()}`).catch(() => null); return !!v && v !== invoiceId }
    let { matched, txHash: foundTxHash, foundAmount } = inv.payToAddress
      ? await findMatchingTransfer(inv.payToAddress, inv.amountDue, issuedAt, usedBy)
      : { matched: false, txHash: undefined, foundAmount: undefined }
    // Take the payment for this invoice, once. If another claim took it first, this one is not paid.
    if (matched && foundTxHash) {
      const won = await kv.set(`invpaid:${foundTxHash.toLowerCase()}`, invoiceId, { nx: true, ex: 60 * 60 * 24 * 365 })
      if (!won && (await kv.get<string>(`invpaid:${foundTxHash.toLowerCase()}`)) !== invoiceId) { matched = false; foundTxHash = undefined; foundAmount = undefined }
    }

    const resolvedTxHash = foundTxHash ?? claimedTxHash
    const customerDisplay = String(payerName ?? inv.customerName ?? 'Your customer').replace(/[\u0000-\u001f<>]/g, '').slice(0, 60)
    const currency = inv.currency ?? 'USDC'

    const aiSummary = await buildClaimAiSummary({
      matched, txHash: resolvedTxHash, foundAmount,
      expectedAmount: inv.amountDue, currency,
      invoiceNumber: inv.number, customerName: customerDisplay, merchantName: inv.businessName,
    })

    if (matched) {
      await kv.set(`inv:${invoiceId}`, {
        ...inv, status: 'paid', amountPaid: inv.total, amountDue: 0,
        paidAt: new Date().toISOString(), paidTxHash: resolvedTxHash,
        reconciled: true, reconciledAt: new Date().toISOString(), reconciledBy: 'onchain', claimId,
      }, { ex: 60 * 60 * 24 * 180 })
    }

    // Write notification using same key pattern as community.ts:
    // lpush to notifs:<email> so it appears in the merchant's notification bell.
    // Priority: _ownerEmail (login email stored at save time) > businessEmail > _owner wallet.
    const notifEmail = inv._ownerEmail ?? inv.businessEmail ?? inv._owner
    if (notifEmail) {
      const notif: ClaimNotif = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userEmail: notifEmail,
        type: matched ? 'invoice_paid' : 'invoice_claimed',
        title: matched ? `Invoice ${inv.number} paid ✓` : `Payment claimed — ${inv.number}`,
        body: aiSummary, read: false, createdAt: new Date().toISOString(),
        invoiceId, claimId, matched, txHash: resolvedTxHash, aiSummary,
        // The bell of the workspace the invoice was made in: a business invoice never shows up in the personal feed.
        workspace: inv.workspace === 'business' ? 'business' : 'personal',
      }
      await kv.lpush(`notifs:${notifEmail}`, notif)
      await kv.ltrim(`notifs:${notifEmail}`, 0, 99)
    }

    // Tell the invoice owner: businessEmail first, otherwise the email they signed in with.
    const ownerTo = inv.businessEmail || inv._ownerEmail
    if (ownerTo && ownerTo.includes('@')) {
      const { subject, html } = invoiceClaimEmail({
        invoiceNumber: inv.number, customerName: customerDisplay,
        amount: inv.amountDue, currency, matched, txHash: resolvedTxHash, aiSummary, invoiceId,
      })
      await sendClaimEmail(ownerTo, subject, html)
    }

    // Receipt for the payer, only once the payment is confirmed onchain.
    if (matched && inv.customerEmail && inv.customerEmail.includes('@') && inv.customerEmail !== ownerTo) {
      const { subject, html } = invoiceReceiptEmail({
        invoiceNumber: inv.number, businessName: inv.businessName,
        amount: foundAmount ?? inv.total, currency, txHash: resolvedTxHash,
      })
      await sendClaimEmail(inv.customerEmail, subject, html)
    }

    return res.json({ success: true, claimId, matched, txHash: resolvedTxHash, aiSummary })
  }

  // ── GROUP PAYMENT REQUESTS ───────────────────────────────────────────────────
  if (type === 'group-payment-requests') {
    const storeKey = `gpr:${wallet}`

    if (!kv) {
      if (req.method === 'GET') return res.json({ success: true, groups: [], warning: 'storage_not_configured' })
      return res.json({ success: true, warning: 'storage_not_configured' })
    }

    if (req.method === 'GET') {
      const list = (await kv.get<unknown[]>(storeKey)) ?? []
      return res.json({ success: true, groups: list })
    }

    if (req.method === 'POST') {
      const body = req.body as Record<string, unknown>
      if (!body.id || !body.title) return res.status(400).json({ success: false, error: 'id and title required' })
      const list = (await kv.get<unknown[]>(storeKey)) ?? []
      const existing = list.findIndex((g: unknown) => (g as Record<string, unknown>).id === body.id)
      if (existing >= 0) list[existing] = body
      else list.unshift(body)
      await kv.set(storeKey, list.slice(0, 200), { ex: 60 * 60 * 24 * 90 })
      return res.json({ success: true, group: body })
    }

    if (req.method === 'PATCH') {
      const id = req.query.id as string
      const list = (await kv.get<Record<string, unknown>[]>(storeKey)) ?? []
      const idx = list.findIndex(g => g.id === id)
      if (idx === -1) return res.status(404).json({ success: false, error: 'Not found' })
      list[idx] = { ...list[idx], ...pick(req.body as Record<string, unknown>, GROUP_FIELDS), id }
      await kv.set(storeKey, list, { ex: 60 * 60 * 24 * 90 })
      return res.json({ success: true, group: list[idx] })
    }

    if (req.method === 'DELETE') {
      const id = req.query.id as string
      const list = (await kv.get<Record<string, unknown>[]>(storeKey)) ?? []
      await kv.set(storeKey, list.filter(g => g.id !== id), { ex: 60 * 60 * 24 * 90 })
      return res.json({ success: true })
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' })
  }

  // ── AGENT WALLET STATE ────────────────────────────────────────────────────────
  if (type === 'agent-wallet-state') {
    const storeKey = `aws:${wallet}`

    if (!kv) {
      if (req.method === 'GET') return res.json({ success: true, state: null, warning: 'storage_not_configured' })
      return res.json({ success: true, warning: 'storage_not_configured' })
    }

    if (req.method === 'GET') {
      const state = await kv.get<Record<string, unknown>>(storeKey)
      return res.json({ success: true, state: state ?? null })
    }

    if (req.method === 'POST' || req.method === 'PATCH') {
      const body = req.body as Record<string, unknown>
      // Never persist encryptionKey server-side
      const { encryptionKey: _drop, ...safe } = body as Record<string, unknown> & { encryptionKey?: unknown }
      const existing = (await kv.get<Record<string, unknown>>(storeKey)) ?? {}
      const merged = { ...existing, ...safe, updatedAt: new Date().toISOString() }
      await kv.set(storeKey, merged, { ex: 60 * 60 * 24 * 365 })
      return res.json({ success: true, state: merged })
    }

    if (req.method === 'DELETE') {
      await kv.del(storeKey)
      return res.json({ success: true })
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' })
  }

  return res.status(400).json({ success: false, error: 'type param required: payment-requests | recurring-tasks | invoices | invoice-claim | group-payment-requests | agent-wallet-state' })
}
