/**
 * scripts/nanbot-setup.ts - tells Telegram where NAN BOT lives, so the bot can answer /status, /errors and the rest.
 * Run once, after TELEGRAM_BOT_TOKEN is set:   bun run scripts/nanbot-setup.ts https://your-site.com
 * It sends Telegram the address `<site>/api/nanbot` and a secret derived from the bot token. Nothing secret is printed.
 */
import { botSecret } from '../api/_nan-bot-chat'

const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim()
const site = (process.argv[2] ?? process.env.NAN_SITE_URL ?? '').trim().replace(/\/+$/, '')
if (!token) { console.log('TELEGRAM_BOT_TOKEN is not set.'); process.exit(1) }
if (!/^https:\/\/[^/\s]+$/.test(site)) { console.log('Give the live site address, for example: bun run scripts/nanbot-setup.ts https://nanarc.xyz'); process.exit(1) }

const r = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: `${site}/api/nanbot`, secret_token: botSecret(), allowed_updates: ['message'], drop_pending_updates: true }),
})
const j = await r.json() as { ok?: boolean; description?: string }
console.log(j.ok ? `NAN BOT is connected to ${site}/api/nanbot` : `Telegram refused: ${j.description ?? r.status}`)
process.exit(j.ok ? 0 : 1)
