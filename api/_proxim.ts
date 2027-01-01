/**
 * api/_proxim.ts - server-side client for the Proxim Developer API (https://proximfi.xyz/developer).
 * The key comes from PROXIM_API_KEY and never reaches the browser.
 *
 * Docs: https://proximfi.xyz/llms.txt (checked 22 Dec 2026 against full.md, wallets.md, naira.md, global.md, webhooks.md and /api/v1/docs)
 *   - base URL  https://proximfi.xyz/api/v1  (same paths for prx_test_ sandbox and prx_live_ keys)
 *   - auth      Authorization: Bearer <key>
 *   - money-moving POSTs need a unique Idempotency-Key (^[A-Za-z0-9._:-]{8,128}$)
 *   - errors    { success:false, code, error } with 401 / 403 / 429 (+ Retry-After); 422 may add `validations[]` naming the missing fields;
 *               202 + code `bridge_settling` means funds are still converting (retry shortly); 409 identity_already_exists may add canLinkWithOtp
 *   - webhooks  X-Proxim-Signature = hex HMAC-SHA256(rawBody, key = sha256hex(apiKey.trim())); ids come in X-Proxim-Delivery
 *   - customer wallets (userId < 0) are spent server-to-server without a customer PIN; the developer's own account ("me") always needs its PIN
 */
import crypto from 'crypto'
import { alertError, alertLargeMove } from './_nan-bot.js'

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim()

export const PROXIM_BASE_URL = () => clean(process.env.PROXIM_BASE_URL) || 'https://proximfi.xyz/api/v1'
export const proximKey = () => clean(process.env.PROXIM_API_KEY)
export const proximConfigured = () => proximKey().length > 0
export const proximEnvironment = (): 'test' | 'live' | 'none' => {
  const k = proximKey()
  return k.startsWith('prx_live_') ? 'live' : k.startsWith('prx_test_') ? 'test' : 'none'
}

/** POST paths (relative to the base URL) that move money and so must carry an Idempotency-Key. */
const MONEY_MOVING: RegExp[] = [
  /^\/transfers$/,
  /^\/offramp\/bank-transfer$/,
  /^\/global\/payouts$/,
  /^\/global\/cards\/issue$/,
  /^\/global\/cards\/[^/]+\/topup$/,
  /^\/global\/cards\/[^/]+\/unload$/,
  /^\/wallets\/[^/]+\/convert$/,
  /^\/onramp\/bank-transfer$/,
  /^\/savings\/(deposit|withdraw)$/,
  /^\/capital\/orders$/,
  /^\/capital\/orders\/[^/]+\/(confirm|withdraw)$/,
  /^\/payment-links$/,
  /^\/bridge\/transfer$/,
  /^\/checkout\/sessions$/,
  /^\/invoices$/,
  /^\/naira\/virtual-account$/,
  /^\/naira\/virtual-account\/withdraw$/,
  /^\/payouts\/naira$/,
  /^\/global\/accounts$/,
]
export const isMoneyMoving = (method: string, path: string) =>
  method.toUpperCase() === 'POST' && MONEY_MOVING.some(re => re.test(path.split('?')[0]))

/** The API-key features NAN needs, as Proxim's own `GET /features` names them. A key with `all` has every one of them. */
export const REQUIRED_PROXIM_FEATURES = ['wallets', 'transfers', 'onramp', 'offramp', 'global_payouts', 'virtual_cards', 'bridge', 'crypto_deposits'] as const
/** The features Proxim's `/auth/me` lists for the key, under whichever name it uses (`scopes` or `features`, at the top or under `key`), or null when it lists none. */
export function keyFeatures(me: unknown): string[] | null {
  const o = (me && typeof me === 'object' ? me : {}) as Record<string, unknown>
  const k = (o.key && typeof o.key === 'object' ? o.key : {}) as Record<string, unknown>
  const list = [o.scopes, o.features, k.scopes, k.features].find(Array.isArray) as unknown[] | undefined
  return list ? list.map(x => (typeof x === 'string' ? x : x && typeof x === 'object' ? String((x as { id?: unknown }).id ?? '') : '')).filter(Boolean) : null
}
/** The needed features the key lacks: [] when it has them all (or `all`), null when Proxim did not say which it has. */
export function missingFeatures(me: unknown): string[] | null {
  const have = keyFeatures(me)
  if (!have) return null
  return have.includes('all') ? [] : REQUIRED_PROXIM_FEATURES.filter(f => !have.includes(f))
}
/**
 * Why Proxim may be refusing a call that every customer would get refused alike (a 403 on a list that names no one): a feature the key lacks, or a developer
 * account that is not at the `global` tier. Read from `/auth/me`. For the server log only; the person sees a plain "not available right now".
 */
