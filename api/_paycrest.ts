/**
 * api/_paycrest.ts - small server-side client for the Paycrest Sender API (USDC -> Nigerian bank payout).
 * Keys come from PAYCREST_API_KEY / PAYCREST_API_SECRET and never reach the browser.
 *
 * Paycrest does not list Arc, so NAN bridges USDC from Arc to Base and pays that into the order's
 * deposit address. Everything here is the Paycrest side of that flow.
 */
import crypto from 'crypto'

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim()

const BASE_URL = () => clean(process.env.PAYCREST_BASE_URL) || 'https://api.paycrest.io'
export const RAMP_NETWORK = 'base'
export const RAMP_TOKEN = 'USDC'
export const RAMP_FIAT = 'NGN'

export const paycrestKey = () => clean(process.env.PAYCREST_API_KEY)
export const paycrestSecret = () => clean(process.env.PAYCREST_API_SECRET)
export const paycrestConfigured = () => paycrestKey().length > 0

export interface PcResult<T> { ok: boolean; status: number; data?: T; message?: string }

async function pc<T>(path: string, opts: { method?: 'GET' | 'POST'; body?: unknown; withKey?: boolean } = {}): Promise<PcResult<T>> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15_000)
  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    if (opts.withKey !== false && paycrestKey()) headers['API-Key'] = paycrestKey()
    const r = await fetch(`${BASE_URL()}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    })
    const j = await r.json().catch(() => ({})) as { status?: string; message?: string; data?: T }
    const ok = r.ok && j.status !== 'error'
    return { ok, status: r.status, data: j.data, message: j.message }
  } catch (e) {
    return { ok: false, status: 0, message: e instanceof Error && e.name === 'AbortError' ? 'The payment partner took too long to answer.' : 'Could not reach the payment partner.' }
  } finally {
    clearTimeout(timer)
  }
}

// ── banks ────────────────────────────────────────────────────────────────────
export interface Institution { name: string; code: string; type?: string }

export async function listBanks(): Promise<Institution[]> {
  const r = await pc<Institution[]>(`/v2/institutions/${RAMP_FIAT}`)
  return r.ok && Array.isArray(r.data) ? r.data.filter(i => i.code && i.name) : []
}

/** Returns the account holder's name, or null when the corridor cannot look names up. Throws on a bad account. */
export async function resolveAccountName(institution: string, accountIdentifier: string): Promise<string | null> {
  const r = await pc<string>('/v2/verify-account', { method: 'POST', body: { institution, accountIdentifier } })
  if (!r.ok) throw new Error(r.message || 'We could not verify that account. Check the bank and account number.')
  const name = typeof r.data === 'string' ? r.data.trim() : ''
  return name && name.toUpperCase() !== 'OK' ? name : null
}

// ── rate ─────────────────────────────────────────────────────────────────────
/** Naira per 1 USDC for a payout of about `amountUsdc`. Null when no rate is available. */
export async function payoutRate(amountUsdc: number): Promise<number | null> {
  const r = await pc<{ sell?: { rate?: string | number } }>(`/v2/rates/${RAMP_NETWORK}/${RAMP_TOKEN}/${Math.max(1, Math.round(amountUsdc))}/${RAMP_FIAT}`, { withKey: false })
  const n = Number(r.data?.sell?.rate)
  return r.ok && Number.isFinite(n) && n > 0 ? n : null
}

// ── orders ───────────────────────────────────────────────────────────────────
export interface PcOrder {
  id: string
  status: string
  amount?: string
  txHash?: string
  paymentReference?: string | null
  providerAccount?: { network?: string; receiveAddress?: string; validUntil?: string; amountToTransfer?: string; currency?: string; memo?: string }
  senderFee?: string
  transactionFee?: string
  rate?: string
}

export interface NewOrder {
  amountUsdc?: string
  amountNgn?: string
  institution: string
  accountIdentifier: string
  accountName: string
  memo?: string
  refundAddress: string
  reference: string
  feePercent?: number
  feeAddress?: string
}

export async function createOrder(o: NewOrder): Promise<PcResult<PcOrder>> {
  const fiatInput = !!o.amountNgn
  const body: Record<string, unknown> = {
    amount: fiatInput ? o.amountNgn : o.amountUsdc,
    ...(fiatInput ? { amountIn: 'fiat' } : {}),
    source: { type: 'crypto', currency: RAMP_TOKEN, network: RAMP_NETWORK, refundAddress: o.refundAddress },
    destination: {
      type: 'fiat',
      currency: RAMP_FIAT,
      recipient: { institution: o.institution, accountIdentifier: o.accountIdentifier, accountName: o.accountName, ...(o.memo ? { memo: o.memo } : {}) },
    },
    reference: o.reference,
  }
  if (o.feePercent && o.feePercent > 0 && o.feeAddress) {
    body.senderFeePercent = String(o.feePercent)
    body.senderFeeAddress = o.feeAddress
  }
  return pc<PcOrder>('/v2/sender/orders', { method: 'POST', body })
}

export async function fetchOrder(id: string): Promise<PcResult<PcOrder>> {
  return pc<PcOrder>(`/v2/sender/orders/${encodeURIComponent(id)}`)
}

// ── status wording ───────────────────────────────────────────────────────────
export type RampPhase = 'awaiting_deposit' | 'processing' | 'paid' | 'refunding' | 'refunded' | 'expired'

/** Paycrest statuses mapped to the few states the app shows. */
export function phaseOf(status: string): RampPhase {
  switch (status) {
    case 'validated': case 'settling': case 'settled': return 'paid'
    case 'deposited': case 'pending': return 'processing'
    case 'refunding': return 'refunding'
    case 'refunded': return 'refunded'
    case 'expired': case 'cancelled': return 'expired'
    default: return 'awaiting_deposit'
  }
}

/** Paycrest signs webhooks with HMAC-SHA256 of the body, hex encoded, in X-Paycrest-Signature. */
export function signatureMatches(body: string, signature: string | undefined): boolean {
  const secret = paycrestSecret()
  const sig = (signature ?? '').trim().toLowerCase()
  if (!secret || !sig) return false
  const computed = crypto.createHmac('sha256', secret).update(body).digest('hex').toLowerCase()
  if (computed.length !== sig.length) return false
  try { return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(sig)) } catch { return false }
}
