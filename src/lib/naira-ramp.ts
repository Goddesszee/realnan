/**
 * Naira on/off-ramp switch.
 * Hidden for everyone until a licensed partner is connected. To preview the screens on one device,
 * run localStorage.setItem('nan_flag_naira','1') in the browser; to turn on for all users, set the
 * Vercel env var VITE_NAIRA_RAMP=on.
 */
export function nairaRampVisible(): boolean {
  try {
    if (import.meta.env.VITE_NAIRA_RAMP === 'on') return true
    return localStorage.getItem('nan_flag_naira') === '1'
  } catch { return false }
}

export interface RampStatus { configured: boolean; minNgn: number; maxUsdc: number }

/** Asks the server whether a ramp partner is connected. Failure means "not connected". */
export async function fetchRampStatus(): Promise<RampStatus> {
  try {
    const r = await fetch('/api/naira-ramp?action=status')
    const j = await r.json() as { configured?: boolean; minNgn?: number; maxUsdc?: number }
    return { configured: j.configured === true, minNgn: j.minNgn ?? 500, maxUsdc: j.maxUsdc ?? 50_000 }
  } catch { return { configured: false, minNgn: 500, maxUsdc: 50_000 } }
}

// ── "Send to bank": USDC in, naira in any Nigerian bank account out ───────────

export type RampPhase = 'awaiting_deposit' | 'processing' | 'paid' | 'refunding' | 'refunded' | 'expired'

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
  createdAt: number
  updatedAt: number
}

export interface Bank { name: string; code: string }
export interface RampQuote { rate: number; amountUsdc: number; amountNgn: number; minNgn: number; maxUsdc: number }

async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})) as T & { success?: boolean; error?: string }
  if (!r.ok || j.success === false) throw new Error(j.error ?? `Request failed (${r.status})`)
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
  refundAddress: string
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
  }
}

export const isFinalPhase = (p: RampPhase): boolean => p === 'paid' || p === 'refunded' || p === 'expired'