export function whyForbidden(me: unknown): string {
  const lacking = missingFeatures(me) ?? []
  const c = me && typeof me === 'object' ? (me as { compliance?: { tier?: unknown; globalEnabled?: unknown } }).compliance : undefined
  const parts: string[] = []
  if (lacking.length) parts.push(`the key lacks: ${lacking.join(', ')}`)
  if (c && (c.tier !== 'global' || c.globalEnabled !== true)) parts.push(`the developer account is at tier "${typeof c.tier === 'string' ? c.tier : 'unknown'}" (global needs Business KYB)`)
  return parts.length ? parts.join('; ') : 'the key has every feature and the global tier, so check the key\'s IP allowlist and expiry'
}
export const IDEMPOTENCY_RE = /^[A-Za-z0-9._:-]{8,128}$/
export const newIdempotencyKey = () => `idem_${crypto.randomUUID()}`

/** A normalised Proxim failure. `status` is what Proxim answered (0 = network / timeout). */
export class ProximError extends Error {
  status: number
  code: string
  retryAfterSeconds?: number
  /** Names of the fields Proxim says are missing or wrong (a 422 `validations[]`), for example `person.id_expiry_date`. */
  fields?: string[]
  /** A 409 `identity_already_exists` may say the person can prove ownership with an email code instead (`canLinkWithOtp`). */
  canLinkWithOtp?: boolean
  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message)
    this.name = 'ProximError'
    this.status = status
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export interface ProximOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Caller-supplied key so a retry of the same operation replays instead of paying twice. Generated when omitted. */
  idempotencyKey?: string
  timeoutMs?: number
  /** Internal: how many times this call was already tried again after a busy partner. */
  busyRetries?: number
  /** Internal: how many times this call waited for the same request still running at Proxim (409 `idempotency_in_progress`). */
  inFlightRetries?: number
}

/** Opening a bank account can answer 503 while the partner bank is busy. Proxim rolls a failed account back, so trying again (with a fresh key) is safe. */
const OPEN_ACCOUNT_RETRIES = 2
/** Proxim's code on a 503 when a partner rail is down: asking again straight away cannot help, so it is never retried here. The caller shows it and waits for `Retry-After`. */
export const PARTNER_RAIL_DOWN = 'partner_rail_temporarily_unavailable'
/** The longest this server waits inside one request before retrying a busy partner. A longer `Retry-After` is handed to the person instead of holding the request open. */
const MAX_INLINE_RETRY_WAIT_MS = 8000
/** The same Idempotency-Key sent twice at once: Proxim answers 409 `idempotency_in_progress` while the first is still running. Waiting and asking again returns that first result. */
const IN_FLIGHT_RETRIES = 3
const inFlightWaitMs = () => { const n = Number(process.env.PROXIM_INFLIGHT_RETRY_MS); return Number.isFinite(n) && n >= 0 ? n : 1500 }
const busyWaitMs = () => { const n = Number(process.env.PROXIM_BUSY_RETRY_MS); return Number.isFinite(n) && n >= 0 ? n : 1500 }

export interface ProximResponse<T = unknown> {
  status: number
  data: T
  /** Raw bytes for non-JSON answers such as a PNG receipt. */
  binary?: { contentType: string; body: Buffer }
  replayed: boolean
  rateLimit: { limit?: number; remaining?: number; reset?: number }
}

