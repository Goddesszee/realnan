/** Client for "Add money with naira" through the person's NAN account (server: api/_proxim-onramp.ts and api/_proxim-customer.ts). */

export type OnrampPhase = 'awaiting_payment' | 'processing' | 'paid' | 'expired' | 'failed'

export interface ProximOnrampStatus { configured: boolean; minNgn: number; maxNgn: number; rate: number | null }

export interface ProximOnrampOrder {
  id: string
  phase: OnrampPhase
  amountNgn: number
  estimatedUsdc: number
  amountUsdc?: number
  rate: number
  bankName: string
  accountNumber: string
  accountName: string
  expiresAt: string
  createdAt: number
  /** The status word Proxim last gave. */
  partnerStatus?: string
  /** The name on the bank account the naira must be sent from: this one-time transfer only works from the person's own account. */
  requiredSenderName?: string
  /** Proxim's own words about why the order failed, when it gave any. */
  partnerReason?: string
  /** True when Proxim could not be asked just now. */
  checkFailed?: boolean
}

export class OnrampError extends Error {
  code?: string
  retryAfterSeconds?: number
}

async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})) as T & { success?: boolean; error?: string; code?: string; retryAfterSeconds?: number }
  if (!r.ok || j.success === false) {
    const e = new OnrampError(cleanMessage(j.error ?? `Request failed (${r.status})`))
    e.code = j.code
    e.retryAfterSeconds = j.retryAfterSeconds
    throw e
  }
  return j
}

/** A slow or failed answer is tried again; only the server saying "off" counts as off. */
export async function fetchOnrampStatus(): Promise<ProximOnrampStatus> {
  for (let i = 0; i < 3; i++) {
    try {
      const j = await call<{ configured?: boolean; minNgn?: number; maxNgn?: number; rate?: number | null }>('/api/proxim-onramp?action=status')
      if (typeof j.configured === 'boolean') return { configured: j.configured, minNgn: j.minNgn ?? 1000, maxNgn: j.maxNgn ?? 500_000, rate: j.rate ?? null }
    } catch { /* try again */ }
    await new Promise(res => setTimeout(res, 400 * (i + 1)))
  }
  return { configured: true, minNgn: 1000, maxNgn: 500_000, rate: null }
}

import { callCustomer } from './proxim-customer'
import { cleanMessage } from './clean-error'

/** A one-time naira transfer that Proxim credits to the person's own NAN account. */
export const createOnrampOrder = async (address: string, amountNgn: number): Promise<ProximOnrampOrder> =>
  (await callCustomer<{ order: ProximOnrampOrder }>(address, 'onramp-create', { amountNgn })).order

export const fetchOnrampOrder = async (id: string, address: string): Promise<ProximOnrampOrder> =>
  (await callCustomer<{ order: ProximOnrampOrder }>(address, 'onramp-order', { id })).order

export const isFinalOnramp = (p: OnrampPhase): boolean => p === 'paid' || p === 'expired' || p === 'failed'

const KEY = 'nan_proxim_onramp'
/** The order the person is paying right now, kept so a refresh does not lose the bank details. */
export const rememberOnramp = (address: string, id: string | null) => {
  try { if (id) localStorage.setItem(KEY, JSON.stringify({ address: address.toLowerCase(), id })); else localStorage.removeItem(KEY) } catch { /* private mode */ }
}
export const recallOnramp = (address: string): string | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { address?: string; id?: string } | null
    return v?.id && v.address === address.toLowerCase() ? v.id : null
  } catch { return null }
}
