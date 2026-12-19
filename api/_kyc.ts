/**
 * api/_kyc.ts - identity check ("KYC") for bigger naira payouts.
 *
 * Who does what:
 *   - NAN decides when a check is needed (kycFreeUsdc) and keeps only a status, never an ID number.
 *   - A provider does the check. Today that is "manual": the person gives their name, phone number and date of
 *     birth, and a NAN admin reviews it (Admin > Identity checks) and approves or rejects it.
 *   - To use an identity service (Smile ID, Dojah, Prembly, ...), add an entry to PROVIDERS below that takes the
 *     person's details and returns a status, then set KYC_PROVIDER to its name. Nothing else needs to change.
 *
 * Rule: everyone who sends naira to a bank must be verified first (RAMP_KYC_FREE_USDC defaults to 0). Set it above 0 to let small payouts through without a check; past that the wallet must be
 * "verified". Set it to 0 to check everyone, or to a huge number to switch the check off.
 */
import { getRedis } from './_redis.js'

export type KycStatus = 'none' | 'pending' | 'verified' | 'rejected'

export interface KycRecord {
  address: string
  status: KycStatus
  fullName: string
  phone: string
  dateOfBirth: string
  provider: string
  /** Reference from the identity service, when one is used. */
  reference?: string
  /** Short reason shown to the person when a check is rejected. */
  note?: string
  submittedAt?: number
  decidedAt?: number
}

/** What the app may show: never the date of birth or the full phone number. */
export interface PublicKyc { status: KycStatus; note?: string; submittedAt?: number }

export interface KycInput { fullName: string; phone: string; dateOfBirth: string }

const key = (address: string) => `kyc:${address.toLowerCase()}`
const INDEX = 'kyc:index'

export function kycFreeUsdc(): number {
  const raw = process.env.RAMP_KYC_FREE_USDC
  if (raw === undefined || raw.trim() === '') return 0
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

/** True when this payout, on top of what was already sent today, is past the no-check allowance. */
export const kycNeeded = (usedToday: number, amountUsdc: number): boolean => usedToday + amountUsdc > kycFreeUsdc()

export const publicKyc = (r: KycRecord): PublicKyc => ({ status: r.status, note: r.note, submittedAt: r.submittedAt })

const empty = (address: string): KycRecord => ({ address: address.toLowerCase(), status: 'none', fullName: '', phone: '', dateOfBirth: '', provider: kycProviderName() })

export async function loadKyc(address: string): Promise<KycRecord> {
  const kv = getRedis()
  if (!kv) return empty(address)
  const raw = await kv.get<unknown>(key(address))
  if (!raw) return empty(address)
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as KycRecord
}

export async function saveKyc(r: KycRecord): Promise<void> {
  const kv = getRedis()
  if (!kv) throw new Error('Storage is not connected.')
  await kv.set(key(r.address), JSON.stringify(r))
  await kv.sadd(INDEX, r.address.toLowerCase())
}

export async function listKyc(): Promise<KycRecord[]> {
  const kv = getRedis()
  if (!kv) return []
  const addrs = ((await kv.smembers(INDEX)) ?? []).map(String)
  const rows = await Promise.all(addrs.map(a => loadKyc(a)))
  // Waiting first, then newest
  const rank: Record<KycStatus, number> = { pending: 0, rejected: 1, verified: 2, none: 3 }
  return rows.filter(r => r.status !== 'none').sort((a, b) => rank[a.status] - rank[b.status] || (b.submittedAt ?? 0) - (a.submittedAt ?? 0))
}

// ── Providers ─────────────────────────────────────────────────────────────────

interface ProviderResult { status: 'pending' | 'verified' | 'rejected'; reference?: string; note?: string }
interface Provider { name: string; check: (input: KycInput, address: string) => Promise<ProviderResult> }

/** Manual review: the details wait in the admin queue. */
const manual: Provider = { name: 'manual', check: async () => ({ status: 'pending' }) }

const PROVIDERS: Record<string, Provider> = { manual }

export const kycProviderName = (): string => {
  const n = (process.env.KYC_PROVIDER ?? 'manual').trim().toLowerCase()
  return PROVIDERS[n] ? n : 'manual'
}

// ── Checking the form ─────────────────────────────────────────────────────────

function cleanName(v: string): string { return v.replace(/[^\p{L} .'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) }

/** Nigerian numbers in the usual forms (0803..., 234803..., +234803...) become +234803... */
export function cleanPhone(v: string): string | null {
  const d = v.replace(/[^\d+]/g, '')
  const digits = d.replace(/^\+/, '')
  if (/^0[789]\d{9}$/.test(digits)) return `+234${digits.slice(1)}`
  if (/^234[789]\d{9}$/.test(digits)) return `+${digits}`
  if (d.startsWith('+') && /^\d{8,15}$/.test(digits)) return `+${digits}`
  return null
}

export function adultBirthDate(v: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = new Date(`${v}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return null
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()))
  if (d > cutoff || d.getUTCFullYear() < 1900) return null
  return v
}

export async function submitKyc(address: string, input: KycInput): Promise<{ ok: true; record: KycRecord } | { ok: false; error: string }> {
  const fullName = cleanName(input.fullName)
  if (fullName.split(' ').filter(Boolean).length < 2) return { ok: false, error: 'Enter your full name as it is on your ID (first and last name).' }
  const phone = cleanPhone(input.phone)
  if (!phone) return { ok: false, error: 'Enter a phone number we can reach you on, for example 0803 123 4567.' }
  const dateOfBirth = adultBirthDate(input.dateOfBirth)
  if (!dateOfBirth) return { ok: false, error: 'Enter your date of birth as year-month-day. You must be 18 or over.' }

  const current = await loadKyc(address)
  if (current.status === 'verified') return { ok: true, record: current }
  if (current.status === 'pending') return { ok: true, record: current }

  const provider = PROVIDERS[kycProviderName()]
  const result = await provider.check({ fullName, phone, dateOfBirth }, address)
  const now = Date.now()
  const record: KycRecord = {
    address: address.toLowerCase(), status: result.status, fullName, phone, dateOfBirth, provider: provider.name,
    reference: result.reference, note: result.note, submittedAt: now, decidedAt: result.status === 'pending' ? undefined : now,
  }
  await saveKyc(record)
  return { ok: true, record }
}

/** Admin decision on a waiting check. */
export async function decideKyc(address: string, approve: boolean, note: string): Promise<KycRecord | null> {
  const r = await loadKyc(address)
  if (r.status === 'none') return null
  const next: KycRecord = { ...r, status: approve ? 'verified' : 'rejected', note: approve ? undefined : note.slice(0, 200) || 'We could not confirm your details.', decidedAt: Date.now() }
  await saveKyc(next)
  return next
}
