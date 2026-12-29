/**
 * api/_contacts.ts - what NAN knows about how to reach a person, and where their identity check stands.
 *
 * A contact record is kept per wallet address and holds an email, a phone number, a name and a check status.
 * It is filled from two places only: the identity form the person sends, and the email they add themselves.
 * It never holds an ID number, a BVN, a NIN or a date of birth. The admin Users page reads it together with the
 * naira identity checks in _kyc.ts. Nothing here moves money.
 */
import { getRedis } from './_redis.js'
import { sendNanMail } from './_mailer.js'
import { verifiedEmail } from './_emails.js'

export type Verification = 'verified' | 'pending' | 'rejected' | 'none'

export interface Contact {
  address: string
  email?: string
  phone?: string
  fullName?: string
  country?: string
  status?: Verification
  /** Where the details came from. */
  source?: 'identity' | 'profile'
  submittedAt?: number
  updatedAt: number
}

type Kv = NonNullable<ReturnType<typeof getRedis>>

const key = (address: string) => `contact:${address.toLowerCase()}`
const INDEX = 'contact:index'

/** Proxim, and NAN's own check, name the same few states in different words. */
export function normStatus(raw: unknown): Verification {
  const s = String(raw ?? '').toLowerCase()
  if (/reject|declin|fail|denied|expired/.test(s)) return 'rejected'
  if (/approved|verified|active|complete/.test(s)) return 'verified'
  if (/pending|review|submitted|progress|processing|waiting/.test(s)) return 'pending'
  return 'none'
}

const rank: Record<Verification, number> = { verified: 3, pending: 2, rejected: 1, none: 0 }

/** One status for a person who may have more than one check: verified beats waiting, waiting beats rejected. */
export function combine(statuses: Verification[]): Verification {
  return statuses.reduce<Verification>((best, s) => (rank[s] > rank[best] ? s : best), 'none')
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)

/** Saves what is new and keeps what is already there (an empty value never erases a saved one). */
export async function saveContact(address: string, patch: Partial<Omit<Contact, 'address' | 'updatedAt'>>): Promise<void> {
  const kv = getRedis()
  if (!kv || !/^0x[0-9a-fA-F]{40}$/.test(address)) return
  const raw = await kv.get<unknown>(key(address)).catch(() => null)
  const now: Partial<Contact> = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) as Contact : {}
  const email = clean(patch.email, 120).toLowerCase()
  const next: Contact = {
    ...now,
    address: address.toLowerCase(),
    ...(/^\S+@\S+\.\S+$/.test(email) ? { email } : {}),
    ...(clean(patch.phone, 24) ? { phone: clean(patch.phone, 24) } : {}),
    ...(clean(patch.fullName, 100) ? { fullName: clean(patch.fullName, 100) } : {}),
    ...(clean(patch.country, 2) ? { country: clean(patch.country, 2).toUpperCase() } : {}),
    ...(patch.status && patch.status !== 'none' ? { status: now.status === 'verified' && patch.status !== 'verified' ? 'verified' : patch.status } : {}),
    ...(patch.source ? { source: patch.source } : {}),
    ...(patch.submittedAt ? { submittedAt: patch.submittedAt } : {}),
    updatedAt: Date.now(),
  }
  await kv.set(key(address), JSON.stringify(next))
  await kv.sadd(INDEX, address.toLowerCase())
  // A check that was waiting (or turned down) and is now approved: tell the person. Someone first seen already verified is not emailed.
  if (next.status === 'verified' && (now.status === 'pending' || now.status === 'rejected')) {
    await Promise.race([notifyVerified(address), new Promise<boolean>(r => setTimeout(() => r(false), 5000))]).catch(() => false)
  }
}

/** The email on the person's Nαn account, found from one of its wallets. Empty when there is none. */
async function accountEmail(kv: Kv, address: string): Promise<string> {
  try {
    const uid = await kv.get<string>(`auth:wallet:${address.toLowerCase()}`)
    const user = uid ? await kv.get<{ email?: string }>(`auth:user:${uid}`) : null
    return user?.email ?? ''
  } catch { return '' }
}

/**
 * Emails "you are verified" from Nαn, once per wallet, ever. The address comes from what the person gave the identity check, or else
 * from their Nαn account. Returns true only when an email went out. Never throws.
 */
export async function notifyVerified(address: string): Promise<boolean> {
  try {
    const kv = getRedis()
    if (!kv || !/^0x[0-9a-fA-F]{40}$/.test(address)) return false
    const a = address.toLowerCase()
    const raw = await kv.get<unknown>(key(a)).catch(() => null)
    const c = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) as Contact : null
    const email = c?.email || await accountEmail(kv, a)
    if (!email) return false
    // Claimed first, so two screens learning the news at once send one email.
    const first = await kv.set(`verifmail:${a}`, String(Date.now()), { nx: true })
    if (!first) return false
    const m = verifiedEmail({ email, name: c?.fullName })
    const sent = await sendNanMail({ to: email, subject: m.subject, html: m.html, text: m.text })
    // Not sent (no mail setup, or the mail service said no): let the next approval try again.
    if (!sent) await kv.del(`verifmail:${a}`).catch(() => undefined)
    return sent
  } catch { return false }
}

