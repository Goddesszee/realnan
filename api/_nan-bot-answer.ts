/**
 * api/_nan-bot-answer.ts - what NAN BOT says about the whole of NAN: the daily update and the answers to plain questions.
 *
 * A question is matched to what NAN BOT can read (users, cards, money moved, support, errors, network, the payment partner). When it matches
 * none of them and an AI key is set, the question is answered from the same figures and nothing else. Read-only: nothing here moves money,
 * changes a setting or shows a key, a PIN, an email or a full address.
 */
import { getRedis } from './_redis.js'
import { botSend, recentAlerts, signupCounts } from './_nan-bot.js'
import { watchProxim } from './_proxim-watch.js'
import { formatScan, networkChecks, scanApp, scanAndReport } from './_nan-bot-health.js'
import { formatSnapshot, gatherSnapshot, type NanSnapshot } from './_nan-stats.js'
import { proximConfigured, proximEnvironment, proximRequest } from './_proxim.js'

const usd = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const when = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }

export const ABOUT = [
  'NAN (nanarc.xyz) is a mobile-first payments app on Arc, Circle\'s chain where USDC pays the fees.',
  'People sign in with email, Google, a passkey or a browser wallet, and get their own wallet.',
  'They can send and receive USDC and EURC, pay by @name, make invoices and payment links, send payroll and recurring payments, swap and bridge, and use escrow.',
  'Through the payment partner they get a naira account, bank payouts, accounts in other currencies and virtual USD cards.',
  'Your USDC and EURC stay in the person\'s own NAN wallet. The partner only runs bank accounts and cards.',
]

export const HELP = [
  'NAN BOT. Send a command, or just ask me a question in plain words.',
  '/summary  everything at once: users, cards, money, support, errors, health',
  '/users  signups and how many people use NAN',
  '/cards  how many people hold a card',
  '/volume  money moved, today and in total',
  '/support  tickets and feedback',
  '/status  scan the whole app now',
  '/network  network and partner speed and health',
  '/errors  the latest errors and alerts',
  '/money  the latest large money moves',
  '/proxim  payment partner account and mode',
  '/about  what NAN is',
  'Examples: "how many users have cards?", "did anything fail today?", "how much moved today?", "is the network slow?"',
]

const recent = (list: Awaited<ReturnType<typeof recentAlerts>>, within = 86_400_000) => list.filter(a => Date.now() - a.at <= within)

/** Lines for the daily update and /summary. */
export async function buildSummary(): Promise<string[]> {
  const [snap, checks, alerts, large] = await Promise.all([gatherSnapshot(), scanAndReport().catch(() => null), recentAlerts(50, /ALERT|Warning|error/i), recentAlerts(50, /ALARM/i)])
  const lines: string[] = ['NAN update', '']
  lines.push(...formatSnapshot(snap))
  const errors24 = recent(alerts), big24 = recent(large)
  lines.push(`Errors and alerts in the last 24 h: ${errors24.length}.`)
  lines.push(`Large money moves in the last 24 h: ${big24.length}.`)
  if (checks) {
    const bad = checks.filter(c => !c.ok)
    lines.push('', bad.length ? `Health: ${bad.some(c => c.critical) ? 'something is not working' : 'working, with warnings'}.` : 'Health: everything checked is working.', ...bad.map(c => `  ${c.critical ? 'DOWN' : 'WARN'} ${c.name}: ${c.detail}`))
  } else lines.push('', 'Health: the scan could not run.')
  return lines
}

/** Sends the daily update. Returns whether it went out. */
export async function sendDigest(): Promise<boolean> {
  // A host that only runs the daily scan (no always-on server) still learns about Proxim changes once a day.
  await watchProxim()
  return botSend('Daily update', await buildSummary(), { key: `digest:${Date.now()}` })
}

const sentToday = new Set<string>()
/** On a server that keeps running: sends the daily update once a day, at NAN_BOT_DIGEST_HOUR (UTC, default 7). Safe to call often. */
export async function maybeSendDigest(now = new Date()): Promise<boolean> {
  const hour = Number(process.env.NAN_BOT_DIGEST_HOUR ?? 7)
  if (!Number.isFinite(hour) || now.getUTCHours() < hour) return false
  const day = now.toISOString().slice(0, 10)
  const kv = getRedis()
  if (kv) {
    // `nx` makes sure only one server sends it.
    const got = await kv.set(`nanbot:digest:${day}`, '1', { nx: true, ex: 60 * 60 * 36 }).catch(() => null)
    if (!got) return false
  } else {
    if (sentToday.has(day)) return false
    sentToday.add(day)
  }
  return sendDigest()
}