const num = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined)

/** Turns a 401 / 403 / 429 / other failure into a ProximError using the JSON `code` and `error` fields. */
function toError(status: number, body: unknown, retryAfter: number | undefined): ProximError {
  const b = (body && typeof body === 'object' ? body : {}) as { code?: unknown; error?: unknown; message?: unknown }
  const upstreamCode = typeof b.code === 'string' && b.code ? b.code : ''
  const baseMsg = typeof b.error === 'string' && b.error ? b.error : typeof b.message === 'string' ? b.message : ''
  // A rejected request body names the bad fields in `details` / `issues` / `errors`: keep them so the screen can say which one.
  const extra = (body && typeof body === 'object' ? (body as Record<string, unknown>) : {})
  const fieldInfo = extra.details ?? extra.issues ?? extra.errors ?? extra.fields
  let hint = ''
  if (fieldInfo && status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 429) {
    try { hint = (typeof fieldInfo === 'string' ? fieldInfo : JSON.stringify(fieldInfo)).slice(0, 240) } catch { /* ignore */ }
  }
  // A 422 lists what is missing in `validations[]` (strings, or objects naming the field): keep the field names so the screen can show them.
  const fields = fieldNames(extra.validations)
  // Some 422s only name the field inside the message (for example "person.id_expiry_date is required"): read it from there too.
  if (!fields.length && status === 422) for (const m of `${baseMsg}`.matchAll(/\b(?:person|business|company|entity|idDocument)\.[A-Za-z_]+/g)) if (!fields.includes(m[0])) fields.push(m[0])
  if (fields.length && !hint) hint = fields.join(', ')
  const upstreamMsg = baseMsg && hint ? `${baseMsg} (${hint})` : baseMsg
  const withExtras = (err: ProximError) => { if (fields.length) err.fields = fields; if (extra.canLinkWithOtp === true) err.canLinkWithOtp = true; return err }
  if (status === 401) {
    return new ProximError(401, upstreamCode || 'invalid_api_key', upstreamMsg || 'The payment service rejected the request, or the PIN was missing or wrong.')
  }
  if (status === 403) {
    return new ProximError(403, upstreamCode || 'forbidden', upstreamMsg || 'The payment service refused this request: the account may be frozen, or verification is still required.')
  }
  if (status === 429) {
    const wait = retryAfter ?? 1
    return new ProximError(429, upstreamCode || 'rate_limited', upstreamMsg || `Too many requests. Try again in ${wait}s.`, wait)
  }
  return withExtras(new ProximError(status, upstreamCode || `http_${status}`, upstreamMsg || `The payment service answered with an error (${status}).`, retryAfter))
}

/** The field names inside a `validations` list: plain strings, or objects with a field / path / name (plus an optional message). */
export function fieldNames(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  for (const e of v.slice(0, 12)) {
    if (typeof e === 'string' && e.trim()) out.push(e.trim().slice(0, 80))
    else if (e && typeof e === 'object') {
      const o = e as Record<string, unknown>
      const name = [o.field, o.path, o.name, o.key, o.param].find((x): x is string => typeof x === 'string' && x.trim().length > 0)
      if (name) out.push(name.trim().slice(0, 80))
    }
  }
  return out
}

/** A path with its ids and query removed, so one problem is one alert ("/wallets/:id/convert"). */
const watchPath = (p: string) => p.split('?')[0].replace(/\/-?\d+(?=\/|$)/g, '/:id')

