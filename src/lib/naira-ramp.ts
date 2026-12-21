/**
 * Naira on/off-ramp switch.
 * The screens are visible to everyone. Until a payout partner is connected on the server they show a
 * preview and cannot move money; they start working on their own once PROXIM_API_KEY is set.
 * To hide them again, set the Vercel env var VITE_NAIRA_RAMP=off (or open the app with ?naira=0 on one device).
 */
export function nairaRampVisible(): boolean {
  try {
    if (import.meta.env.VITE_NAIRA_RAMP === 'off') return false
    const q = new URLSearchParams(window.location.search).get('naira')
    if (q === '0') localStorage.setItem('nan_flag_naira', '0')
    if (q === '1') localStorage.removeItem('nan_flag_naira')
    return localStorage.getItem('nan_flag_naira') !== '0'
  } catch { return true }
}

export interface RampStatus { configured: boolean; minNgn: number; maxUsdc: number; kycFreeUsdc: number }

/** Asks the server whether a ramp partner is connected. Failure means "not connected". */
export async function fetchRampStatus(): Promise<RampStatus> {
  try {
    const r = await fetch('/api/naira-ramp?action=status')
    const j = await r.json() as { configured?: boolean; minNgn?: number; maxUsdc?: number; kycFreeUsdc?: number }
    return { configured: j.configured === true, minNgn: j.minNgn ?? 500, maxUsdc: j.maxUsdc ?? 50_000, kycFreeUsdc: j.kycFreeUsdc ?? 0 }
  } catch { return { configured: false, minNgn: 500, maxUsdc: 50_000, kycFreeUsdc: 0 } }
}

// ── "Send to bank": USDC in, naira in any Nigerian bank account out ───────────

export type RampPhase = 'awaiting_deposit' | 'processing' | 'paid' | 'refunding' | 'refunded' | 'expired' | 'failed'

export interface RampOrder {
  id: string
  address: string
  status: string
  phase: RampPhase
  network: string
  receiveAddress: string
  validUntil: string
  amountToTransfer: string
  amountUsdc: string
  naira: string
  rate: string
  institution: string
  bankName: string
  accountLast4: string
  accountName: string
  paymentReference: string | null
  /** True for a test order: the screen must not send any real USDC for it. */
  sandbox?: boolean
  createdAt: number
  updatedAt: number
}

export interface Bank { name: string; code: string }
export interface RampQuote { rate: number; source?: 'partner' | 'market'; at?: number; amountUsdc: number; amountNgn: number; minNgn: number; maxUsdc: number }

/** An error from the server. `code` is set for cases the screen reacts to, such as "kyc_required". */
export class RampError extends Error {
  code?: string
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})) as T & { success?: boolean; error?: string; code?: string }
  if (!r.ok || j.success === false) {
    const e = new RampError(j.error ?? `Request failed (${r.status})`)
    e.code = j.code
    throw e
  }
  return j
}

export const fetchBanks = async (): Promise<Bank[]> => (await call<{ banks: Bank[] }>('/api/naira-ramp?action=banks')).banks

/** The holder's name, or null when this bank cannot be looked up. Throws when the account is wrong. */
export const verifyAccount = async (institution: string, accountIdentifier: string): Promise<string | null> =>
  (await call<{ accountName: string | null }>('/api/naira-ramp?action=verify', { institution, accountIdentifier })).accountName

export const fetchQuote = (input: { amountUsdc?: number; amountNgn?: number }): Promise<RampQuote> =>
  call<RampQuote>('/api/naira-ramp?action=quote', input)

export interface CreateRampInput {
  address: string
  institution: string
  bankName: string
  accountIdentifier: string
  accountName?: string
  memo?: string
  amountUsdc?: number
  amountNgn?: number
}
export const createRampOrder = async (input: CreateRampInput): Promise<RampOrder> =>
  (await call<{ order: RampOrder }>('/api/naira-ramp?action=create', input)).order

export const fetchRampOrder = async (id: string, address: string): Promise<RampOrder> =>
  (await call<{ order: RampOrder }>(`/api/naira-ramp?action=order&id=${encodeURIComponent(id)}&address=${encodeURIComponent(address)}`)).order

export const fetchRampOrders = async (address: string): Promise<RampOrder[]> =>
  (await call<{ orders: RampOrder[] }>(`/api/naira-ramp?action=orders&address=${encodeURIComponent(address)}`)).orders

/** Plain-words status for the receipt and the progress screen. */
export function phaseLabel(p: RampPhase): string {
  switch (p) {
    case 'awaiting_deposit': return 'Waiting for your USDC to arrive'
    case 'processing': return 'USDC received. Paying the bank'
    case 'paid': return 'Paid. The money is in the bank account'
    case 'refunding': return 'Refund in progress'
    case 'refunded': return 'Refunded to your wallet'
    case 'expired': return 'Expired. Nothing was sent'
    case 'failed': return 'The payout failed. If USDC left your wallet, contact support'
  }
}

export const isFinalPhase = (p: RampPhase): boolean => p === 'paid' || p === 'refunded' || p === 'expired' || p === 'failed'

// ── Identity check for bigger payouts ─────────────────────────────────────────

export type KycStatus = 'none' | 'pending' | 'verified' | 'rejected'
export interface PublicKyc { status: KycStatus; note?: string; submittedAt?: number }

export const fetchKyc = async (address: string): Promise<PublicKyc> =>
  (await call<{ kyc: PublicKyc }>(`/api/naira-ramp?action=kyc&address=${encodeURIComponent(address)}`)).kyc

export const submitKyc = async (input: { address: string; fullName: string; phone: string; dateOfBirth: string }): Promise<PublicKyc> =>
  (await call<{ kyc: PublicKyc }>('/api/naira-ramp?action=kyc-submit', input)).kyc
