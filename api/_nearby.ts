/**
 * api/_nearby.ts - "Nearby": a signed-in person chooses to show up for a few minutes, and other people who chose the same can see them close by and pay them.
 *
 *   POST /api/nearby { action: 'on',   lat, lng, wallet }   Start showing up for 10 minutes. Answers { until }.
 *   POST /api/nearby { action: 'look', lat, lng }           The wallets of people showing up in the same or a next-door square. Only for someone who is showing up too.
 *   POST /api/nearby { action: 'off' }                      Stop showing up now.
 *
 * Privacy rules, all kept on the server:
 *  - Opt-in only, and it ends on its own after 10 minutes.
 *  - The exact position is never stored: only a square of about 200 m. Positions, distances and squares are never sent back, only wallet addresses.
 *  - The wallet shown must be one of the caller's own wallets. Names are NOT stored here: the app reads each person's name from the Nαn name
 *    registry on Arc, so nobody can show up under someone else's name.
 *  - You only see others while you show up yourself, so nobody can watch an area without being seen. At most 20 people are returned, in random order.
 *  - Every call needs a signed-in session and is rate limited.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { getCaller, limit, owns, sameSiteOnly } from './_caller.js'

const TTL_SECONDS = 10 * 60
/** Size of a square in degrees: about 220 m. */
const CELL = 0.002
const MAX_PEOPLE = 20

const cellOf = (lat: number, lng: number): [number, number] => [Math.floor((lat + 90) / CELL), Math.floor((lng + 180) / CELL)]
const cellKey = (x: number, y: number) => `nearby:cell:${x}:${y}`
const meKey = (uid: string) => `nearby:me:${uid}`

function point(body: Record<string, unknown>): { lat: number; lng: number } | null {
  const lat = Number(body.lat), lng = Number(body.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return { lat, lng }
}

/** Someone showing up is a wallet in a square. The member is the wallet; its score is when it stops. */
export async function handleNearby(req: VercelRequest, res: VercelResponse) {
  if (!sameSiteOnly(req, res)) return
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' })
  const kv = getRedis()
  if (!kv) return res.status(503).json({ success: false, error: 'Nearby is not available right now.' })
  const caller = await getCaller(kv, req)
  if (!caller) return res.status(401).json({ success: false, error: 'Please sign in.', code: 'no_session' })

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
  const action = String(body.action ?? '')
  const now = Date.now()

  const stop = async () => {
    const prev = await kv.get<{ key: string; wallet: string } | string>(meKey(caller.uid))
    const p = typeof prev === 'string' ? (JSON.parse(prev) as { key: string; wallet: string }) : prev
    if (p?.key) await kv.zrem(p.key, p.wallet).catch(() => undefined)
    await kv.del(meKey(caller.uid)).catch(() => undefined)
  }

  if (action === 'off') {
    await stop()
    return res.status(200).json({ success: true })
  }

  if (action === 'on') {
    const at = point(body)
    if (!at) return res.status(400).json({ success: false, error: 'Your location is needed to show up nearby.' })
    const wallet = String(body.wallet ?? '').trim().toLowerCase()
    if (!owns(caller, wallet)) return res.status(403).json({ success: false, error: 'That wallet is not on your account.' })
    if (!(await limit(kv, 'nearby-on', caller.uid, 12, 3600))) return res.status(429).json({ success: false, error: 'Too many tries. Please try again later.' })
    await stop()
    const [x, y] = cellOf(at.lat, at.lng)
    const key = cellKey(x, y)
    const until = now + TTL_SECONDS * 1000
    await kv.zadd(key, { score: until, member: wallet })
    await kv.expire(key, TTL_SECONDS + 60)
    await kv.set(meKey(caller.uid), { key, wallet }, { ex: TTL_SECONDS })
    return res.status(200).json({ success: true, until })
  }

  if (action === 'look') {
    const at = point(body)
    if (!at) return res.status(400).json({ success: false, error: 'Your location is needed to see who is nearby.' })
    if (!(await limit(kv, 'nearby-look', caller.uid, 90, 600))) return res.status(429).json({ success: false, error: 'Too many tries. Please wait a moment.' })
    const mine = await kv.get<{ key: string; wallet: string } | string>(meKey(caller.uid))
    const me = typeof mine === 'string' ? (JSON.parse(mine) as { key: string; wallet: string }) : mine
    if (!me) return res.status(200).json({ success: true, active: false, people: [] })
    const [cx, cy] = cellOf(at.lat, at.lng)
    const keys: string[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) keys.push(cellKey(cx + dx, cy + dy))
    const lists = await Promise.all(keys.map(k => kv.zrange<string[]>(k, now, '+inf', { byScore: true }).catch(() => [] as string[])))
    const mineWallets = new Set(caller.wallets)
    const seen = new Set<string>()
    for (const l of lists) for (const w of l) { const a = String(w).toLowerCase(); if (!mineWallets.has(a)) seen.add(a) }
    const people = [...seen].sort(() => Math.random() - 0.5).slice(0, MAX_PEOPLE)
    return res.status(200).json({ success: true, active: true, people })
  }

  return res.status(400).json({ success: false, error: 'Unknown action.' })
}
