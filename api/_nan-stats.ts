/**
 * api/_nan-stats.ts - one snapshot of how NAN is doing, for NAN BOT's summary and its answers.
 * Numbers only: no emails, no addresses, nothing a person could be identified by.
 */
import { getRedis } from './_redis.js'
import { countCardHolders, type CardStats } from './_card-stats.js'

export interface NanSnapshot {
  at: string
  users: { total: number; new24h: number; new7d: number; active24h: number; active7d: number; byLogin: Record<string, number> } | null
  cards: CardStats | null
  volume: { total: number; main: number; agent: number; txCount: number; todayVolume: number; todayTx: number } | null
  support: { total: number; open: number; inProgress: number; unread: number } | null
  feedback: { total: number; avgRating: number } | null
  /** Why a part is missing, for example "storage is not connected". */
  gaps: string[]
}

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round(n * 100) / 100
const dayKey = (d = new Date()) => d.toISOString().slice(0, 10)

interface UserRow { key: string; loginType?: string; firstSeen?: string; lastSeen?: string }

/** Reads everything it can. A part that cannot be read is left out and named in `gaps`, never made up. */
export async function gatherSnapshot(): Promise<NanSnapshot> {
  const snap: NanSnapshot = { at: new Date().toISOString(), users: null, cards: null, volume: null, support: null, feedback: null, gaps: [] }
  const kv = getRedis()
  if (!kv) { snap.gaps.push('storage is not connected, so there are no user, card or volume figures'); return snap }
  const now = Date.now(), dayAgo = now - 86_400_000, weekAgo = now - 7 * 86_400_000

  try {
    const [usersHash, lastMap] = await Promise.all([kv.hgetall<Record<string, UserRow>>('users'), kv.hgetall<Record<string, string>>('u:last')])
    const users = Object.values(usersHash ?? {})
    const last = lastMap ?? {}
    const lastTs = (u: UserRow) => new Date(last[u.key] ?? u.lastSeen ?? 0).getTime()
    const first = (u: UserRow) => new Date(u.firstSeen ?? 0).getTime()
    snap.users = {
      total: users.length,
      new24h: users.filter(u => first(u) >= dayAgo).length,
      new7d: users.filter(u => first(u) >= weekAgo).length,
      active24h: users.filter(u => lastTs(u) >= dayAgo).length,
      active7d: users.filter(u => lastTs(u) >= weekAgo).length,
      byLogin: users.reduce<Record<string, number>>((a, u) => { const k = u.loginType ?? 'unknown'; a[k] = (a[k] ?? 0) + 1; return a }, {}),
    }
  } catch { snap.gaps.push('the user list could not be read') }

  try { snap.cards = await countCardHolders(kv as never) } catch { snap.gaps.push('the card count could not be read') }

  try {
    const [st, today] = await Promise.all([kv.hgetall<Record<string, number | string>>('stats'), kv.hgetall<Record<string, number | string>>(`stats:day:${dayKey()}`)])
    const s = st ?? {}, t = today ?? {}
    snap.volume = { total: r2(num(s.volume)), main: r2(num(s.mainVolume)), agent: r2(num(s.agentVolume)), txCount: num(s.txCount), todayVolume: r2(num(t.volume)), todayTx: num(t.txCount) }
  } catch { snap.gaps.push('the volume figures could not be read') }

  try {
    const ids = (await kv.lrange<string>('tickets:all', 0, 499)) ?? []
    const tickets = ids.length ? ((await kv.mget<Array<{ status?: string; hasUnreadCustomer?: boolean } | null>>(...ids.map(t => `ticket:${t}`))).filter(Boolean) as Array<{ status?: string; hasUnreadCustomer?: boolean }>) : []
    snap.support = { total: tickets.length, open: tickets.filter(t => t.status === 'open').length, inProgress: tickets.filter(t => t.status === 'in_progress').length, unread: tickets.filter(t => t.hasUnreadCustomer).length }
    const fb = (await kv.lrange<{ rating?: number }>('feedback:all', 0, 499)) ?? []
    snap.feedback = { total: fb.length, avgRating: fb.length ? Math.round(fb.reduce((x, f) => x + num(f.rating), 0) / fb.length * 10) / 10 : 0 }
  } catch { snap.gaps.push('support and feedback could not be read') }

  return snap
}

const usd = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The snapshot as short readable lines. */
export function formatSnapshot(s: NanSnapshot): string[] {
  const out: string[] = []
  if (s.users) out.push(`Users: ${s.users.total} in total, ${s.users.new24h} new in 24 h, ${s.users.new7d} new in 7 days. Active: ${s.users.active24h} in 24 h, ${s.users.active7d} in 7 days.`)
  if (s.cards) out.push(`Cards: ${s.cards.holders} users hold a card (${s.cards.cards} cards: ${s.cards.personalHolders} personal and ${s.cards.businessHolders} business accounts). ${s.cards.customers} wallets are set up with the payment partner, ${s.cards.businessAccounts} business accounts.`)
  if (s.volume) out.push(`Money moved: ${usd(s.volume.total)} over ${s.volume.txCount} payments. Today: ${usd(s.volume.todayVolume)} over ${s.volume.todayTx} payments.`)
  if (s.support) out.push(`Support: ${s.support.open} open, ${s.support.inProgress} in progress, ${s.support.unread} with a new customer message, ${s.support.total} in total.`)
  if (s.feedback) out.push(`Feedback: ${s.feedback.total} reviews${s.feedback.total ? `, average ${s.feedback.avgRating} of 5` : ''}.`)
  for (const g of s.gaps) out.push(`Not available: ${g}.`)
  return out
}
