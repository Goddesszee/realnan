import { test, expect, beforeEach, afterEach } from 'bun:test'
import { answerCommand, botSecret, handleBotWebhook, secretMatches } from '../api/_nan-bot-chat'
import { formatScan, scanApp } from '../api/_nan-bot-health'
import { alertError, alertLargeMove, alertSignup } from '../api/_nan-bot'
import { handleBotScan } from '../api/_nan-bot-scan'

const realFetch = globalThis.fetch
let tg: string[] = []
let healthy = true
beforeEach(() => {
  tg = []; healthy = true
  process.env.TELEGRAM_BOT_TOKEN = '123:abc'; process.env.TELEGRAM_CHAT_ID = '42'
  delete process.env.PROXIM_API_KEY
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('api.telegram.org')) { tg.push(JSON.parse(String(init?.body)).text); return new Response('{"ok":true}') }
    if (!healthy) throw new Error('network down')
    if (u.includes('rpc')) return new Response(JSON.stringify({ result: { number: '0x10', timestamp: '0x' + Math.floor(Date.now() / 1000).toString(16) } }))
    return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID; delete process.env.CRON_SECRET })

const res = () => { const r = { code: 0, body: undefined as unknown, status(n: number) { r.code = n; return { json: (b: unknown) => { r.body = b } } } }; return r }
const post = (text: string, chat: number | string, secret: string | null = botSecret()) => ({ method: 'POST', headers: secret ? { 'x-telegram-bot-api-secret-token': secret } : {}, body: { message: { chat: { id: chat }, text } } })

test('the secret check accepts only the secret derived from the token', () => {
  expect(secretMatches(botSecret())).toBe(true)
  expect(secretMatches('nope')).toBe(false)
  expect(secretMatches(undefined)).toBe(false)
})

test('a call without the secret is refused, and a stranger gets no answer at all', async () => {
  const a = res(); await handleBotWebhook(post('/status', 42, null), a)
  expect(a.code).toBe(401); expect(tg.length).toBe(0)
  const b = res(); await handleBotWebhook(post('/status', 999), b)
  expect(b.code).toBe(200); expect(tg.length).toBe(0)
})

test('the owner gets an answer to /help and /about', async () => {
  const a = res(); await handleBotWebhook(post('/help', 42), a)
  expect(a.code).toBe(200)
  expect(tg[0]).toContain('NAN BOT')
  expect(tg[0]).toContain('/status')
  const b = res(); await handleBotWebhook(post('/about', '42'), b)
  expect(tg[1]).toContain('nanarc.xyz')
})

test('/status reports what is failing first and never shows a key', async () => {
  healthy = false
  const lines = (await answerCommand('/status'))!
  const text = lines.join('\n')
  expect(lines[0]).toBe('Something is not working.')
  expect(text).toContain('DOWN Arc network')
  expect(text).toContain('DOWN NAN website')
  expect(text).not.toContain('123:abc')
})

test('/status says all is well when every check passes', async () => {
  process.env.CIRCLE_API_KEY = 'x'; process.env.SMTP_USER = 'x'; process.env.OPENAI_API_KEY = 'x'; process.env.VAPID_PRIVATE_KEY = 'x'
  const checks = (await scanApp()).filter(c => c.group !== 'storage' && c.name !== 'Payment partner key')
  expect(checks.filter(c => !c.ok).map(c => c.name)).toEqual([])
  expect(formatScan(checks)[0]).toBe('Everything checked is working.')
  for (const k of ['CIRCLE_API_KEY', 'SMTP_USER', 'OPENAI_API_KEY', 'VAPID_PRIVATE_KEY']) delete process.env[k]
})

test('/errors, /money and /users read what the bot recorded', async () => {
  alertError(`scan-test-${Date.now()}`, 'proxim_timeout', 'slow')
  alertLargeMove('POST /transfers', { userId: -2, amountUsdc: 77_000 + Date.now() % 1000 })
  alertSignup('google', `z${Date.now()}@example.com`)
  await new Promise(r => setTimeout(r, 30))
  expect((await answerCommand('/errors'))!.join('\n')).toContain('proxim_timeout')
  expect((await answerCommand('/money'))!.join('\n')).toContain('ALARM large money move')
  expect((await answerCommand('/users'))!.join('\n')).toMatch(/seen by NAN BOT: [1-9][0-9]* today/)
})

test('unknown commands and plain text get a pointer to /help', async () => {
  expect((await answerCommand('/nope'))![0]).toContain('/help')
  expect((await answerCommand('hello'))![0]).toContain('/help')
})

test('the scheduled scan needs the cron secret when one is set', async () => {
  process.env.CRON_SECRET = 'abc'
  const a = res(); await handleBotScan({ method: 'GET', headers: {} }, a)
  expect(a.code).toBe(401)
  const b = res(); await handleBotScan({ method: 'GET', headers: { authorization: 'Bearer abc' } }, b)
  expect(b.code).toBe(200)
  expect(tg.some(t => t.includes('Daily update'))).toBe(true)
})

test('a question in plain words is answered, and so are /summary and /cards', async () => {
  const q = (await answerCommand('how many users have cards?'))!.join('\n')
  expect(q).toMatch(/card count|hold a card/)
  const sum = (await answerCommand('/summary'))!.join('\n')
  expect(sum).toContain('NAN update')
  expect(sum).toContain('Health:')
  expect((await answerCommand('/cards'))!.join('\n')).toMatch(/card count|hold a card/)
  // Nothing in an answer carries a key, an email or a full address.
  expect(sum).not.toMatch(/0x[0-9a-fA-F]{40}|@[a-z0-9-]+\.[a-z]{2,}/)
})
