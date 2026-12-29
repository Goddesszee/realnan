/**
 * api/_admin-roles.ts - the account type shown next to each person in the admin dashboard. Read only: it never writes anything.
 *
 *  owner     a wallet linked to the business owner's own Proxim account (the account that owns the API key)
 *  business  a person who has opened a business workspace
 *  personal  everyone else
 *
 * It is read from the payment partner records NAN already keeps (proxim:cust:<env>:<wallet> and ...:business), found with one scan and cached
 * for two minutes so opening the users page twice does not scan twice.
 */
import { proximEnvironment } from './_proxim.js'

export type AccountType = 'owner' | 'business' | 'personal'
export interface RoleRecord { address: string; owner: boolean; business: boolean; businessName: string }

interface Kv {
  get: <T>(k: string) => Promise<T | null>
  set: (k: string, v: unknown, o?: { ex?: number }) => Promise<unknown>
  scan: (cursor: string | number, o: { match: string; count: number }) => Promise<[string | number, string[]]>
  mget: <T>(...keys: string[]) => Promise<T>
}

const CACHE_SEC = 120
const parse = (raw: unknown): Record<string, unknown> => {
  try { const v = typeof raw === 'string' ? JSON.parse(raw) : raw; return v && typeof v === 'object' ? v as Record<string, unknown> : {} } catch { return {} }
}

/** Folds the saved partner records into one row per wallet. */
export function toRoleRecords(keys: string[], values: unknown[]): RoleRecord[] {
  const by = new Map<string, RoleRecord>()
  keys.forEach((k, i) => {
    const m = /^proxim:cust:[a-z]+:(0x[0-9a-f]{40})(:business)?$/.exec(k)
    if (!m) return
    const row = by.get(m[1]) ?? { address: m[1], owner: false, business: false, businessName: '' }
    const rec = parse(values[i])
    if (m[2]) { row.business = true; if (typeof rec.businessName === 'string') row.businessName = rec.businessName.slice(0, 80) }
    else if (rec.owner === true) row.owner = true
    by.set(m[1], row)
  })
  return [...by.values()]
}

/** One person's account type from the wallets they use. Owner beats business, business beats personal. */
export function accountTypeFor(wallets: string[], records: Map<string, RoleRecord>): { accountType: AccountType; businessName: string } {
  const mine = wallets.map(w => (w ?? '').toLowerCase()).filter(Boolean).map(w => records.get(w)).filter((r): r is RoleRecord => !!r)
  if (mine.some(r => r.owner)) return { accountType: 'owner', businessName: mine.find(r => r.businessName)?.businessName ?? '' }
  const biz = mine.find(r => r.business)
  if (biz) return { accountType: 'business', businessName: biz.businessName }
  return { accountType: 'personal', businessName: '' }
}

export async function loadRoleRecords(kv: Kv): Promise<Map<string, RoleRecord>> {
  const env = proximEnvironment() === 'test' ? 'test' : 'live'
  const cacheKey = `admin:roles:v1:${env}`
  try {
    const cached = await kv.get<RoleRecord[] | string>(cacheKey)
    const rows = typeof cached === 'string' ? JSON.parse(cached) as RoleRecord[] : cached
    if (Array.isArray(rows)) return new Map(rows.map(r => [r.address, r]))
  } catch { /* read it fresh */ }
  const keys: string[] = []
  let cursor: string | number = 0
  for (let i = 0; i < 60; i++) {
    const [next, found] = await kv.scan(cursor, { match: `proxim:cust:${env}:0x*`, count: 400 })
    keys.push(...found)
    cursor = next
    if (String(cursor) === '0' || keys.length >= 6000) break
  }
  const values: unknown[] = []
  for (let i = 0; i < keys.length; i += 250) values.push(...await kv.mget<unknown[]>(...keys.slice(i, i + 250)))
  const rows = toRoleRecords(keys, values)
  await kv.set(cacheKey, JSON.stringify(rows), { ex: CACHE_SEC }).catch(() => undefined)
  return new Map(rows.map(r => [r.address, r]))
}
