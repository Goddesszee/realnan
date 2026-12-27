/**
 * api/_verify-sync.ts - brings the admin Users list up to date with where each person's identity check really stands at the payment partner.
 *
 * NAN saves a person's check status when their own screens learn it. People who finished (or started) a check before that, or on another
 * device, are missing from the list. This asks the partner for them, a few at a time, and saves what it says. Admin only. Moves no money.
 */
import { ProximError, proximRequest } from './_proxim.js'
import { linkedUserId } from './_proxim-customer.js'
import { combine, normStatus, saveContact, type Verification } from './_contacts.js'

const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {})

/** What the partner says about one wallet's person: the naira check and the global check, combined. null when the wallet is not a partner customer. */
export async function partnerStatus(address: string): Promise<Verification | null> {
  const link = await linkedUserId(address).catch(() => null)
  if (!link) return null
  const get = (path: string) => proximRequest<Record<string, unknown>>(path).then(r => asObj(r.data)).catch((e: unknown) => (e instanceof ProximError && e.status === 404 ? {} : null))
  const [naira, global] = await Promise.all([get(`/naira/kyc/status/${link.userId}`), get(`/global/kyc/${link.userId}`)])
  // Both calls failing means the partner could not be reached: say nothing rather than guess.
  if (naira === null && global === null) return null
  const states: Verification[] = []
  if (naira) states.push(naira.verified === true ? 'verified' : normStatus(naira.kycStatus ?? naira.status))
  if (global) states.push(normStatus(global.status))
  return combine(states)
}

export interface SyncResult { checked: number; updated: number; verified: number; waiting: number; unreachable: number }

/** Checks up to `limit` wallets (a few at a time) and saves every verified, waiting or rejected answer. */
export async function syncVerification(addresses: string[], limit = 30): Promise<SyncResult> {
  const todo = [...new Set(addresses.map(a => a.toLowerCase()).filter(a => /^0x[0-9a-f]{40}$/.test(a)))].slice(0, limit)
  const out: SyncResult = { checked: 0, updated: 0, verified: 0, waiting: 0, unreachable: 0 }
  for (let i = 0; i < todo.length; i += 5) {
    await Promise.all(todo.slice(i, i + 5).map(async a => {
      const st = await partnerStatus(a).catch(() => null)
      out.checked++
      if (st === null) { out.unreachable++; return }
      if (st === 'none') return
      await saveContact(a, { status: st })
      out.updated++
      if (st === 'verified') out.verified++
      if (st === 'pending') out.waiting++
    }))
  }
  return out
}
