/**
 * api/_proxim-sweep-cron.ts - the scheduled run that moves held money to people's wallets (Vercel Cron, reached through /api/misc?route=proxim-sweep).
 * It tries every account whose automatic move did not finish when its deposit arrived. Cron calls it with `Authorization: Bearer <CRON_SECRET>`;
 * when CRON_SECRET is set, anything else is refused.
 */
import crypto from 'crypto'
import { drainSweepQueue } from './_proxim-customer.js'

interface Req { method?: string; headers: Record<string, string | string[] | undefined> }
interface Res { status: (n: number) => { json: (b: unknown) => unknown } }

export async function handleSweepCron(req: Req, res: Res): Promise<unknown> {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ success: false })
  const secret = (process.env.CRON_SECRET ?? '').trim()
  // Fails closed like the other scheduled jobs: with no secret set nobody can start a run.
  if (!secret) return res.status(503).json({ success: false, code: 'cron_not_configured' })
  const h = req.headers.authorization
  const got = Buffer.from(String(Array.isArray(h) ? h[0] : h ?? '')), want = Buffer.from(`Bearer ${secret}`)
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ success: false })
  return res.status(200).json({ success: true, ...(await drainSweepQueue()) })
}