const cardsAnswer = (s: NanSnapshot): string[] => s.cards
  ? [`${s.cards.holders} users hold a card.`, `${s.cards.cards} cards in total: ${s.cards.personalHolders} personal accounts and ${s.cards.businessHolders} business accounts have one.`, `${s.cards.customers} wallets are set up with the payment partner${s.users ? ` out of ${s.users.total} users` : ''}.`, 'Counted from the cards made in NAN (closed cards are removed).']
  : ['I could not read the card count right now.', ...s.gaps.map(g => `Reason: ${g}.`)]

const usersAnswer = async (s: NanSnapshot): Promise<string[]> => {
  const c = await signupCounts()
  return s.users
    ? [`${s.users.total} users in total.`, `New: ${s.users.new24h} in 24 h, ${s.users.new7d} in 7 days. Active: ${s.users.active24h} in 24 h, ${s.users.active7d} in 7 days.`, `Signed in with: ${Object.entries(s.users.byLogin).map(([k, v]) => `${v} ${k}`).join(', ') || 'no data'}.`, `Signups seen by NAN BOT: ${c.today} today, ${c.week} in 7 days.`]
    : [`I could not read the user list right now. Signups seen by NAN BOT: ${c.today} today, ${c.week} in 7 days, ${c.total} in total.`]
}

const volumeAnswer = (s: NanSnapshot): string[] => s.volume
  ? [`Today: ${usd(s.volume.todayVolume)} over ${s.volume.todayTx} payments.`, `In total: ${usd(s.volume.total)} over ${s.volume.txCount} payments (main wallets ${usd(s.volume.main)}, agent wallets ${usd(s.volume.agent)}).`]
  : ['I could not read the money figures right now.']

const supportAnswer = (s: NanSnapshot): string[] => s.support
  ? [`Support: ${s.support.open} open, ${s.support.inProgress} in progress, ${s.support.unread} waiting on a reply, ${s.support.total} in total.`, ...(s.feedback ? [`Feedback: ${s.feedback.total} reviews${s.feedback.total ? `, average ${s.feedback.avgRating} of 5` : ''}.`] : [])]
  : ['I could not read support right now.']

const errorsAnswer = async (): Promise<string[]> => {
  const list = recent(await recentAlerts(30, /ALERT|Warning|error/i), 7 * 86_400_000)
  const day = list.filter(a => Date.now() - a.at <= 86_400_000)
  if (!list.length) return ['No errors or alerts recorded in the last 7 days.']
  return [`${day.length} in the last 24 h, ${list.length} in 7 days. Latest:`, '', ...list.slice(0, 6).flatMap(a => [`${when(a.at)}: ${a.title}`, ...a.lines.slice(0, 2).map(l => `  ${l}`)])]
}

const proximAnswer = async (): Promise<string[]> => {
  if (!proximConfigured()) return ['The payment partner key is not set on this server.']
  try {
    const me = await proximRequest<{ environment?: string; compliance?: { tier?: string } }>('/auth/me', { timeoutMs: 8000 })
    return ['Payment partner:', `Mode: ${me.data.environment ?? proximEnvironment()}`, `Compliance tier: ${me.data.compliance?.tier ?? 'not reported'}`]
  } catch (e) { return [`The payment partner did not answer properly: ${e instanceof Error ? e.message.slice(0, 120) : 'error'}`] }
}

