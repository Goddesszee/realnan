/**
 * api/_nan-bot-chat.ts - NAN BOT answers the owner in Telegram.
 *
 * Telegram calls this address (set once with scripts/nanbot-setup.ts). Two checks come before anything is answered:
 *   1. the request carries Telegram's secret header (derived from the bot token, so only Telegram's own calls pass), and
 *   2. the message comes from the owner's chat (TELEGRAM_CHAT_ID). Anyone else who finds the bot gets no answer at all.
 * Commands only read. Nothing here can move money, change a setting or show a key, a PIN or a full address.
 */
import crypto from 'crypto'
import { botConfigured, botReply, recentAlerts } from './_nan-bot.js'
import { ABOUT, HELP, answerQuestion } from './_nan-bot-answer.js'
import { formatScan, networkChecks, scanApp } from './_nan-bot-health.js'
import { proximConfigured, proximEnvironment, proximRequest } from './_proxim.js'

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim()

/** The secret Telegram sends back in a header on every call. Derived from the bot token, so there is nothing extra to store. */
export const botSecret = (): string => crypto.createHash('sha256').update(`nanbot:${clean(process.env.TELEGRAM_BOT_TOKEN)}`).digest('hex')

export function secretMatches(header: string | undefined): boolean {
  if (!header || !clean(process.env.TELEGRAM_BOT_TOKEN)) return false
  const want = Buffer.from(botSecret()), got = Buffer.from(header)
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

const when = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }

/** What NAN BOT says to one message. Returns null for a message that is not for it. */
export async function answerCommand(text: string): Promise<string[] | null> {
  const cmd = text.trim().split(/\s+/)[0]?.toLowerCase().replace(/@\w+$/, '') ?? ''
  switch (cmd) {
    case '/start': case '/help': return HELP
    case '/about': return ABOUT
    case '/status': return formatScan(await scanApp())
    case '/network': {
      const rows = networkChecks(await scanApp())
      return ['Network and partners:', '', ...rows.map(c => `${c.ok ? 'OK  ' : 'DOWN'} ${c.name}${c.ms ? ` (${c.ms} ms)` : ''}: ${c.detail}`)]
    }
    case '/errors': {
      const list = await recentAlerts(10, /ALERT|Warning|error/i)
      return list.length ? ['Latest errors and alerts:', '', ...list.flatMap(a => [`${when(a.at)}: ${a.title}`, ...a.lines.map(l => `  ${l}`)])] : ['No errors or alerts recorded yet.']
    }
    case '/money': {
      const list = await recentAlerts(10, /ALARM/i)
      return list.length ? ['Latest large money moves:', '', ...list.flatMap(a => [`${when(a.at)}: ${a.title}`, ...a.lines.map(l => `  ${l}`)])] : ['No large money moves recorded yet.']
    }
    case '/summary': case '/report': case '/update': return answerQuestion('summary')
    case '/users': return answerQuestion('users')
    case '/cards': return answerQuestion('cards')
    case '/volume': return answerQuestion('volume')
    case '/support': return answerQuestion('support')
    case '/proxim': {
      if (!proximConfigured()) return ['The payment partner key is not set on this server.']
      try {
        const me = await proximRequest<{ environment?: string; compliance?: { tier?: string } }>('/auth/me', { timeoutMs: 8000 })
        return ['Payment partner:', `Mode: ${me.data.environment ?? proximEnvironment()}`, `Compliance tier: ${me.data.compliance?.tier ?? 'not reported'}`]
      } catch (e) { return [`The payment partner did not answer properly: ${e instanceof Error ? e.message.slice(0, 120) : 'error'}`] }
    }
    // A message that is not a command is a question in plain words.
    default: return cmd.startsWith('/') ? ['I do not know that command. Send /help to see what I can do.'] : answerQuestion(text)
  }
}

interface Req { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown }
interface Res { status: (n: number) => { json: (b: unknown) => unknown } }

/** The address Telegram calls with each message sent to the bot. Always answers 200 to Telegram so it never retries a message. */
export async function handleBotWebhook(req: Req, res: Res): Promise<unknown> {
  if (req.method !== 'POST') return res.status(405).json({ ok: false })
  if (!botConfigured()) return res.status(503).json({ ok: false })
  const h = req.headers['x-telegram-bot-api-secret-token']
  if (!secretMatches(Array.isArray(h) ? h[0] : h)) return res.status(401).json({ ok: false })
  const msg = (req.body as { message?: { chat?: { id?: number | string }; text?: string } } | undefined)?.message
  const owner = clean(process.env.TELEGRAM_CHAT_ID)
  // Anyone but the owner gets silence: the bot's existence is not confirmed to strangers.
  if (!msg?.text || String(msg.chat?.id ?? '') !== owner) return res.status(200).json({ ok: true })
  try {
    const lines = await answerCommand(msg.text)
    if (lines) await botReply(lines)
  } catch (e) {
    await botReply(['Something went wrong while I checked that. Try again in a moment.']).catch(() => false)
    console.warn('[nan-bot] command failed:', e instanceof Error ? e.message : e)
  }
  return res.status(200).json({ ok: true })
}
