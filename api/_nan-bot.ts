/**
 * api/_nan-bot.ts - NAN BOT: sends the owner a Telegram message when something needs attention.
 *
 * Needs TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHAT_ID (the owner's chat or group). Without them every call here does nothing.
 * It never throws and never slows a payment: sending is fire-and-forget with a short timeout.
 * Messages never carry PINs, tokens, card numbers, full account numbers or full wallet addresses.
 *
 * Optional: NAN_BOT_BIG_USD (default 1000) and NAN_BOT_BIG_NGN (default 1500000) set what counts as a large money move;
 * NAN_BOT=off switches it off.
 */
import { getRedis } from './_redis.js'

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim()
const token = () => clean(process.env.TELEGRAM_BOT_TOKEN)
const chat = () => clean(process.env.TELEGRAM_CHAT_ID)
export const botConfigured = (): boolean => process.env.NAN_BOT !== 'off' && token().length > 0 && chat().length > 0

const num = (v: string | undefined, d: number) => { const n = Number(clean(v)); return Number.isFinite(n) && n > 0 ? n : d }
export const bigUsd = () => num(process.env.NAN_BOT_BIG_USD, 1000)
export const bigNgn = () => num(process.env.NAN_BOT_BIG_NGN, 1_500_000)

/** "ada@example.com" becomes "a***@example.com". */
export const maskEmail = (e: string): string => {
  const [u = '', d = ''] = String(e).split('@')
  return d ? `${u.slice(0, 1)}***@${d}` : '(no email)'
}
/** "0xAbC...1234" for a wallet address; anything else is cut short. */
export const shortAddr = (a: string): string => (/^0x[0-9a-fA-F]{40}$/.test(a) ? `${a.slice(0, 6)}...${a.slice(-4)}` : String(a).slice(0, 12))

const local = new Map<string, number>()
let sentThisHour: { at: number; n: number } = { at: 0, n: 0 }
const HOURLY_CAP = Math.max(20, Number(process.env.NAN_BOT_HOURLY_CAP) || 200)

/** True when this message may go out: the same key is sent once per `quietSeconds`, and at most HOURLY_CAP messages an hour leave this server. */
async function allowed(key: string, quietSeconds: number): Promise<boolean> {
  const now = Date.now()
  if (now - sentThisHour.at > 3_600_000) sentThisHour = { at: now, n: 0 }
  if (sentThisHour.n >= HOURLY_CAP) return false
  const kv = getRedis()
  if (kv) {
    try {
      const first = await kv.set(`nanbot:quiet:${key}`, '1', { nx: true, ex: quietSeconds })
      if (!first) return false
    } catch { /* storage trouble: fall back to this server's own memory */ }
  } else {
    const last = local.get(key) ?? 0
    if (now - last < quietSeconds * 1000) return false
    local.set(key, now)
    if (local.size > 500) { const k = local.keys().next().value; if (k !== undefined) local.delete(k) }
  }
  sentThisHour.n += 1
  return true
}

/** The last 50 alerts, kept so the owner can ask the bot for them (/errors, /money). Best effort: never blocks an alert. */
export interface LoggedAlert { at: number; title: string; lines: string[] }
async function recordAlert(title: string, lines: string[]): Promise<void> {
  const entry: LoggedAlert = { at: Date.now(), title, lines: lines.filter(Boolean).slice(0, 4) }
  // Kept in this server's memory too, so the bot still has something to show when storage is slow or missing.
  memLog.unshift(entry); memLog.length = Math.min(memLog.length, 50)
  const kv = getRedis(); if (!kv) return
  try {
    await kv.lpush('nanbot:log', JSON.stringify(entry))
    await kv.ltrim('nanbot:log', 0, 49)
  } catch { /* the alert already went out */ }
}
const memLog: LoggedAlert[] = []
export async function recentAlerts(limit = 10, match?: RegExp): Promise<LoggedAlert[]> {
  const kv = getRedis()
  let all: LoggedAlert[] = memLog
  if (kv) {
    try {
      const raw = await kv.lrange('nanbot:log', 0, 49) as unknown[]
      const stored = raw.map(r => (typeof r === 'string' ? JSON.parse(r) : r) as LoggedAlert).filter(a => a && typeof a.at === 'number')
      if (stored.length) all = stored
    } catch { all = memLog }
  }
  return all.filter(a => !match || match.test(a.title)).slice(0, limit)
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10)
const memSignups = new Map<string, number>()
/** Counts a signup for today and in total, so the owner can ask "how many today". */
async function countSignup(): Promise<void> {
  const day = dayKey(), kv = getRedis()
  memSignups.set(day, (memSignups.get(day) ?? 0) + 1); memSignups.set('total', (memSignups.get('total') ?? 0) + 1)
  if (!kv) return
  try { await kv.incr(`nanbot:signups:${day}`); await kv.expire(`nanbot:signups:${day}`, 60 * 60 * 24 * 60); await kv.incr('nanbot:signups:total') } catch { /* counting is a convenience */ }
}
/** Signups today, in the last 7 days and in total since NAN BOT was installed. */
export async function signupCounts(): Promise<{ today: number; week: number; total: number }> {
  const kv = getRedis()
  const days = Array.from({ length: 7 }, (_, i) => dayKey(new Date(Date.now() - i * 86_400_000)))
  const mem = { today: memSignups.get(days[0]) ?? 0, week: days.reduce((a, d) => a + (memSignups.get(d) ?? 0), 0), total: memSignups.get('total') ?? 0 }
  if (!kv) return mem
  try {
    const vals = await Promise.all([...days.map(d => kv.get<number>(`nanbot:signups:${d}`)), kv.get<number>('nanbot:signups:total')])
    const n = (v: unknown) => Number(v) || 0
    return { today: Math.max(mem.today, n(vals[0])), week: Math.max(mem.week, vals.slice(0, 7).reduce<number>((a, v) => a + n(v), 0)), total: Math.max(mem.total, n(vals[7])) }
  } catch { return mem }
}

