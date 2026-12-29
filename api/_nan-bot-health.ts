/**
 * api/_nan-bot-health.ts - NAN BOT's app scan: is NAN reachable, are its partners up, is the network healthy?
 *
 * Every check is a read (no money moves, no PIN, no key printed) with a short timeout, so a scan can never hang or cost anything.
 * `scanApp()` returns the results; `formatScan()` writes them as plain text for Telegram; `scanAndReport()` is what the schedule runs
 * and only speaks up when something is failing or has just recovered.
 */
import { getRedis } from './_redis.js'
import { botSend } from './_nan-bot.js'
import { watchProxim } from './_proxim-watch.js'
import { PROXIM_BASE_URL, proximConfigured, proximEnvironment, proximRequest, ProximError, missingFeatures } from './_proxim.js'
import { ARC_RPC_URLS } from '../src/lib/arc-rpc.js'

export interface Check { name: string; group: 'network' | 'partner' | 'storage' | 'app' | 'config'; ok: boolean; ms: number; detail: string; /** A failure here means people are affected. A non-critical failure is a heads-up. */ critical: boolean }

const siteUrl = () => (process.env.NAN_SITE_URL ?? 'https://nanarc.xyz').trim().replace(/\/+$/, '')

async function timed(name: string, group: Check['group'], critical: boolean, fn: () => Promise<string>, timeoutMs = 6000): Promise<Check> {
  const t0 = Date.now()
  try {
    const detail = await Promise.race([fn(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('no answer in time')), timeoutMs))])
    return { name, group, critical, ok: true, ms: Date.now() - t0, detail }
  } catch (e) {
    const detail = e instanceof ProximError ? `${e.status} ${e.code}` : e instanceof Error ? e.message : String(e)
    return { name, group, critical, ok: false, ms: Date.now() - t0, detail: detail.replace(/\s+/g, ' ').slice(0, 140) }
  }
}

async function ok200(url: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(url, init)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r
}

const ago = (ms: number) => { const m = Math.round(ms / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }

/** The newest block one Arc endpoint reports: its number and how old it is. Throws when the endpoint does not answer properly. */
async function arcHead(url: string): Promise<{ num: number; age: number }> {
  const r = await ok200(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: ['latest', false] }), signal: AbortSignal.timeout(7000) })
  const j = await r.json() as { result?: { number?: string; timestamp?: string } }
  const ts = Number.parseInt(j.result?.timestamp ?? '', 16), num = Number.parseInt(j.result?.number ?? '', 16)
  if (!Number.isFinite(ts) || !Number.isFinite(num)) throw new Error('no block returned')
  return { num, age: Math.max(0, Math.round(Date.now() / 1000 - ts)) }
}