/** What is known about one person from their wallet: the details they gave the identity check, and the email on their Nαn account. Never throws. */
export async function contactDetails(address: string): Promise<{ fullName: string; email: string; phone: string; country: string; status: Verification }> {
  const none = { fullName: '', email: '', phone: '', country: '', status: 'none' as Verification }
  try {
    const kv = getRedis()
    if (!kv || !/^0x[0-9a-fA-F]{40}$/.test(address)) return none
    const raw = await kv.get<unknown>(key(address)).catch(() => null)
    const c = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<Contact> : {}
    return { fullName: c.fullName ?? '', email: c.email || await accountEmail(kv, address), phone: c.phone ?? '', country: c.country ?? '', status: c.status ?? 'none' }
  } catch { return none }
}

export async function listContacts(kv: Kv): Promise<Contact[]> {
  const addrs = ((await kv.smembers(INDEX)) ?? []).map(String)
  if (!addrs.length) return []
  const out: Contact[] = []
  for (let i = 0; i < addrs.length; i += 200) {
    const rows = await kv.mget<unknown[]>(...addrs.slice(i, i + 200).map(key)).catch(() => [] as unknown[])
    for (const r of rows ?? []) {
      if (!r) continue
      try { out.push((typeof r === 'string' ? JSON.parse(r) : r) as Contact) } catch { /* skip a damaged record */ }
    }
  }
  return out
}

// ── The admin Users list ──────────────────────────────────────────────────────

export interface RegistryUser {
  key: string; email: string; loginType: string; mainWallet: string; circleWallet: string; agentWallet: string
  firstSeen: string; lastSeen: string; sessions: number; txCount: number; volume: number
}
export interface KycLike { address: string; status: 'none' | 'pending' | 'verified' | 'rejected'; fullName: string; phone: string }

export interface AdminUser extends RegistryUser {
  phone: string
  fullName: string
  verification: Verification
  /** Where the email came from when the account itself has none. */
  emailFrom: 'account' | 'identity form' | ''
}

const wallets = (u: RegistryUser) => [u.mainWallet, u.circleWallet, u.agentWallet].map(w => (w ?? '').toLowerCase()).filter(Boolean)

/**
 * The people shown to the admin. A person who signed up with a wallet and later added an email is stored twice
 * (once under each key), so records that share a wallet are merged and counted once, keeping the one with the email.
 */
export function buildAdminUsers(users: RegistryUser[], contacts: Contact[], kyc: KycLike[]): AdminUser[] {
  const byWallet = new Map<string, RegistryUser>()
  const kept: RegistryUser[] = []
  // Records with an email first, so a wallet-only twin is folded into them.
  const ordered = [...users].sort((a, b) => Number(!!b.email) - Number(!!a.email))
  for (const u of ordered) {
    const twin = wallets(u).map(w => byWallet.get(w)).find(Boolean)
    if (twin) {
      twin.txCount += u.txCount; twin.volume += u.volume; twin.sessions += u.sessions
      if (new Date(u.lastSeen) > new Date(twin.lastSeen)) twin.lastSeen = u.lastSeen
      if (new Date(u.firstSeen) < new Date(twin.firstSeen)) twin.firstSeen = u.firstSeen
      for (const w of wallets(u)) byWallet.set(w, twin)
      continue
    }
    const copy = { ...u }
    kept.push(copy)
    for (const w of wallets(copy)) byWallet.set(w, copy)
  }
  const contactBy = new Map(contacts.map(c => [c.address.toLowerCase(), c]))
  const kycBy = new Map(kyc.map(k => [k.address.toLowerCase(), k]))
  return kept.map(u => {
    const ws = wallets(u)
    const cs = ws.map(w => contactBy.get(w)).filter((c): c is Contact => !!c)
    const ks = ws.map(w => kycBy.get(w)).filter((k): k is KycLike => !!k && k.status !== 'none')
    const fromForm = cs.find(c => c.email)?.email ?? ''
    return {
      ...u,
      email: u.email || fromForm,
      emailFrom: u.email ? 'account' : fromForm ? 'identity form' : '',
      phone: cs.find(c => c.phone)?.phone ?? ks.find(k => k.phone)?.phone ?? '',
      fullName: cs.find(c => c.fullName)?.fullName ?? ks.find(k => k.fullName)?.fullName ?? '',
      verification: combine([...cs.map(c => c.status ?? 'none'), ...ks.map(k => k.status)]),
    }
  })
}

export interface UserCounts { total: number; verified: number; waiting: number; rejected: number; notVerified: number; withEmail: number; withoutEmail: number; withPhone: number }

export function countUsers(list: AdminUser[]): UserCounts {
  return {
    total: list.length,
    verified: list.filter(u => u.verification === 'verified').length,
    waiting: list.filter(u => u.verification === 'pending').length,
    rejected: list.filter(u => u.verification === 'rejected').length,
    // Everyone who is not verified yet, including people waiting and rejected.
    notVerified: list.filter(u => u.verification !== 'verified').length,
    withEmail: list.filter(u => !!u.email).length,
    withoutEmail: list.filter(u => !u.email).length,
    withPhone: list.filter(u => !!u.phone).length,
  }
}
