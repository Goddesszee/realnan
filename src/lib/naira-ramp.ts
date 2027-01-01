import { cleanMessage } from './clean-error'
/**
 * Naira on/off-ramp switch.
 * The screens are visible to everyone. Until a payout partner is connected on the server they show a
 * unavailable message; they start working on their own once a live PROXIM_API_KEY is set.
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

export interface RampStatus { configured: boolean; minNgn: number; maxUsdc: number }

/** Asks the server whether the payout partner is connected. A slow or failed answer is tried again; only the server saying "off" counts as off. */
export async function fetchRampStatus(): Promise<RampStatus> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch('/api/naira-ramp?action=status')
      const j = await r.json() as { configured?: boolean; minNgn?: number; maxUsdc?: number }
      if (r.ok && typeof j.configured === 'boolean') return { configured: j.configured, minNgn: j.minNgn ?? 1000, maxUsdc: j.maxUsdc ?? 50_000 }
    } catch { /* try again */ }
    await new Promise(res => setTimeout(res, 400 * (i + 1)))
  }
  return { configured: true, minNgn: 1000, maxUsdc: 50_000 }
}

// ── "Send to bank": USDC in, naira in any Nigerian bank account out ───────────

export type RampPhase = 'awaiting_deposit' | 'processing' | 'paid' | 'refunding' | 'refunded' | 'expired' | 'failed' | 'cancelled'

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
  /** "business" for a payout from the business account; absent for personal ones. */
  kind?: 'business'
  createdAt: number
  updatedAt: number
}

export interface Bank { name: string; code: string }
export interface RampQuote { rate: number; /** The official market rate, for comparison. Absent when it could not be read. */ marketRate?: number; source?: 'partner' | 'market'; at?: number; amountUsdc: number; amountNgn: number; minNgn: number; maxUsdc: number }

/** An error from the server. `code` is set for cases the screen reacts to, such as "kyc_required". */
export class RampError extends Error {
  code?: string
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})) as T & { success?: boolean; error?: string; code?: string }
  if (!r.ok || j.success === false) {
    const e = new RampError(cleanMessage(j.error ?? `Request failed (${r.status})`))
    e.code = j.code
    throw e
  }
  return j
}

export const fetchBanks = async (): Promise<Bank[]> => (await call<{ banks: Bank[] }>('/api/naira-ramp?action=banks')).banks

/** The holder's name, or null when this bank cannot be looked up. Throws when the account is wrong. */
export const verifyAccount = async (institution: string, accountIdentifier: string): Promise<string | null> =>
  (await call<{ accountName: string | null }>('/api/naira-ramp?action=verify', { institution, accountIdentifier })).accountName

export type FraudLevel = 'caution' | 'high_risk' | 'blocked'
export interface DetectedBank { institution: string; accountName: string; bankName?: string; fraudLevel?: FraudLevel; fraudReasons?: string[] }
export interface DetectCandidate { institution: string; bankName?: string }

/**
 * The bank behind an account number, in one call: the verified matches (each with the holder's name and a risk level when there is one) and, when nothing was
 * verified, a few banks to choose from. Nothing is sent or saved. A failed guess is an empty answer, never an error.
 */
export const detectAccount = async (accountIdentifier: string): Promise<{ matches: DetectedBank[]; candidates: DetectCandidate[] }> => {
  const r = await call<{ matches?: DetectedBank[]; candidates?: DetectCandidate[] }>('/api/naira-ramp?action=detect', { accountIdentifier })
  return { matches: r.matches ?? [], candidates: r.candidates ?? [] }
}

export interface BankTally { ok: number; bad: number; lookOk: number; lookBad: number }

/** How many bank transfers went through and how many did not lately, for one bank or (with no code) all banks. */
export const fetchSuccessRate = async (institution?: string): Promise<BankTally> => {
  const r = await call<Partial<BankTally>>(`/api/naira-ramp?action=rates${institution ? `&institution=${encodeURIComponent(institution)}` : ''}`)
  return { ok: Number(r.ok) || 0, bad: Number(r.bad) || 0, lookOk: Number(r.lookOk) || 0, lookBad: Number(r.lookBad) || 0 }
}

/** The success tally of every bank that has had a transfer or a check, and the total across all banks. */
export const fetchAllRates = async (): Promise<{ banks: Record<string, BankTally>; all: BankTally }> => {
  const r = await call<Partial<BankTally> & { banks?: Record<string, Partial<BankTally>> }>('/api/naira-ramp?action=rates&all=1')
  const t = (x: Partial<BankTally> | undefined): BankTally => ({ ok: Number(x?.ok) || 0, bad: Number(x?.bad) || 0, lookOk: Number(x?.lookOk) || 0, lookBad: Number(x?.lookBad) || 0 })
  return { banks: Object.fromEntries(Object.entries(r.banks ?? {}).map(([k, v]) => [k, t(v)])), all: t(r) }
}

/**
 * One success rate from a tally. Finished transfers come first (3 or more). Until a bank has that many, the share of its account-name checks that got an
 * answer stands in (10 or more), since those come from every search in the app. `basis` says which one it is. Null when there is too little of either.
 */
export function successRate(t: BankTally | null | undefined): { pct: number; basis: 'transfers' | 'checks'; n: number } | null {
  if (!t) return null
  const transfers = t.ok + t.bad
  if (transfers >= 3) return { pct: Math.round((t.ok / transfers) * 100), basis: 'transfers', n: transfers }
  const checks = t.lookOk + t.lookBad
  if (checks >= 10) return { pct: Math.round((t.lookOk / checks) * 100), basis: 'checks', n: checks }
  return null
}

export const fetchQuote = (input: { amountUsdc?: number; amountNgn?: number }): Promise<RampQuote> =>
  call<RampQuote>('/api/naira-ramp?action=quote', input)

export const fetchRampOrder = async (id: string, address: string): Promise<RampOrder> =>
  (await call<{ order: RampOrder }>(`/api/naira-ramp?action=order&id=${encodeURIComponent(id)}&address=${encodeURIComponent(address)}`)).order

const ordersKey = (address: string) => `nan_ramp_orders:${address.toLowerCase()}`

/** The transfers last seen on this phone, so a list can show at once while the fresh one is fetched. */
export function cachedRampOrders(address: string): RampOrder[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ordersKey(address)) ?? '[]') as unknown
    return Array.isArray(raw) ? (raw as RampOrder[]).filter(o => o && typeof o.id === 'string' && typeof o.createdAt === 'number') : []
  } catch { return [] }
}

export const fetchRampOrders = async (address: string): Promise<RampOrder[]> => {
  const orders = (await call<{ orders: RampOrder[] }>(`/api/naira-ramp?action=orders&address=${encodeURIComponent(address)}`)).orders
  try { localStorage.setItem(ordersKey(address), JSON.stringify([...orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30))) } catch { /* private mode: nothing is kept */ }
  return orders
}

/** Starts a payout paid from the person's own wallet: returns the order with the Arc address and exact USDC amount to send. */
export const createRampOrder = async (input: { address: string; institution: string; accountIdentifier: string; bankName: string; accountName?: string; memo?: string; amountUsdc?: number; amountNgn?: number; accountKind?: 'personal' | 'business' }): Promise<RampOrder> =>
  (await call<{ order: RampOrder }>('/api/naira-ramp?action=create', input)).order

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
    case 'cancelled': return 'Cancelled before it was processed. Contact support before trying again, and give them the order number'
  }
}

export const isFinalPhase = (p: RampPhase): boolean => p === 'paid' || p === 'refunded' || p === 'expired' || p === 'failed' || p === 'cancelled'