/** Which of the things NAN BOT can read a question is about. Order matters: the specific ones come before "status". */
const INTENTS: Array<{ name: string; re: RegExp }> = [
  { name: 'help', re: /\b(help|commands?|what can you do)\b/i },
  { name: 'about', re: /\b(about nan|what is nan|what does nan|what's nan|explain nan)\b/i },
  { name: 'summary', re: /\b(summary|summarise|summarize|update|updates|everything|overview|report|digest|how is nan|how's nan|how is the app|whats up|what's up|catch me up)\b/i },
  { name: 'cards', re: /\b(cards?|cardholders?)\b/i },
  { name: 'support', re: /\b(support|tickets?|complaints?|feedback|reviews?|ratings?)\b/i },
  { name: 'errors', re: /\b(errors?|problems?|wrong|broken|fail(ed|ing|ures?)?|issues?|alerts?|bug|crash(es|ed)?)\b/i },
  { name: 'network', re: /\b(network|rpc|slow|latency|speed|connection|timeouts?|arc chain)\b/i },
  { name: 'money', re: /\b(large|huge|big|biggest|whale)\b/i },
  { name: 'volume', re: /\b(volume|money|moved|transactions?|payments?|transfers?|revenue|fees?|how much)\b/i },
  { name: 'users', re: /\b(users?|sign ?ups?|signed up|customers?|people|joined|registered|accounts?|active)\b/i },
  { name: 'proxim', re: /\b(proxim|partner|payouts?|naira)\b/i },
  { name: 'status', re: /\b(status|health|working|scan|online|up|down|alive|ok)\b/i },
]
export const intentOf = (text: string): string | null => INTENTS.find(i => i.re.test(text))?.name ?? null

const askAi = async (question: string, facts: string): Promise<string | null> => {
  const system = `You are NAN BOT, the private assistant of the owner of NAN, a payments app. Answer the owner's question using ONLY the DATA below. If the data does not contain the answer, say so in one sentence and name the command that would help. At most 90 words, plain text, no markdown, no emoji. Never ask for or repeat keys, PINs, emails or addresses.\n\nDATA\n${facts}`
  const messages = [{ role: 'system', content: system }, { role: 'user', content: question.slice(0, 500) }]
  const call = async (url: string, key: string, model: string): Promise<string | null> => {
    try {
      const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, messages, max_tokens: 260, temperature: 0.1 }), signal: AbortSignal.timeout(15_000) })
      const d = await r.json() as { choices?: Array<{ message?: { content?: string } }> }
      return d.choices?.[0]?.message?.content?.trim() || null
    } catch { return null }
  }
  return (process.env.OPENAI_API_KEY ? await call('https://api.openai.com/v1/chat/completions', process.env.OPENAI_API_KEY, 'gpt-4o-mini') : null)
    ?? (process.env.GROQ_API_KEY ? await call('https://api.groq.com/openai/v1/chat/completions', process.env.GROQ_API_KEY, 'llama-3.3-70b-versatile') : null)
}

/** The answer to a question in plain words. */
export async function answerQuestion(text: string): Promise<string[]> {
  const intent = intentOf(text)
  switch (intent) {
    case 'help': return HELP
    case 'about': return ABOUT
    case 'summary': return buildSummary()
    case 'cards': return cardsAnswer(await gatherSnapshot())
    case 'users': return usersAnswer(await gatherSnapshot())
    case 'volume': return volumeAnswer(await gatherSnapshot())
    case 'support': return supportAnswer(await gatherSnapshot())
    case 'errors': return errorsAnswer()
    case 'network': return ['Network and partners:', '', ...networkChecks(await scanApp()).map(c => `${c.ok ? 'OK  ' : 'DOWN'} ${c.name}${c.ms ? ` (${c.ms} ms)` : ''}: ${c.detail}`)]
    case 'money': { const list = await recentAlerts(10, /ALARM/i); return list.length ? ['Latest large money moves:', '', ...list.flatMap(a => [`${when(a.at)}: ${a.title}`, ...a.lines.map(l => `  ${l}`)])] : ['No large money moves recorded yet.'] }
    case 'proxim': return proximAnswer()
    case 'status': return formatScan(await scanApp())
    default: {
      const snap = await gatherSnapshot()
      const errs = recent(await recentAlerts(10, /ALERT|Warning|error/i), 86_400_000)
      const facts = [...formatSnapshot(snap), `Errors and alerts in the last 24 h: ${errs.length}.`, ...errs.slice(0, 3).map(a => `Alert ${when(a.at)}: ${a.title}`)].join('\n')
      const ai = await askAi(text, facts)
      return ai ? ai.split('\n') : ['I did not understand that one. Try asking about users, cards, money moved, support, errors or the network, or send /help.']
    }
  }
}