/** Sends one plain-text message. Resolves false (never throws) when it is not configured, rate limited, or Telegram does not answer. */
export async function botSend(title: string, lines: string[], opts: { key?: string; quietSeconds?: number } = {}): Promise<boolean> {
  if (!botConfigured()) return false
  try {
    if (!(await allowed(opts.key ?? `${title}:${lines[0] ?? ''}`, opts.quietSeconds ?? 0))) return false
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5000)
    try {
      const r = await fetch(`https://api.telegram.org/bot${token()}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ chat_id: chat(), text: `NAN BOT | ${title}\n${lines.filter(Boolean).join('\n')}`.slice(0, 3500), disable_web_page_preview: true }),
      })
      if (r.ok) await recordAlert(title, lines)
      return r.ok
    } finally { clearTimeout(timer) }
  } catch { return false }
}

/** An answer to the owner's own message (no quiet period, no hourly cap: they asked). Never throws. */
export async function botReply(lines: string[]): Promise<boolean> {
  if (!botConfigured()) return false
  try {
    const r = await fetch(`https://api.telegram.org/bot${token()}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ chat_id: chat(), text: `NAN BOT\n${lines.join('\n')}`.slice(0, 3900), disable_web_page_preview: true }),
    })
    return r.ok
  } catch { return false }
}

// ── what NAN BOT reports ─────────────────────────────────────────────────────

export function alertSignup(method: string, email: string, wallet?: string): void {
  void countSignup()
  void botSend('New signup', [`Method: ${method}`, `Email: ${maskEmail(email)}`, wallet ? `Wallet: ${shortAddr(wallet)}` : ''], { key: `signup:${email}:${wallet ?? ''}`, quietSeconds: 60 })
}

/** A server error worth a look. The same problem is reported once every 10 minutes. */
export function alertError(where: string, code: string, detail = ''): void {
  void botSend('ALERT error', [`Where: ${where}`, `Code: ${code}`, detail ? `Detail: ${detail.replace(/\s+/g, ' ').slice(0, 200)}` : ''], { key: `err:${where}:${code}`, quietSeconds: 600 })
}

/** Every event and money move is reported as it happens, unless NAN_BOT_ACTIVITY=off. */
export const activityOn = (): boolean => botConfigured() && process.env.NAN_BOT_ACTIVITY !== 'off'
const money = (n: number, cur: string) => (cur === 'NGN' ? `NGN ${Math.round(n).toLocaleString('en')}` : cur === 'USD' || cur === 'USDC' || !cur ? `$${n.toLocaleString('en', { maximumFractionDigits: 2 })}` : `${cur} ${n.toLocaleString('en', { maximumFractionDigits: 2 })}`)

export interface MoveAmount { amount: number; unit: 'USD' | 'NGN' }
/** The amount a money-moving request asks for, from the fields Proxim's routes use. Null when none is named. */
export function moveAmount(body: unknown): MoveAmount | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const n = (v: unknown) => { const x = typeof v === 'string' ? Number(v) : v; return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0 }
  if (n(b.amountNgn)) return { amount: n(b.amountNgn), unit: 'NGN' }
  for (const k of ['amountUsdc', 'amountUsd', 'loadAmountUsd']) if (n(b[k])) return { amount: n(b[k]), unit: 'USD' }
  const cur = String(b.targetCurrency ?? b.currency ?? '').toUpperCase()
  for (const k of ['targetAmountMajor', 'amountMajor']) if (n(b[k])) return { amount: n(b[k]), unit: cur === 'NGN' ? 'NGN' : 'USD' }
  return null
}
export const isLargeMove = (m: MoveAmount | null): boolean => !!m && m.amount >= (m.unit === 'NGN' ? bigNgn() : bigUsd())