export async function proximRequest<T = unknown>(path: string, opts: ProximOptions = {}): Promise<ProximResponse<T>> {
  const key = proximKey()
  if (!key) {
    throw new ProximError(503, 'proxim_not_configured', 'PROXIM_API_KEY is not set. Create a prx_test_ sandbox key at https://proximfi.xyz/developer#keys and add it to the server environment.')
  }
  const method = opts.method ?? 'GET'
  if (!path.startsWith('/')) path = `/${path}`
  // Statements exist only for bank-account currencies. USC (the on-chain dollar coin) is never asked for: Proxim has no statement for it.
  if (/\/statements(\?|$)/.test(path) && /[?&]currency=usc\b/i.test(path)) {
    throw new ProximError(400, 'invalid_currency', 'Statements are only available for bank-account currencies.')
  }
  // /offramp/bank-transfer is always spent from the account named by `userId`: Proxim rejects a `customerId` there, so it is never sent.
  let body = opts.body
  if (method === 'POST' && /^\/offramp\/bank-transfer(\?|$)/.test(path) && body && typeof body === 'object' && !Array.isArray(body) && 'customerId' in body) {
    const { customerId: _dropped, ...rest } = body as Record<string, unknown>
    body = rest
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (isMoneyMoving(method, path)) {
    const idem = opts.idempotencyKey ?? newIdempotencyKey()
    if (!IDEMPOTENCY_RE.test(idem)) {
      throw new ProximError(400, 'invalid_idempotency_key', 'Idempotency-Key must be 8-128 characters of letters, digits, ".", "_", ":" or "-".')
    }
    headers['Idempotency-Key'] = idem
  }

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000)
  let r: Response
  try {
    r = await fetch(`${PROXIM_BASE_URL()}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
  } catch (e) {
    const timedOut = e instanceof Error && e.name === 'AbortError'
    alertError(`proxim ${method} ${watchPath(path)}`, timedOut ? 'proxim_timeout' : 'proxim_unreachable')
    throw new ProximError(0, timedOut ? 'proxim_timeout' : 'proxim_unreachable', timedOut ? 'The payment service took too long to answer.' : 'Could not reach the payment service.')
  } finally {
    clearTimeout(timer)
  }

  const rateLimit = { limit: num(r.headers.get('x-ratelimit-limit')), remaining: num(r.headers.get('x-ratelimit-remaining')), reset: num(r.headers.get('x-ratelimit-reset')) }
  const contentType = r.headers.get('content-type') ?? ''
  const replayed = r.headers.get('idempotency-replayed') === 'true'

  if (r.ok && !contentType.includes('json')) {
    return { status: r.status, data: undefined as T, binary: { contentType: contentType || 'application/octet-stream', body: Buffer.from(await r.arrayBuffer()) }, replayed, rateLimit }
  }
  const text = await r.text().catch(() => '')
  let parsed: unknown = {}
  try { parsed = text ? JSON.parse(text) : {} } catch { /* non-JSON body */ }

  if (!r.ok) {
    // A busy partner bank (503) on opening an account usually clears within seconds: try again quietly, and only tell the owner if it stays down.
    const tried = opts.busyRetries ?? 0
    // It waits at least as long as Proxim's Retry-After, with a growing pause between tries, and never retries a rail that says it is down (no tight loop).
    if (r.status === 503 && method === 'POST' && /^\/global\/accounts(\?|$)/.test(path) && tried < OPEN_ACCOUNT_RETRIES) {
      const railDown = (parsed as { code?: unknown })?.code === PARTNER_RAIL_DOWN
      const waitMs = Math.max(busyWaitMs() * (tried + 1), (num(r.headers.get('retry-after')) ?? 0) * 1000)
      if (!railDown && waitMs <= MAX_INLINE_RETRY_WAIT_MS) {
        await new Promise(res => setTimeout(res, waitMs))
        return proximRequest<T>(path, { ...opts, idempotencyKey: undefined, busyRetries: tried + 1 })
      }
    }
    // A duplicate of a request that is still running is never a second payment: wait and ask again with the SAME key, which returns the first request's answer.
    const waited = opts.inFlightRetries ?? 0
    if (r.status === 409 && method === 'POST' && (parsed as { code?: unknown })?.code === 'idempotency_in_progress' && waited < IN_FLIGHT_RETRIES) {
      await new Promise(res => setTimeout(res, inFlightWaitMs() * (waited + 1)))
      return proximRequest<T>(path, { ...opts, idempotencyKey: headers['Idempotency-Key'] ?? opts.idempotencyKey, inFlightRetries: waited + 1 })
    }
    const err = toError(r.status, parsed, num(r.headers.get('retry-after')))
    // Tell the owner about faults that are ours or the partner's (a server error, our key refused, our account not approved), never about a person's wrong PIN or input.
    if (r.status >= 500 || (r.status === 401 && /api_key|unauthor/i.test(err.code)) || (r.status === 403 && /^developer_/i.test(err.code))) alertError(`proxim ${method} ${watchPath(path)}`, `${r.status} ${err.code}`, err.message)
    throw err
  }
  // With autoConvert, held fiat is still converting to USDC: Proxim answers 202 `bridge_settling`. Nothing was sent yet, so it is a "try again shortly", not a failure.
  if (r.status === 202 && parsed && typeof parsed === 'object' && (parsed as { code?: unknown }).code === 'bridge_settling') {
    const p = parsed as { error?: unknown; retryAfterSeconds?: unknown }
    throw new ProximError(202, 'bridge_settling', typeof p.error === 'string' && p.error ? p.error : 'Your funds are still being converted.', num(r.headers.get('retry-after')) ?? (Number(p.retryAfterSeconds) > 0 ? Number(p.retryAfterSeconds) : 20))
  }
  // A large money move raises the alarm once it has gone through (reads and small moves stay quiet).
  if (isMoneyMoving(method, path) && r.status < 300) alertLargeMove(`${method} ${watchPath(path)}`, body)
  // Every Proxim answer carries `success`. On a money-moving POST, a 2xx that says `success: false` did not do what was asked: it is a failure, never shown as done. (Reads keep their own handling.)
  if (isMoneyMoving(method, path) && parsed && typeof parsed === 'object' && (parsed as { success?: unknown }).success === false) {
    const settling = (parsed as { code?: unknown }).code === 'bridge_settling'
    throw toError(r.status >= 400 ? r.status : settling ? 202 : 502, parsed, settling ? 20 : undefined)
  }
  return { status: r.status, data: parsed as T, replayed, rateLimit }
}

/**
 * A 422 that names missing identity fields is fixed with a PATCH of just those fields, never by posting the whole check again:
 * `person.*` fields go to PATCH /global/kyc, `business.*`, `company.*` and `entity.*` fields to PATCH /global/kyb. Returns null when no PATCH applies.
 */
export function patchTargetFor(fields: string[] | undefined): 'kyc' | 'kyb' | null {
  if (!fields?.length) return null
  if (fields.some(f => /^(business|company|entity|director|owner)[._]/i.test(f))) return 'kyb'
  if (fields.some(f => /^(person|idDocument|id_|address|bvn|nin|dob|date_of_birth)/i.test(f))) return 'kyc'
  return null
}

// ── webhooks ─────────────────────────────────────────────────────────────────

/** The key a webhook is signed with: a rotated `whsec_...` secret as it is, otherwise SHA-256(API key.trim()) as hex (Proxim's default). */
function signingSecretOf(secretOrApiKey: string): string {
  const t = secretOrApiKey.trim()
  return t.startsWith('whsec_') ? t : crypto.createHash('sha256').update(t).digest('hex')
}

/**
 * True only when `signatureHeader` is the HMAC-SHA256 of the exact raw body, compared in constant time. The signing key is the
 * `whsec_...` secret from `PROXIM_WEBHOOK_SECRET` when one is set, and always also the default SHA-256(apiKey.trim()), so a rotation never
 * drops deliveries signed with the old key. `apiKey` may itself be a `whsec_...` secret.
 */
export function verifyProximWebhook(rawBody: Buffer | string, signatureHeader: string | undefined, apiKey: string = proximKey()): boolean {
  if (!signatureHeader) return false
  const keys = [process.env.PROXIM_WEBHOOK_SECRET ?? '', apiKey].filter(k => k.trim())
  if (!keys.length) return false
  const actual = String(signatureHeader).replace(/^sha256=/i, '').trim().toLowerCase()
  if (!/^[0-9a-f]+$/.test(actual)) return false
  return keys.some(k => {
    const expected = crypto.createHmac('sha256', signingSecretOf(k)).update(rawBody).digest('hex')
    return actual.length === expected.length && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'))
  })
}

/** Proxim rejects a V2 timestamp more than 5 minutes from our clock (their webhook docs). */
export const WEBHOOK_TOLERANCE_SECONDS = 300

/**
 * Checks `X-Proxim-Signature-V2: t=<unix_seconds>,v1=<hex>`, where v1 is HMAC-SHA256 of `<t>.<exact raw body>`. Same keys as the legacy check
 * (the `whsec_...` secret from `PROXIM_WEBHOOK_SECRET`, and always SHA-256(apiKey.trim())). Retries and manual replays are re-signed with a fresh
 * `t`, so the freshness rule applies to every attempt.
 * Answers 'ok', 'stale' (valid signature, timestamp too old or too far ahead) or 'bad' (missing, malformed or wrong signature).
 */
export function verifyProximWebhookV2(rawBody: Buffer | string, v2Header: string | undefined, apiKey: string = proximKey(), nowMs: number = Date.now()): 'ok' | 'stale' | 'bad' {
  if (!v2Header) return 'bad'
  const parts = new Map<string, string>()
  for (const piece of String(v2Header).split(',')) {
    const i = piece.indexOf('=')
    if (i > 0) parts.set(piece.slice(0, i).trim().toLowerCase(), piece.slice(i + 1).trim())
  }
  const t = parts.get('t') ?? '', v1 = (parts.get('v1') ?? '').toLowerCase()
  if (!/^\d{9,12}$/.test(t) || !/^[0-9a-f]{64}$/.test(v1)) return 'bad'
  const keys = [process.env.PROXIM_WEBHOOK_SECRET ?? '', apiKey].filter(k => k.trim())
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody)
  const signed = Buffer.concat([Buffer.from(`${t}.`), body])
  const match = keys.some(k => {
    const expected = crypto.createHmac('sha256', signingSecretOf(k)).update(signed).digest()
    return crypto.timingSafeEqual(expected, Buffer.from(v1, 'hex'))
  })
  if (!match) return 'bad'
  return Math.abs(nowMs / 1000 - Number(t)) > WEBHOOK_TOLERANCE_SECONDS ? 'stale' : 'ok'
}

/** What a Dedicated Naira account conversion answers while it settles: money leaves the naira account at once, the USDC lands in about a minute. */
export interface ConvertReply {
  /** True while the conversion is still settling (about 30 to 60 seconds). The USDC is NOT available yet, so nothing may be sent on from it. */
  converting: boolean
  /** Proxim is checking this conversion before it settles (a bank review). It finishes by itself unless `actionNeeded` is also true. */
  inReview?: boolean
  /** The person must answer a compliance request (RFI) before the conversion can finish. */
  actionNeeded?: boolean
  settlementRoute?: string
  fundingRail?: string
  convertedNgn?: number
  feeNgn?: number
  totalUsd?: number
  orderId?: string
  withdrawalId?: string
}
export function readConvertReply(data: unknown): ConvertReply {
  const d = data && typeof data === 'object' ? data as Record<string, unknown> : {}
  const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : undefined }
  const t = (v: unknown) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).slice(0, 80) : undefined
  const fundingRail = typeof d.fundingRail === 'string' ? d.fundingRail : undefined
  const converting = /^converting$/i.test(String(d.status ?? '')) || (fundingRail === 'naira_va' && !/^(completed|settled|done)$/i.test(String(d.status ?? '')))
  const inReview = d.inReview === true, actionNeeded = d.actionNeeded === true
  return { converting: converting || inReview || actionNeeded, ...(inReview ? { inReview } : {}), ...(actionNeeded ? { actionNeeded } : {}), ...(t(d.settlementRoute) ? { settlementRoute: t(d.settlementRoute) } : {}), fundingRail, convertedNgn: n(d.convertedNgn), feeNgn: n(d.feeNgn), totalUsd: n(d.totalUsd), orderId: t(d.orderId), withdrawalId: t(d.withdrawalId) }
}
