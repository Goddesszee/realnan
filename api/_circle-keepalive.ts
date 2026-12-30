/**
 * api/_circle-keepalive.ts - keeps a person's Circle wallet session alive between visits.
 *
 * Circle's session token for an email or Google wallet lasts 14 days and has to be renewed before it ends, or the person must sign in
 * again. The app renews it when it opens, so someone away for two weeks came back to a session that could not be renewed.
 *
 * Once a day this renews the sessions that are getting old, using the refresh token the server already holds. It is bounded:
 *  - only a session not renewed for REFRESH_AFTER_DAYS (so a person who is using the app is never touched);
 *  - only someone who was last active within KEEP_FOR_DAYS (after that the session is left to end);
 *  - a renewal never counts as activity, so an absent person does not stay "active" forever.
 * The saved tokens cannot move money alone: every payment still needs the person's PIN on their own device.
 * Cron calls it with `Authorization: Bearer <CRON_SECRET>`.
 */
import crypto from 'crypto'
import type { VercelRequest as Req, VercelResponse as Res } from '@vercel/node'
import { initiateUserControlledWalletsClient } from '@circle-fin/user-controlled-wallets'
import { CIRCLE_INDEX_KEY, loadCircleCreds, saveCircleCreds, type CircleCreds, type Kv } from './_auth-core.js'
import { circleKeyInfo } from './_circle-key.js'
import { getRedis } from './_redis.js'

const DAY = 24 * 60 * 60 * 1000
export const REFRESH_AFTER_DAYS = 6
export const KEEP_FOR_DAYS = 60

export interface KeepAliveDeps {
  kv: Kv
  now: number
  /** Asks Circle for a new session. Null when Circle refuses. */
  refresh: (c: CircleCreds) => Promise<{ userToken: string; refreshToken?: string } | null>
}

export interface KeepAliveResult { checked: number; refreshed: number; skipped: number; failed: number; dropped: number }

/** Sessions renewed at the same moment. Small, so Circle is never hit with a burst. */
const BATCH = 5
/** Records read at the same moment. */
const READ_BATCH = 25

/**
 * One pass over everyone with a saved session. Every record is looked at (never just the first few), the ones that are due are put in order with
 * the oldest session first, and they are renewed a few at a time until the time budget is used. So a long list can never leave the same people
 * at the back without a renewal: whoever is not reached today is first in line tomorrow.
 */
export async function runCircleKeepAlive(d: KeepAliveDeps, o: { max?: number; budgetMs?: number } = {}): Promise<KeepAliveResult> {
  const out: KeepAliveResult = { checked: 0, refreshed: 0, skipped: 0, failed: 0, dropped: 0 }
  const max = o.max ?? 5000
  const started = Date.now()
  const budget = o.budgetMs ?? 50_000
  const uids = ((await d.kv.smembers(CIRCLE_INDEX_KEY).catch(() => [])) as string[]).slice(0, max)
  const due: Array<{ uid: string; c: CircleCreds }> = []
  for (let i = 0; i < uids.length; i += READ_BATCH) {
    if (Date.now() - started > budget) break
    await Promise.all(uids.slice(i, i + READ_BATCH).map(async uid => {
      out.checked++
      const c = await loadCircleCreds(d.kv, uid).catch(() => null)
      if (!c) { await d.kv.srem(CIRCLE_INDEX_KEY, uid).catch(() => undefined); out.dropped++; return }
      if (!c.refreshToken || !c.deviceId) { out.skipped++; return }
      const active = c.activeAt ?? c.refreshedAt ?? 0
      const renewed = c.refreshedAt ?? 0
      if (d.now - active > KEEP_FOR_DAYS * DAY) { await d.kv.srem(CIRCLE_INDEX_KEY, uid).catch(() => undefined); out.skipped++; return }
      if (d.now - renewed < REFRESH_AFTER_DAYS * DAY) { out.skipped++; return }
      due.push({ uid, c })
    }))
  }
  due.sort((x, y) => (x.c.refreshedAt ?? 0) - (y.c.refreshedAt ?? 0))
  for (let i = 0; i < due.length; i += BATCH) {
    if (Date.now() - started > budget) break
    await Promise.all(due.slice(i, i + BATCH).map(async ({ uid, c }) => {
      // The same lock the person's own refresh uses, so the two never run at once.
      const lock = await d.kv.set(`auth:lock:${uid}`, '1', { nx: true, ex: 10 })
      if (!lock) { out.skipped++; return }
      try {
        const r = await d.refresh(c).catch(() => null)
        if (!r?.userToken) { out.failed++; return }
        await saveCircleCreds(d.kv, uid, { ...c, userToken: r.userToken, refreshToken: r.refreshToken ?? c.refreshToken }, { background: true, now: d.now })
        out.refreshed++
      } finally { await d.kv.del(`auth:lock:${uid}`) }
    }))
  }
  return out
}

const circleRefresh = () => {
  const info = circleKeyInfo()
  if (!info) return null
  const client = initiateUserControlledWalletsClient({ apiKey: info.key })
  return async (c: CircleCreds) => {
    if (!c.refreshToken || !c.deviceId) return null
    const r = (await client.refreshUserToken({ userToken: c.userToken, refreshToken: c.refreshToken, deviceId: c.deviceId })).data as { userToken?: string; refreshToken?: string } | undefined
    return r?.userToken ? { userToken: r.userToken, refreshToken: r.refreshToken } : null
  }
}

export async function handleCircleKeepAliveCron(req: Req, res: Res): Promise<unknown> {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ success: false })
  const secret = (process.env.CRON_SECRET ?? '').trim()
  if (!secret) return res.status(503).json({ success: false, error: 'CRON_SECRET is not set' })
  const h = req.headers.authorization
  const got = Buffer.from(String(Array.isArray(h) ? h[0] : h ?? '')), want = Buffer.from(`Bearer ${secret}`)
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ success: false })
  const kv = getRedis()
  if (!kv) return res.status(200).json({ success: true, skipped: 'no storage' })
  const refresh = circleRefresh()
  if (!refresh) return res.status(200).json({ success: true, skipped: 'no Circle key' })
  const result = await runCircleKeepAlive({ kv, now: Date.now(), refresh })
  return res.status(200).json({ success: true, ...result })
}