/** Raises the alarm when a money move is large. Reported once per request (key includes the amount and the account). */
export function alertLargeMove(what: string, body: unknown): void {
  const m = moveAmount(body)
  if (!m) return
  if (!isLargeMove(m)) {
    // A smaller move is still reported at once, as plain activity.
    if (activityOn()) {
      const who = (body as { userId?: unknown; fromUserId?: unknown }).userId ?? (body as { fromUserId?: unknown }).fromUserId
      void botSend('Money move', [`What: ${what}`, `Amount: ${m.unit === 'NGN' ? money(m.amount, 'NGN') : money(m.amount, 'USD')}`, who !== undefined ? `Account id: ${String(who).slice(0, 24)}` : ''], { key: `mv:${what}:${who}:${m.amount}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`, quietSeconds: 60 })
    }
    return
  }
  const uid = (body as { userId?: unknown; fromUserId?: unknown }).userId ?? (body as { fromUserId?: unknown }).fromUserId
  const amount = m.unit === 'NGN' ? `NGN ${Math.round(m.amount).toLocaleString('en')}` : `$${m.amount.toLocaleString('en', { maximumFractionDigits: 2 })}`
  void botSend('ALARM large money move', [`What: ${what}`, `Amount: ${amount}`, uid !== undefined ? `Account id: ${String(uid).slice(0, 24)}` : ''], { key: `big:${what}:${uid}:${m.amount}`, quietSeconds: 300 })
}

/**
 * Any other verified Proxim event (a deposit, a payout, a card, an account, a check) is reported the moment it arrives. Amounts, currency, rail, status and a short
 * account id only: never a name, PIN, token, card or account number. The same delivery is reported once, even when Proxim sends it again.
 */
export function alertActivity(event: string, d: Record<string, unknown>, deliveryId = ''): void {
  if (!activityOn() || event === 'developer.ping') return
  const text = (v: unknown, n = 40) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[^\w .:@/-]/g, '').slice(0, n) : '')
  const cur = text(d.currency, 6).toUpperCase()
  const amount = Number(d.amount ?? d.amountNgn ?? d.amountUsdc ?? d.amountUsd)
  const lines = [
    d.userId !== undefined ? `Account id: ${text(d.userId, 24)}` : '',
    Number.isFinite(amount) && amount > 0 ? `Amount: ${money(amount, cur || (d.amountNgn !== undefined ? 'NGN' : 'USD'))}` : '',
    text(d.rail) ? `Rail: ${text(d.rail)}` : '',
    text(d.status) ? `Status: ${text(d.status)}` : '',
    text(d.reference, 16) ? `Ref: ${text(d.reference, 16)}` : '',
  ]
  void botSend(`Activity ${event}`, lines, { key: `act:${deliveryId || `${event}:${text(d.reference ?? d.orderId ?? d.userId, 30)}:${Date.now()}`}`, quietSeconds: 3600 })
}

/** A verified Proxim webhook that the owner should hear about: a failure, a rejected check, or a large deposit. */
export function alertProximEvent(event: string, data: unknown, deliveryId = ''): void {
  const d = data && typeof data === 'object' ? data as Record<string, unknown> : {}
  const uid = d.userId !== undefined ? `Account id: ${String(d.userId).slice(0, 24)}` : ''
  if (/\.(failed|rejected|declined)$/.test(event)) {
    void botSend('ALERT payment partner event', [`Event: ${event}`, uid, typeof d.reason === 'string' ? `Reason: ${d.reason.slice(0, 160)}` : ''], { key: `evt:${event}:${String(d.reference ?? d.orderId ?? d.userId ?? '')}`, quietSeconds: 600 })
    return
  }
  if (/^rfi\.(created|expired)$/.test(event)) {
    void botSend(`ALERT compliance request ${event.slice(4)}`, [uid, typeof d.description === 'string' ? `Asked: ${d.description.slice(0, 160)}` : '', typeof d.dueAt === 'string' ? `Due: ${d.dueAt.slice(0, 10)}` : ''], { key: `rfi:${event}:${String(d.rfiId ?? d.userId ?? '')}`.slice(0, 120) })
    return
  }
  if (event === 'deposit.completed') {
    const m = moveAmount({ [String(d.currency ?? '').toUpperCase() === 'NGN' ? 'amountNgn' : 'amountUsd']: d.amount })
    if (isLargeMove(m) && m) void botSend('ALARM large deposit', [`Amount: ${m.unit === 'NGN' ? `NGN ${Math.round(m.amount).toLocaleString('en')}` : `$${m.amount.toLocaleString('en')}`}`, uid], { key: `bigdep:${String(d.reference ?? d.userId)}:${m.amount}`, quietSeconds: 300 })
    if (isLargeMove(m) && m) return
  }
  alertActivity(event, d, deliveryId)
}
