/**
 * api/_proxim-watch.ts - tells the owner (NAN BOT) when Proxim changes its public API, docs or prices.
 *
 * Once an hour at most, it reads Proxim's public pages (no key needed, nothing is sent to Proxim except plain GETs):
 *   - the OpenAPI spec         every operation (METHOD path) and the spec's version
 *   - the fee schedule         GET /fees
 *   - the guides               a fingerprint of each page, plus the webhook events listed on the webhooks page
 * It keeps the last snapshot in Redis and sends one message when something differs: new or removed operations, new or removed webhook events,
 * a changed price, or a guide that was edited. The first run only saves the snapshot (nothing to compare with). Never throws.
 */
import crypto from 'crypto'
import { getRedis } from './_redis.js'
import { botSend } from './_nan-bot.js'

export interface ProximSnapshot {
  at: number
  version: string
  ops: string[]
  events: string[]
  /** Fee schedule, flattened to "path = value" lines so a change can be named. */
  fees: Record<string, string>
  /** Fingerprint of each guide page. */
  docs: Record<string, string>
}

const SITE = () => (process.env.PROXIM_SITE_URL ?? 'https://proximfi.xyz').trim().replace(/\/+$/, '')
const GUIDES = ['full.md', 'webhooks.md', 'quickstart.md', 'wallets.md', 'naira.md', 'global.md', 'cards.md', 'checkout.md', 'multichain.md'] as const

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16)

/** Every METHOD path in an OpenAPI document, sorted. */
export function operationsOf(spec: unknown): string[] {
  const paths = spec && typeof spec === 'object' ? (spec as { paths?: Record<string, Record<string, unknown>> }).paths : undefined
  const out: string[] = []
  for (const [p, item] of Object.entries(paths ?? {})) {
    for (const m of Object.keys(item ?? {})) if (/^(get|post|put|patch|delete)$/i.test(m)) out.push(`${m.toUpperCase()} ${p.replace(/^\/api\/v1/, '')}`)
  }
  return out.sort()
}

/** The webhook event names a guide lists (for example `deposit.completed`), sorted. */
export function eventsOf(md: string): string[] {
  const seen = new Set<string>()
  for (const m of md.matchAll(/`((?:deposit|withdrawal|payout|offramp|kyc|kyb|rfi|account|card|checkout|invoice|capital|developer|transfer|bridge)(?:\.[a-z_]+)+)`/g)) seen.add(m[1])
  return [...seen].sort()
}

/** A fee schedule as "path = value" lines (numbers and text only), so a changed price is named exactly. */
export function flattenFees(v: unknown, path = '', out: Record<string, string> = {}): Record<string, string> {
  if (v && typeof v === 'object') {
    if (Array.isArray(v)) v.forEach((x, i) => flattenFees(x, `${path}[${x && typeof x === 'object' && 'id' in x ? String((x as { id: unknown }).id) : i}]`, out))
    else for (const [k, x] of Object.entries(v)) flattenFees(x, path ? `${path}.${k}` : k, out)
  } else if (v !== null && v !== undefined) out[path] = String(v)
  return out
}

/** What changed between two snapshots, as short plain lines. Empty when nothing did. */
export function diffSnapshots(prev: ProximSnapshot, next: ProximSnapshot): string[] {
  const lines: string[] = []
  const list = (title: string, items: string[]) => { if (items.length) lines.push(`${title} (${items.length}): ${items.slice(0, 8).join(', ')}${items.length > 8 ? ', ...' : ''}`) }
  if (prev.version !== next.version) lines.push(`API version: ${prev.version || '?'} -> ${next.version || '?'}`)
  list('New API calls', next.ops.filter(o => !prev.ops.includes(o)))
  list('Removed API calls', prev.ops.filter(o => !next.ops.includes(o)))
  list('New webhook events', next.events.filter(e => !prev.events.includes(e)))
  list('Removed webhook events', prev.events.filter(e => !next.events.includes(e)))
  const priced: string[] = []
  for (const k of new Set([...Object.keys(prev.fees), ...Object.keys(next.fees)])) {
    if (prev.fees[k] !== next.fees[k]) priced.push(`${k}: ${prev.fees[k] ?? 'none'} -> ${next.fees[k] ?? 'none'}`)
  }
  list('Price changes', priced)
  list('Guides edited', Object.keys(next.docs).filter(d => prev.docs[d] !== undefined && prev.docs[d] !== next.docs[d]))
  list('New guides', Object.keys(next.docs).filter(d => prev.docs[d] === undefined))
  return lines
}

async function text(url: string): Promise<string> {
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.text()
}

/** Reads Proxim's public pages into a snapshot. Throws when the spec or the fees cannot be read (a partial snapshot would look like removals). */
export async function takeSnapshot(): Promise<ProximSnapshot> {
  const site = SITE()
  const [specText, feesText, ...pages] = await Promise.all([
    text(`${site}/api/v1/openapi.json`), text(`${site}/api/v1/fees`),
    ...GUIDES.map(g => text(`${site}/developer/docs/${g}`).catch(() => null)),
  ])
  const spec = JSON.parse(specText) as { info?: { version?: unknown } }
  const ops = operationsOf(spec)
  if (!ops.length) throw new Error('the API spec listed no operations')
  const feeJson = JSON.parse(feesText) as { schedule?: unknown }
  const docs: Record<string, string> = {}
  GUIDES.forEach((g, i) => { const p = pages[i]; if (p) docs[g] = sha(p) })
  const webhooks = pages[GUIDES.indexOf('webhooks.md')]
  return { at: Date.now(), version: String(spec.info?.version ?? ''), ops, events: webhooks ? eventsOf(webhooks) : [], fees: flattenFees(feeJson.schedule ?? feeJson), docs }
}

const KEY = 'nanbot:proxim:snapshot'
const LOCK = 'nanbot:proxim:watch'
let lastRun = 0

/**
 * Checks Proxim for changes (at most once an hour across all servers) and tells the owner when there are any. Returns what it did, for tests and the admin.
 * `snap` lets a test supply the snapshot instead of reading the internet.
 */
export async function watchProxim(opts: { snap?: () => Promise<ProximSnapshot>; force?: boolean } = {}): Promise<'skipped' | 'saved' | 'same' | 'changed' | 'failed'> {
  try {
    const kv = getRedis()
    if (!opts.force) {
      if (kv) { if (!(await kv.set(LOCK, '1', { nx: true, ex: 60 * 60 }).catch(() => null))) return 'skipped' }
      else if (Date.now() - lastRun < 60 * 60_000) return 'skipped'
    }
    lastRun = Date.now()
    const next = await (opts.snap ?? takeSnapshot)()
    const raw = kv ? await kv.get(KEY).catch(() => null) : null
    const prev = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) as ProximSnapshot : null
    if (kv) await kv.set(KEY, JSON.stringify(next), { ex: 60 * 60 * 24 * 90 }).catch(() => undefined)
    if (!prev) return 'saved'
    const lines = diffSnapshots(prev, next)
    if (!lines.length) return 'same'
    await botSend('Proxim changed', [...lines, '', `Read: ${SITE()}/developer/docs/full.md`, 'Then run: bun run proxim:check'], { key: `proxim-watch:${sha(lines.join('|'))}` })
    return 'changed'
  } catch (e) {
    console.warn('[proxim-watch] could not check:', e instanceof Error ? e.message : e)
    return 'failed'
  }
}
