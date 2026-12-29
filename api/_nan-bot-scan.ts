/**
 * api/_nan-bot-scan.ts - the scheduled app scan (Vercel Cron, once a day) and its address.
 * Cron calls it with `Authorization: Bearer <CRON_SECRET>`. When CRON_SECRET is set, anything else is refused.
 * The daily run always sends the full report, so a silent day still shows that NAN BOT is alive.
 */
import crypto from 'crypto'
import { scanAndReport } from './_nan-bot-health.js'
import { maybeSendDigest, sendDigest } from './_nan-bot-answer.js'
import { botConfigured } from './_nan-bot.js'

interface Req { method?: string; headers: Record<string, string | string[] | undefined> }
interface Res { status: (n: number) => { json: (b: unknown) => unknown } }

export async function handleBotScan(req: Req, res: Res): Promise<unknown> {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false })
  const secret = (process.env.CRON_SECRET ?? '').trim()
  if (secret) {
    const h = req.headers.authorization
    const got = Buffer.from(String(Array.isArray(h) ? h[0] : h ?? '')), want = Buffer.from(`Bearer ${secret}`)
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ ok: false })
  }
  if (!botConfigured()) return res.status(200).json({ ok: true, skipped: 'bot_not_configured' })
  // The daily run sends the whole update (users, cards, money, support, errors and health), so a silent day still shows NAN BOT is alive.
  const sent = await sendDigest()
  return res.status(200).json({ ok: true, sent })
}

/**
 * On a server that stays running (Railway, local), scan every minute (NAN_BOT_SCAN_SECONDS, at least 30) and speak only when something fails or recovers.
 * NAN_BOT_SCAN=off turns it off, and NAN_BOT_SCAN=on forces it outside production. Does nothing until the bot is set up. The timer never keeps the process alive on its own.
 */
export function startBotSchedule(everyMs = Math.max(30, Number(process.env.NAN_BOT_SCAN_SECONDS) || 60) * 1000): void {
  if (!botConfigured() || process.env.NAN_BOT_SCAN === 'off') return
  // Only a live server scans by itself (a test sandbox would report its own missing settings); NAN_BOT_SCAN=on forces it.
  if (process.env.NODE_ENV !== 'production' && process.env.NAN_BOT_SCAN !== 'on') return
  const run = () => {
    void scanAndReport().catch(e => console.warn('[nan-bot] scan failed:', e instanceof Error ? e.message : e))
    void maybeSendDigest().catch(e => console.warn('[nan-bot] daily update failed:', e instanceof Error ? e.message : e))
  }
  setTimeout(run, 60_000).unref?.()
  setInterval(run, everyMs).unref?.()
}