export async function scanApp(): Promise<Check[]> {
  const kv = getRedis()
  const checks = await Promise.all([
    timed('NAN website', 'app', true, async () => { await ok200(siteUrl(), { method: 'GET', redirect: 'follow' }); return 'reachable' }),
    timed('Arc network', 'network', true, async () => {
      // Every listed endpoint is asked; one answering is enough for people to use NAN, the rest are a warning in the detail.
      const heads = await Promise.allSettled(ARC_RPC_URLS.map(arcHead))
      const live = heads.flatMap(h => (h.status === 'fulfilled' ? [h.value] : []))
      if (!live.length) throw new Error(`none of the ${ARC_RPC_URLS.length} network endpoints answered`)
      const best = live.reduce((a, b) => (b.num > a.num ? b : a))
      if (best.age > 180) throw new Error(`newest block is ${best.age}s old (the chain may be stalled)`)
      return `${live.length} of ${ARC_RPC_URLS.length} endpoints answering, block ${best.num}, ${best.age}s old`
    }),
    timed('Circle API', 'network', true, async () => { await ok200('https://api.circle.com/ping'); return 'reachable' }),
    timed('Payment partner (Proxim)', 'partner', true, async () => { await ok200(`${PROXIM_BASE_URL()}/health`); return 'reachable' }),
    timed('Payment partner key', 'partner', true, async () => {
      if (!proximConfigured()) throw new Error('PROXIM_API_KEY is not set')
      const me = await proximRequest<{ environment?: string; compliance?: { tier?: string } }>('/auth/me', { timeoutMs: 6000 })
      // A key missing a feature makes every call that needs it fail for customers, so it is reported as down, with what to switch on.
      const lacking = missingFeatures(me.data)
      if (lacking?.length) throw new Error(`the key is missing: ${lacking.join(', ')}. Switch them on for this key in the Proxim Developer Portal`)
      return `${me.data.environment ?? proximEnvironment()} key accepted${me.data.compliance?.tier ? `, tier ${me.data.compliance.tier}` : ''}`
    }),
    timed('Storage (Redis)', 'storage', true, async () => {
      if (!kv) throw new Error('not configured, accounts and orders cannot be saved')
      const k = `nanbot:ping:${Date.now()}`
      await kv.set(k, '1', { ex: 30 })
      if ((await kv.get(k)) === null) throw new Error('wrote but could not read back')
      await kv.del(k)
      return 'read and write ok'
    }),
    timed('Payment partner webhooks', 'partner', false, async () => {
      if (!kv) return 'cannot tell without storage'
      let last: { receivedAt?: number; event?: string } | null = null
      try { const raw = await kv.lindex('proxim:events', 0) as unknown; last = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) as { receivedAt?: number; event?: string } : null } catch { return 'could not be read' }
      if (!last?.receivedAt) return 'none received yet'
      return `last one ${ago(Date.now() - last.receivedAt)} (${last.event ?? 'event'})`
    }),
  ])
  const has = (...names: string[]) => names.some(n => (process.env[n] ?? '').trim().length > 0)
  const config: Array<[string, boolean, boolean]> = [
    ['Wallet service key (Circle)', has('CIRCLE_DEVELOPER_CONTROLLED_API_KEY', 'CIRCLE_API_KEY'), true],
    ['Email sending (SMTP or Resend)', has('SMTP_USER', 'RESEND_API_KEY'), true],
    ['AI assistant key', has('OPENAI_API_KEY', 'GROQ_API_KEY'), false],
    ['Push notifications keys', has('VAPID_PRIVATE_KEY'), false],
  ]
  for (const [name, present, critical] of config) checks.push({ name, group: 'config', critical, ok: present, ms: 0, detail: present ? 'set' : 'not set' })
  return checks
}

const mark = (c: Check) => (c.ok ? 'OK  ' : c.critical ? 'DOWN' : 'WARN')

/** A readable report. Failures come first. */
export function formatScan(checks: Check[]): string[] {
  const bad = checks.filter(c => !c.ok), good = checks.filter(c => c.ok)
  const head = bad.some(c => c.critical) ? 'Something is not working.' : bad.length ? 'Working, with warnings.' : 'Everything checked is working.'
  const line = (c: Check) => `${mark(c)} ${c.name}${c.ms ? ` (${c.ms} ms)` : ''}: ${c.detail}`
  return [head, '', ...bad.map(line), ...(bad.length && good.length ? [''] : []), ...good.map(line)]
}

/** Network-only view for /network: the checks that depend on outside services, with their speed. */
export const networkChecks = (checks: Check[]): Check[] => checks.filter(c => c.group === 'network' || c.group === 'partner' || c.name === 'NAN website')

/**
 * The scheduled scan. Says nothing while everything is fine. A new failure is reported once; when it clears, a recovery note goes out.
 * `always` sends the full report (used by the daily summary).
 */
export async function scanAndReport(opts: { always?: boolean } = {}): Promise<Check[]> {
  // Proxim's API, webhook events and prices are checked once an hour; the owner is told when any of them changes.
  void watchProxim()
  const checks = await scanApp()
  const kv = getRedis()
  const failing = checks.filter(c => !c.ok).map(c => c.name)
  let previous: string[] = []
  if (kv) { try { const raw = await kv.get('nanbot:health:failing'); previous = Array.isArray(raw) ? raw as string[] : JSON.parse(String(raw ?? '[]')) as string[] } catch { previous = [] } }
  const fresh = checks.filter(c => !c.ok && !previous.includes(c.name))
  const recovered = previous.filter(n => !failing.includes(n))
  if (kv) await kv.set('nanbot:health:failing', JSON.stringify(failing), { ex: 60 * 60 * 24 * 7 }).catch(() => undefined)
  if (opts.always) await botSend('App scan', formatScan(checks), { key: `scan:${Date.now()}` })
  else if (fresh.length) await botSend(fresh.some(c => c.critical) ? 'ALERT not working' : 'Warning', fresh.map(c => `${mark(c)} ${c.name}: ${c.detail}`), { key: `health:${fresh.map(c => c.name).join(',')}`, quietSeconds: 1800 })
  if (!opts.always && recovered.length) await botSend('Recovered', recovered.map(n => `OK   ${n} is working again`), { key: `recovered:${recovered.join(',')}:${Date.now()}` })
  return checks
}
