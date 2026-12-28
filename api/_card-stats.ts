/**
 * api/_card-stats.ts - how many people hold a card.
 *
 * Each wallet's saved partner record keeps the ids of the cards made through NAN (and the ones added by hand under an owner account).
 * People with at least one such card are counted once, whichever account (personal or business) holds it. The answer is kept for five minutes,
 * because it reads every customer record.
 */
import { proximEnvironment } from './_proxim.js'

export interface CardStats {
  /** People with at least one card (a wallet with a card on both its personal and business account counts once). */
  holders: number
  personalHolders: number
  businessHolders: number
  /** Cards in total across those accounts. */
  cards: number
  /** All wallets set up with the payment partner, with or without a card. */
  customers: number
  /** Business accounts opened. */
  businessAccounts: number
  generatedAt: string
}

interface KvLike {
  scan: (cursor: string | number, o: { match: string; count: number }) => Promise<[string | number, string[]]>
  mget: <T>(...keys: string[]) => Promise<T>
  get: (k: string) => Promise<unknown>
  set: (k: string, v: string, o?: { ex?: number }) => Promise<unknown>
}

const CACHE_KEY = 'stats:cardholders'
const MAX_KEYS = 20_000

const parse = (raw: unknown): { cardIds?: string[]; meCardIds?: string[] } => {
  try { const v = typeof raw === 'string' ? JSON.parse(raw) : raw; return v && typeof v === 'object' ? v as { cardIds?: string[]; meCardIds?: string[] } : {} } catch { return {} }
}

/** Counts from the saved records. `fresh` skips the five-minute memory. */
export async function countCardHolders(kv: KvLike, opts: { fresh?: boolean } = {}): Promise<CardStats> {
  if (!opts.fresh) {
    try {
      const hit = await kv.get(CACHE_KEY)
      const v = typeof hit === 'string' ? JSON.parse(hit) : hit
      if (v && typeof v === 'object' && typeof (v as CardStats).holders === 'number') return v as CardStats
    } catch { /* count again */ }
  }
  const env = proximEnvironment()
  const re = /^proxim:cust:([a-z]+):(0x[0-9a-f]{40})(:business)?$/
  const keys: Array<{ key: string; address: string; business: boolean }> = []
  let cursor: string | number = 0
  for (let i = 0; i < 80; i++) {
    const [next, found] = await kv.scan(cursor, { match: 'proxim:cust:*', count: 500 })
    for (const k of found) {
      const m = re.exec(k)
      // Only the mode in use now: sandbox wallets are never counted with live ones.
      if (m && (env === 'none' || m[1] === env)) keys.push({ key: k, address: m[2], business: !!m[3] })
    }
    cursor = next
    if (String(cursor) === '0' || keys.length >= MAX_KEYS) break
  }
  const all = new Set<string>(), holders = new Set<string>()
  let personal = 0, business = 0, cards = 0, businessAccounts = 0
  for (let i = 0; i < keys.length; i += 200) {
    const batch = keys.slice(i, i + 200)
    const rows = await kv.mget<unknown[]>(...batch.map(b => b.key))
    batch.forEach((b, j) => {
      all.add(b.address)
      if (b.business) businessAccounts++
      const r = parse(rows[j])
      const n = new Set([...(r.cardIds ?? []), ...(r.meCardIds ?? [])]).size
      if (n > 0) { holders.add(b.address); cards += n; if (b.business) business++; else personal++ }
    })
  }
  const out: CardStats = { holders: holders.size, personalHolders: personal, businessHolders: business, cards, customers: all.size, businessAccounts, generatedAt: new Date().toISOString() }
  await kv.set(CACHE_KEY, JSON.stringify(out), { ex: 300 }).catch(() => undefined)
  return out
}
