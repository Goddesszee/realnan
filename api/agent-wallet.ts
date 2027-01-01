/**
 * api/agent-wallet.ts — NAN Circle Agent Stack
 *
 * The agent wallet is a Circle user-controlled wallet (UCW) — the user retains
 * custody via 2-of-2 MPC. This is the correct model per Circle's Agent Stack docs.
 *
 * Actions (all POST):
 *   provision          Create user PIN + first wallet (first-time setup)
 *   provision-agent-wallet  Create the separate refId='agent' wallet (returns a PIN challengeId)
 *   status             Get agent wallet address + balance for a userToken
 *   marketplace        Fetch live services from Circle Agent Marketplace
 *   marketplace-search Search Circle Agent Marketplace via Circle CLI
 *   marketplace-inspect Get full details of a service by URL
 *   execute-service    Policy-check + pay + call an external service
 *   policy-read        Read Circle on-chain spending policy (mainnet only)
 *   policy-budget      Read remaining spending budgets (mainnet only)
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { initiateUserControlledWalletsClient, Blockchain } from '@circle-fin/user-controlled-wallets'
import { requireCircleKey } from './_circle-key.js'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { randomUUID } from 'crypto'
import { lookup as dnsLookup } from 'dns/promises'
import { isIP } from 'net'
import { reserveSpend, confirmSpend, cancelSpend, getSpendRecord, getStoredLimits, setStoredLimits, type SpendingPolicy } from './spending-guard.js'
import { getRedis } from './_redis.js'
import { getCaller, limit } from './_caller.js'

// Arc USDC ERC-20 contract address
const ARC_USDC = '0x3600000000000000000000000000000000000000'
// CCTP V2 TokenMessengerV2 on Arc
const ARC_TOKEN_MESSENGER_V2 = '0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d'
const ZERO_BYTES32 = '0x' + '0'.repeat(64)
/** CCTP V2 domains an Agent Wallet may bridge to (not Arc itself). */
const ALLOWED_DEST_DOMAINS = new Set([0, 1, 2, 3, 6, 7, 10])

const execFileAsync = promisify(execFile)

// ── helpers ──────────────────────────────────────────────────────────────────


function ucwClient() {
  const key = requireCircleKey()
  return initiateUserControlledWalletsClient({ apiKey: key })
}

function err(res: VercelResponse, status: number, message: string) {
  return res.status(status).json({ error: message })
}

// ── Circle Agent Marketplace ──────────────────────────────────────────────────

const CIRCLE_BIN = process.env.CIRCLE_CLI_PATH ?? 'circle'

const BLOCKED_CATS = new Set([
  'GAMBLING', 'BETTING', 'PREDICTION_MARKET', 'PREDICTION_MARKETS', 'ADULT',
  'ILLEGAL', 'WEAPONS', 'DRUGS', 'DARK_WEB', 'SCAM', 'FRAUD',
])

const ALLOWED_CATS = new Set([
  'WEB_SEARCH_RESEARCH', 'DATA_ENRICHMENT', 'INFRASTRUCTURE',
  'DEVELOPER_TOOLS', 'DEVELOPER', 'AI_CREATIVE', 'CREATIVE', 'AI',
  'FINANCIAL_ANALYSIS', 'FINANCE', 'COMMUNICATION', 'PRODUCTIVITY',
  'SEARCH', 'RESEARCH', 'ANALYTICS', 'COMPUTE', 'STORAGE', 'OTHER',
])

const CAT_LABELS: Record<string, string> = {
  WEB_SEARCH_RESEARCH: 'Web Search & Research',
  DATA_ENRICHMENT: 'Data Enrichment',
  INFRASTRUCTURE: 'Infrastructure',
  DEVELOPER_TOOLS: 'Developer Tools',
  DEVELOPER: 'Developer Tools',
  AI_CREATIVE: 'AI & Creative',
  CREATIVE: 'AI & Creative',
  AI: 'AI & Creative',
  FINANCIAL_ANALYSIS: 'Financial Analysis',
  FINANCE: 'Financial Analysis',
  COMMUNICATION: 'Communication',
  PRODUCTIVITY: 'Productivity',
  SEARCH: 'Web Search & Research',
  RESEARCH: 'Web Search & Research',
  ANALYTICS: 'Analytics',
  COMPUTE: 'Infrastructure',
  STORAGE: 'Infrastructure',
  TRAVEL_SHOPPING: 'Travel & Shopping',
  MAPS_WEATHER: 'Maps & Weather',
  SOCIAL_INTELLIGENCE: 'Social Data',
  OTHER: 'Other',
}

export interface MarketplaceServiceCard {
  id: string
  provider: string
  provider_website?: string
  provider_docs?: string
  category: string
  category_label: string
  description: string
  endpoint: string
  method: string
  pricing: string
  price_raw?: string
  payment_scheme: string
  payment_address?: string
  payment_network?: string
  tags: string[]
  last_updated?: string
}

interface RawAccepts {
  scheme?: string
  amount?: string | number
  payTo?: string
  network?: string
  asset?: string
}

interface RawProviderMeta {
  name?: string
  website?: string
  docsUrl?: string
  openApiUrl?: string
  description?: string
  category?: string
  tags?: string[]
}

interface RawItem {
  resource?: string
  type?: string
  lastUpdated?: string
  accepts?: RawAccepts[]
  metadata?: {
    provider?: RawProviderMeta
    path?: string
    method?: string
    description?: string
  }
}

function amountToUsdc(amount: string | number): string {
  const n = typeof amount === 'string' ? parseInt(amount, 10) : amount
  if (isNaN(n)) return 'Pricing not provided'
  const usdc = n / 1e6
  if (usdc === 0) return 'Free'
  if (usdc < 0.0001) return '<$0.0001 USDC per request'
  return `$${usdc.toFixed(usdc < 0.01 ? 6 : 4)} USDC per request`
}

function normaliseItem(item: RawItem): MarketplaceServiceCard | null {
  const endpoint = item.resource ?? ''
  if (!endpoint) return null
  const meta = item.metadata ?? {}
  const prov = meta.provider ?? {}
  const category = (prov.category ?? 'OTHER').toUpperCase()
  if (BLOCKED_CATS.has(category)) return null
  if (!ALLOWED_CATS.has(category) && BLOCKED_CATS.has(category)) return null
  const accepts = (item.accepts ?? [])[0]
  const pricing = accepts?.amount !== undefined ? amountToUsdc(accepts.amount) : 'Pricing not provided'
  const provider = prov.name ?? (() => { try { return new URL(endpoint).hostname } catch { return endpoint } })()
  const id = Buffer.from(endpoint).toString('base64').slice(0, 32)
  return {
    id, provider,
    provider_website: prov.website,
    provider_docs: prov.docsUrl ?? prov.openApiUrl,
    category,
    category_label: CAT_LABELS[category] ?? 'Other',
    description: meta.description ?? prov.description ?? 'No description provided.',
    endpoint,
    method: meta.method ?? 'POST',
    pricing,
    price_raw: accepts?.amount !== undefined ? String(accepts.amount) : undefined,
    payment_scheme: item.type === 'http' ? 'x402' : (accepts ? 'x402' : 'free'),
    payment_address: accepts?.payTo,
    payment_network: accepts?.network,
    tags: (prov.tags ?? []).slice(0, 8),
    last_updated: item.lastUpdated,
  }
}

// ── Circle Discovery API (public HTTP, no key, works on Vercel) ───────────────
const DISCOVERY_URL = 'https://api.circle.com/v2/x402/discovery/resources'
const ARC_MAINNET = 'eip155:5042'

async function discoveryFetch(params: Record<string, string>): Promise<RawItem[]> {
  const url = new URL(DISCOVERY_URL)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctrl.signal })
    if (!r.ok) throw new Error(`Discovery API returned ${r.status}`)
    const d = await r.json() as { items?: RawItem[] }
    return Array.isArray(d.items) ? d.items : []
  } finally {
    clearTimeout(timer)
  }
}

/** Cards for the user: safe categories only, one per endpoint, services that accept Arc first. */
function itemsToCards(items: RawItem[]): MarketplaceServiceCard[] {
  const takesArc = (i: RawItem) => (i.accepts ?? []).some(a => a.network === ARC_MAINNET)
  const ordered = [...items].sort((a, b) => Number(takesArc(b)) - Number(takesArc(a)))
  const seen = new Set<string>()
  const cards: MarketplaceServiceCard[] = []
  for (const item of ordered) {
    const c = normaliseItem(item)
    if (!c || seen.has(c.endpoint)) continue
    seen.add(c.endpoint)
    cards.push(c)
  }
  return cards
}

async function discoverySearch(query: string): Promise<MarketplaceServiceCard[]> {
  const base: Record<string, string> = { siwx: 'false', limit: '30' }
  const generic = /^(services?|general|all)$/i.test(query.trim())
  const run = async (q?: string) => itemsToCards(await discoveryFetch(q ? { ...base, query: q } : base))
  let cards = await run(generic ? undefined : query)
  if (cards.length === 0 && !generic) {
    // A long sentence rarely matches; try its longest word.
    const word = query.split(/\s+/).filter(w => w.length > 3).sort((a, b) => b.length - a.length)[0]
    if (word && word !== query) cards = await run(word)
  }
  return cards.slice(0, 12)
}

/** Live search over the public catalog, with the Circle CLI as a backup where it is installed. */
async function marketplaceSearch(query: string): Promise<MarketplaceServiceCard[]> {
  try {
    const cards = await discoverySearch(query)
    if (cards.length > 0) return cards
  } catch { /* try the CLI */ }
  return cliSearch(query)
}

async function cliSearch(query: string): Promise<MarketplaceServiceCard[]> {
  const { stdout } = await execFileAsync(
    CIRCLE_BIN,
    ['services', 'search', query, '--output', 'json'],
    { timeout: 15_000, env: { ...process.env, CIRCLE_ACCEPT_TERMS: '1' } }
  )
  const parsed = JSON.parse(stdout.trim()) as { data?: { items?: RawItem[] } }
  const cards: MarketplaceServiceCard[] = []
  for (const item of parsed.data?.items ?? []) {
    const c = normaliseItem(item)
    if (c) cards.push(c)
  }
  const seen = new Set<string>()
  return cards.filter(c => {
    if (seen.has(c.endpoint)) return false
    seen.add(c.endpoint)
    return true
  })
}

async function cliInspect(url: string): Promise<MarketplaceServiceCard | null> {
  const { stdout } = await execFileAsync(
    CIRCLE_BIN,
    ['services', 'inspect', url, '--output', 'json'],
    { timeout: 15_000, env: { ...process.env, CIRCLE_ACCEPT_TERMS: '1' } }
  )
  type InspectData = {
    status?: string; url?: string; description?: string; method?: string
    provider?: RawProviderMeta; accepts?: RawAccepts[]
  }
  const d = (JSON.parse(stdout.trim()) as { data?: InspectData }).data
  if (!d) return null
  const category = (d.provider?.category ?? 'OTHER').toUpperCase()
  if (BLOCKED_CATS.has(category)) return null
  const accepts = (d.accepts ?? [])[0]
  const pricing = accepts?.amount !== undefined ? amountToUsdc(accepts.amount) : 'Pricing not provided'
  const endpointFinal = d.url ?? url
  const provider = d.provider?.name ?? (() => { try { return new URL(endpointFinal).hostname } catch { return endpointFinal } })()
  return {
    id: Buffer.from(endpointFinal).toString('base64').slice(0, 32),
    provider,
    provider_website: d.provider?.website,
    provider_docs: d.provider?.docsUrl ?? d.provider?.openApiUrl,
    category,
    category_label: CAT_LABELS[category] ?? 'Other',
    description: d.description ?? d.provider?.description ?? 'No description provided.',
    endpoint: endpointFinal,
    method: d.method ?? 'POST',
    pricing,
    price_raw: accepts?.amount !== undefined ? String(accepts.amount) : undefined,
    payment_scheme: 'x402',
    payment_address: accepts?.payTo,
    payment_network: accepts?.network,
    tags: d.provider?.tags ?? [],
  }
}

// Static service fallback (shown when live marketplace is unreachable)
const STATIC_SERVICES = [
  { id: 'perplexity-research', name: 'Perplexity AI Research', category: 'research', price_usdc: 0.002, description: 'Deep research with cited sources', endpoint: 'https://api.perplexity.ai', payment_methods: ['x402', 'usdc'] },
  { id: 'brave-search',        name: 'Brave Search',          category: 'search',   price_usdc: 0,     description: 'Privacy-first web search',     endpoint: 'https://api.search.brave.com', payment_methods: ['free'] },
  { id: 'skyscanner-flights',  name: 'Skyscanner Flights',    category: 'travel',   price_usdc: 0,     description: 'Flight price search',           endpoint: 'https://partners.api.skyscanner.net', payment_methods: ['free'] },
  { id: 'amadeus-hotels',      name: 'Amadeus Hotels',        category: 'travel',   price_usdc: 0,     description: 'Hotel availability search',     endpoint: 'https://test.api.amadeus.com', payment_methods: ['free'] },
  { id: 'coingecko-prices',    name: 'CoinGecko Prices',      category: 'data',     price_usdc: 0,     description: 'Live crypto market data',       endpoint: 'https://api.coingecko.com', payment_methods: ['free'] },
  { id: 'exchangerate-fx',     name: 'Exchange Rate API',     category: 'data',     price_usdc: 0,     description: 'Live forex exchange rates',      endpoint: 'https://v6.exchangerate-api.com', payment_methods: ['free'] },
  { id: 'github-code-search',  name: 'GitHub Search',         category: 'developer',price_usdc: 0,     description: 'Search public repos and code',  endpoint: 'https://api.github.com', payment_methods: ['free'] },
  { id: 'openai-completion',   name: 'OpenAI GPT-4o',         category: 'ai',       price_usdc: 0.001, description: 'General-purpose AI reasoning',  endpoint: 'https://api.openai.com', payment_methods: ['x402', 'usdc'] },
]

/** True for an address that belongs to the public internet (not this machine, a private network, a link-local or a carrier-grade address). */
function isPublicIp(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224)
  }
  if (v === 6) {
    const x = ip.toLowerCase()
    if (x === '::1' || x === '::' || x.startsWith('fe8') || x.startsWith('fe9') || x.startsWith('fea') || x.startsWith('feb') || x.startsWith('fc') || x.startsWith('fd')) return false
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    return mapped ? isPublicIp(mapped[1]) : true
  }
  return false
}

/**
 * True for an https address on a public host. The name is looked up and EVERY address it points to must be public, so a name that
 * resolves to an address inside the network is refused too. Anything else (http, a local or private address, an option-looking value) is refused.
 */
async function isPublicHttps(endpoint: string): Promise<boolean> {
  try {
    const u = new URL(endpoint)
    const h = u.hostname.toLowerCase()
    if (u.protocol !== 'https:' || endpoint.startsWith('-') || u.username || u.password) return false
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false
    if (isIP(h.replace(/^\[|\]$/g, ''))) return isPublicIp(h.replace(/^\[|\]$/g, ''))
    const found = await dnsLookup(h, { all: true })
    return found.length > 0 && found.every(a => isPublicIp(a.address))
  } catch { return false }
}

const ZERO_POLICY: SpendingPolicy = { perTxLimit: 0, dailyLimit: 0, weeklyLimit: 0, monthlyLimit: 0, overallLimit: 0 }

type GuardOutcome = { ok: true; reservationId?: string } | { ok: false; status: number; error: string }

/**
 * The spending limits the owner saved apply to every payment that leaves the Agent Wallet, whichever route made it. The wallet must be
 * on the Circle account that sent the request, so nobody can spend another person's allowance. The reservation counts against the limits
 * at once; it is confirmed after the PIN approval and stops counting by itself if the approval never comes.
 * Fails closed: if the limits cannot be checked, the payment is not started.
 */
async function guardAgentSpend(client: ReturnType<typeof ucwClient>, userToken: string, walletId: string, amount: number, note: string): Promise<GuardOutcome> {
  let wallet: { id?: string; refId?: string } | undefined
  try {
    wallet = (await client.listWallets({ userToken })).data?.wallets?.find(w => w.id === walletId)
  } catch { return { ok: false, status: 401, error: 'Session expired. Please sign in again.' } }
  if (!wallet) return { ok: false, status: 403, error: 'That wallet is not on your account.' }
  // Limits belong to the Agent Wallet. The main wallet is not governed by them.
  if (wallet.refId !== 'agent') return { ok: true }
  try {
    const policy = (await getStoredLimits(walletId)) ?? ZERO_POLICY
    const r = await reserveSpend(walletId, amount, policy, note)
    if (!r.allowed) return { ok: false, status: 403, error: r.reason ?? 'Spending limit reached.' }
    return { ok: true, reservationId: r.reservationId }
  } catch { return { ok: false, status: 503, error: 'We could not check your spending limits, so the payment was not started. Please try again.' } }
}

/** Gives a reservation back when the payment could not be started. */
async function releaseReservation(walletId: string, reservationId: string | undefined): Promise<void> {
  if (reservationId) await cancelSpend(walletId, reservationId).catch(() => undefined)
}

// ── main handler ─────────────────────────────────────────────────────────────

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-token')
  if (req.method === 'OPTIONS') return res.status(204).end()
  // Only the app's own pages (and the server itself) may call this from a browser.
  { const { sameSiteOnly } = await import('./_caller.js'); if (!sameSiteOnly(req, res)) return }

  const body = (req.body ?? {}) as Record<string, string>
  const action = body.action ?? (req.query.action as string)

  // These actions start the Circle command line tool on the server, so they are for signed-in people only, a few at a time.
  if (action === 'marketplace-search' || action === 'marketplace-inspect' || action === 'policy-read' || action === 'policy-budget') {
    const kvCli = getRedis()
    const who = kvCli ? await getCaller(kvCli, req) : null
    if (!who) return err(res, 401, 'Please sign in.')
    if (!(await limit(kvCli, 'agentcli', who.uid, 40, 600))) return err(res, 429, 'Too many requests. Please wait a moment.')
  }

  // ── marketplace — no auth needed ─────────────────────────────────────────
  if (action === 'marketplace') {
    try {
      const cards = itemsToCards(await discoveryFetch({ siwx: 'false', limit: '60' }))
      const services = cards.map(c => {
        const path = (() => { try { return new URL(c.endpoint).pathname.replace(/\/$/, '') } catch { return '' } })()
        const raw = c.price_raw !== undefined ? parseInt(c.price_raw, 10) : 0
        return {
          id: c.id,
          name: path && path !== '/' ? `${c.provider} ${path}` : c.provider,
          category: c.category_label,
          price_usdc: Number.isFinite(raw) ? raw / 1e6 : 0,
          description: c.description,
          endpoint: c.endpoint,
          payment_methods: ['x402'],
          payment_address: c.payment_address,
        }
      })
      if (services.length > 0) return res.status(200).json({ services, source: 'live' })
    } catch { /* fall through to the built-in list */ }
    return res.status(200).json({ source: 'static', services: STATIC_SERVICES })
  }

  // ── marketplace-search — Circle CLI ──────────────────────────────────────
  if (action === 'marketplace-search') {
    const { query } = body
    if (!query?.trim()) return err(res, 400, 'query required')
    const safe = query.replace(/[^\w\s\-.,&]/g, '').slice(0, 100).trim()
    if (!safe) return err(res, 400, 'query contains no valid characters')
    try {
      const services = await marketplaceSearch(safe)
      return res.status(200).json({ ok: true, source: 'circle_marketplace', query: safe, count: services.length, services })
    } catch {
      return res.status(200).json({ ok: false, error: 'Circle Marketplace unreachable. Please try again.', services: [] })
    }
  }

  // ── marketplace-inspect — full service details ────────────────────────────
  if (action === 'marketplace-inspect') {
    const { endpoint } = body
    if (!endpoint) return err(res, 400, 'endpoint URL required')
    // Only public https addresses: the command line tool fetches this on the server, so an address pointing inside the network, or one that looks like an option, is refused.
    if (!(await isPublicHttps(endpoint))) return err(res, 400, 'endpoint must be a public https URL')
    try {
      const service = await cliInspect(endpoint)
      if (!service) return res.status(200).json({ ok: false, error: 'Service not found or restricted.' })
      return res.status(200).json({ ok: true, source: 'circle_marketplace', service })
    } catch (e) {
      return res.status(200).json({ ok: false, error: `Could not inspect service: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  // ── policy-read — Circle on-chain spending policy (mainnet only) ──────────
  if (action === 'policy-read') {
    const { address, chain } = body
    if (!address || !chain) return err(res, 400, 'address and chain required')
    if (!/^0x[0-9a-fA-F]{40}$/.test(address) || !/^[A-Za-z0-9_-]{2,30}$/.test(chain)) return err(res, 400, 'address or chain is not valid')
    if (/testnet|sepolia|amoy|fuji|devnet/i.test(chain)) {
      return res.status(200).json({
        mainnet_only: true,
        message: 'Circle on-chain spending policies require a mainnet agent wallet.',
        chain,
      })
    }
    try {
      const { stdout } = await execFileAsync(
        CIRCLE_BIN,
        ['wallet', 'limit', '--address', address, '--chain', chain.toUpperCase(), '--output', 'json'],
        { timeout: 12000 }
      )
      let parsed: unknown
      try { parsed = JSON.parse(stdout.trim()) } catch { parsed = { raw: stdout.trim() } }
      return res.status(200).json({ ok: true, policy: parsed, chain, address })
    } catch (e) {
      return res.status(200).json({ ok: false, cli_error: e instanceof Error ? e.message : String(e), chain, address })
    }
  }

  // ── policy-budget — remaining spending budgets (mainnet only) ─────────────
  if (action === 'policy-budget') {
    const { address, chain } = body
    if (!address) return err(res, 400, 'address required')
    if (!/^0x[0-9a-fA-F]{40}$/.test(address) || (chain && !/^[A-Za-z0-9_-]{2,30}$/.test(chain))) return err(res, 400, 'address or chain is not valid')
    if (/testnet|sepolia|amoy|fuji|devnet/i.test(chain ?? '')) {
      return res.status(200).json({ mainnet_only: true, message: 'Circle spending budgets require a mainnet agent wallet.', chain })
    }
    try {
      const { stdout } = await execFileAsync(
        CIRCLE_BIN,
        ['wallet', 'limit', 'budget', '--address', address, '--output', 'json'],
        { timeout: 12000 }
      )
      let parsed: unknown
      try { parsed = JSON.parse(stdout.trim()) } catch { parsed = { raw: stdout.trim() } }
      return res.status(200).json({ ok: true, budget: parsed })
    } catch (e) {
      return res.status(200).json({ ok: false, cli_error: e instanceof Error ? e.message : String(e) })
    }
  }

  // ── from here, all actions require a valid Circle API key ─────────────────
  let client: ReturnType<typeof ucwClient>
  try {
    client = ucwClient()
  } catch {
    return res.status(503).json({
      error: 'Circle API key not configured. Add CIRCLE_API_KEY to Vercel environment variables.',
      setup_required: true,
    })
  }

  // ── provision — create user PIN + a dedicated agent wallet ──────────────
  // The agent wallet is a SECOND Arc wallet (refId='agent') separate from the
  // user's main NAN wallet. Both are under the same Circle user identity but
  // have different addresses, so the agent can never spend from the main balance.
  //
  // Flow:
  //   1. createUserPinWithWallets  — initialises the user + creates wallet #1 (main)
  //      If the user is already initialised (code 155106) skip straight to step 2.
  //   2. After the PIN challenge is accepted (frontend calls back on onComplete),
  //      the frontend calls action=provision-agent-wallet with the userToken.
  //   3. createWallet with refId='agent' returns a PIN challenge; once approved it creates
  //      wallet #2 — the agent wallet. If it already exists we return it directly.
  if (action === 'provision') {
    const { userToken } = body
    if (!userToken) return err(res, 400, 'userToken required')
    try {
      const response = await client.createUserPinWithWallets({
        userToken,
        blockchains: [Blockchain.Arc],
        accountType: 'SCA',
      })
      const challengeId = response.data?.challengeId
      if (!challengeId) throw new Error('No challengeId returned from Circle')
      return res.status(200).json({ ok: true, challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      // 155106 = user already initialized — not an error; proceed to agent wallet creation
      if (code === 155106) return res.status(200).json({ ok: true, alreadyInitialized: true })
      return err(res, 500, e instanceof Error ? e.message : 'Provisioning failed')
    }
  }

  // ── limits-get / limits-set: the owner's spending limits, saved on the server ──
  // The Circle user token proves who is asking, and the limits belong to that
  // user's own agent wallet, so nobody can read or change another wallet's limits.
  if (action === 'limits-get' || action === 'limits-set') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    if (!userToken) return err(res, 400, 'userToken required')
    let agentWalletId = ''
    try {
      const wl = await client.listWallets({ userToken })
      agentWalletId = (wl.data?.wallets ?? []).find(w => w.refId === 'agent')?.id ?? ''
    } catch {
      return err(res, 401, 'Session expired. Please sign in again.')
    }
    if (!agentWalletId) return err(res, 404, 'No agent wallet found')
    try {
      if (action === 'limits-get') {
        const limits = await getStoredLimits(agentWalletId)
        return res.status(200).json({ ok: true, limits })
      }
      const saved = await setStoredLimits(agentWalletId, {
        perTxLimit: Number(body.perTxLimit), dailyLimit: Number(body.dailyLimit),
        weeklyLimit: Number(body.weeklyLimit), monthlyLimit: Number(body.monthlyLimit),
      })
      return res.status(200).json({ ok: true, limits: saved })
    } catch (e) {
      return err(res, 503, e instanceof Error && e.message === 'storage_not_configured' ? 'Storage is not configured' : 'Could not save limits')
    }
  }

  // ── provision-agent-wallet — create the dedicated agent wallet ────────────
  // Called by the frontend after the user is initialised (PIN set). Circle's
  // user-controlled SDK has createWallet (singular): it does NOT create the wallet
  // immediately, it returns a challengeId the user approves with their PIN. A second
  // wallet on the same chain is derived at the next index, so it gets its OWN address.
  // The wallet is tagged refId='agent' so it is never confused with the main wallet.
  if (action === 'provision-agent-wallet') {
    const { userToken } = body
    if (!userToken) return err(res, 400, 'userToken required')
    try {
      const existing = await client.listWallets({ userToken })
      const agentWallet = (existing.data?.wallets ?? []).find(w => w.refId === 'agent')
      if (agentWallet) {
        return res.status(200).json({ ok: true, walletId: agentWallet.id, address: agentWallet.address, alreadyExisted: true })
      }
      const response = await client.createWallet({
        userToken,
        blockchains: [Blockchain.Arc],
        accountType: 'SCA',
        metadata: [{ name: 'Nαn Agent Wallet', refId: 'agent' }],
        idempotencyKey: randomUUID(),
      })
      const challengeId = response.data?.challengeId
      if (!challengeId) throw new Error('Agent wallet creation returned no challenge')
      return res.status(200).json({ ok: true, challengeId })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Agent wallet creation failed')
    }
  }

  // ── status — get agent wallet address + balance ───────────────────────────
  if (action === 'status') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    if (!userToken) return res.status(200).json({ provisioned: false })
    try {
      const response = await client.listWallets({ userToken })
      const wallets = response.data?.wallets ?? []
      // ONLY the wallet tagged refId='agent' counts. Never fall back to the main
      // wallet: that is what made the agent wallet show the main wallet's address.
      const wallet = wallets.find(w => w.refId === 'agent')
      if (!wallet) return res.status(200).json({ provisioned: false, needsAgentWallet: true })

      let balance_usdc = '0'
      try {
        const balRes = await client.getWalletTokenBalance({ walletId: wallet.id, userToken })
        const usdc = (balRes.data?.tokenBalances ?? []).find(b => b.token?.symbol === 'USDC')
        balance_usdc = usdc?.amount ?? '0'
      } catch { /* leave as 0 */ }

      return res.status(200).json({
        provisioned: true,
        walletId:    wallet.id,
        address:     wallet.address,
        balance_usdc,
        blockchain:  wallet.blockchain ?? 'ARC',
        accountType: wallet.accountType ?? 'SCA',
        custodyType: wallet.custodyType ?? 'ENDUSER',
        createDate:  wallet.createDate ?? null,
        walletState: wallet.state ?? 'LIVE',
      })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Status check failed')
    }
  }

  // ── execute-service — policy-check, pay via x402/UCW, call service ────────
  if (action === 'execute-service') {
    const {
      endpoint: svcEndpoint, service_id, query: svcQuery,
      userToken: bodyToken,
      dailyLimit, perServiceLimit,
      requireApproval, requireApprovalAbove,
    } = body
    const userToken = (req.headers['x-user-token'] as string) ?? bodyToken
    if (!svcEndpoint && !service_id) return err(res, 400, 'endpoint or service_id required')
    if (!svcQuery?.trim()) return err(res, 400, 'query required')

    // Step 1: authoritative service metadata
    let serviceCard: MarketplaceServiceCard | null = null
    if (svcEndpoint && (await isPublicHttps(svcEndpoint))) {
      try { serviceCard = await cliInspect(svcEndpoint) } catch { /* ignore */ }
    }

    // Step 2: real agent wallet balance
    let realBalance = 0
    if (userToken) {
      try {
        const walletList = await client.listWallets({ userToken })
        const aw = (walletList.data?.wallets ?? []).find(w => w.refId === 'agent')
        if (aw) {
          const balRes = await client.getWalletTokenBalance({ walletId: aw.id, userToken })
          const usdcBal = (balRes.data?.tokenBalances ?? []).find(b => b.token?.symbol === 'USDC')
          realBalance = parseFloat(usdcBal?.amount ?? '0')
        }
      } catch { /* leave at 0 */ }
    }

    // Step 3: resolve cost
    const STATIC_COSTS: Record<string, number> = {
      'perplexity-research': 0.002,
      'openai-completion': 0.001,
    }
    let cost_usdc = 0
    if (serviceCard?.price_raw) cost_usdc = parseInt(serviceCard.price_raw, 10) / 1e6
    if (service_id && STATIC_COSTS[service_id]) cost_usdc = cost_usdc || STATIC_COSTS[service_id]

    // Step 4: server-side spending guard (authoritative, Redis-backed)
    const dLimit   = parseFloat(dailyLimit  ?? '0') || 20
    const perSvc   = parseFloat(perServiceLimit ?? '0') || 5
    const reqAbove = parseFloat(requireApprovalAbove ?? '5') || 5
    const reqApproval = requireApproval === 'true' || requireApproval === '1'

    if (cost_usdc > 0 && realBalance < cost_usdc)
      return res.status(200).json({ ok: false, blocked: true, reason: `Agent Wallet balance (${realBalance.toFixed(6)} USDC) is below service cost (${cost_usdc.toFixed(4)} USDC).`, cost_usdc, real_balance: realBalance.toFixed(6) })
    if (cost_usdc > perSvc && perSvc > 0)
      return res.status(200).json({ ok: false, blocked: true, reason: `Service costs ${cost_usdc.toFixed(4)} USDC which exceeds per-service limit of ${perSvc} USDC.`, cost_usdc, real_balance: realBalance.toFixed(6) })

    // Authoritative guard via Redis spending ledger
    let reservationId: string | undefined
    if (cost_usdc > 0) {
      let agentWalletId = ''
      if (userToken) {
        try {
          const wList = await client.listWallets({ userToken })
          const aw = (wList.data?.wallets ?? []).find(w => w.refId === 'agent')
          agentWalletId = aw?.id ?? ''
        } catch { /* ignore */ }
      }
      if (agentWalletId) {
        const policy: SpendingPolicy = {
          perTxLimit:   perSvc > 0 ? perSvc : 0,
          dailyLimit:   dLimit,
          weeklyLimit:  0,
          monthlyLimit: 0,
          overallLimit: 0,
        }
        const guardResult = await reserveSpend(agentWalletId, cost_usdc, policy, `${service_id ?? 'service'} call`)
        if (!guardResult.allowed) {
          return res.status(200).json({ ok: false, blocked: true, reason: guardResult.reason, cost_usdc, real_balance: realBalance.toFixed(6), spending: guardResult.spent })
        }
        reservationId = guardResult.reservationId
      }
    }

    // Step 5: confirmation gate
    const confirmed = body.confirmed === 'true' || body.confirmed === '1'
    if ((reqApproval || cost_usdc > reqAbove) && !confirmed && cost_usdc > 0) {
      // Release reservation since we're not executing yet
      if (reservationId) {
        let agentWalletId = ''
        try {
          const wList = await client.listWallets({ userToken })
          const aw = (wList.data?.wallets ?? []).find(w => w.refId === 'agent')
          agentWalletId = aw?.id ?? ''
        } catch { /* ignore */ }
        if (agentWalletId) await cancelSpend(agentWalletId, reservationId)
      }
      return res.status(200).json({
        ok: true,
        awaiting_confirmation: true,
        cost_usdc, real_balance: realBalance.toFixed(6), service: serviceCard,
        message: `Ready to use ${serviceCard?.provider ?? service_id ?? 'service'} for ${cost_usdc.toFixed(4)} USDC. Confirm to proceed.`,
      })
    }

    // Step 6: call agent-execute
    const host = req.headers.host ?? 'localhost:3001'
    const proto = host.includes('localhost') ? 'http' : 'https'
    const baseUrl = `${proto}://${host}`
    let executeResult: string | null = null
    let executeError: string | null = null
    const nanopayment: { paid: boolean; txId?: string; amount_usdc?: number } = { paid: false }

    try {
      const execRes = await fetch(`${baseUrl}/api/agent-execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service_id: service_id ?? serviceCard?.id ?? 'brave-search', query: svcQuery, params: {} }),
        signal: AbortSignal.timeout(30_000),
      })
      if (execRes.ok) {
        const d = await execRes.json() as { result?: string; error?: string; nanopayment?: typeof nanopayment }
        executeResult = d.result ?? null
        if (d.error && !d.result) executeError = d.error
        if (d.nanopayment) Object.assign(nanopayment, d.nanopayment)
      } else {
        executeError = `Service returned HTTP ${execRes.status}`
      }
    } catch (e) {
      executeError = e instanceof Error ? e.message : 'Service call failed'
    }

    // Confirm or cancel the spending reservation
    if (reservationId) {
      let agentWalletId2 = ''
      try {
        const wList2 = await client.listWallets({ userToken })
        const aw2 = (wList2.data?.wallets ?? []).find(w => w.refId === 'agent')
        agentWalletId2 = aw2?.id ?? ''
      } catch { /* ignore */ }
      if (agentWalletId2) {
        if (!executeError || executeResult) {
          await confirmSpend(agentWalletId2, reservationId, nanopayment.txId ?? `svc-${Date.now().toString(36)}`)
        } else {
          await cancelSpend(agentWalletId2, reservationId)
        }
      }
    }

    // Path B returned a challengeId — surface it so the frontend can open the PIN popup
    const awaitingMatch = nanopayment.skipped_reason?.match(/^awaiting_user_action:(.+)$/)
    if (awaitingMatch) {
      return res.status(200).json({
        ok: true,
        awaiting_user_action: true,
        challengeId: awaitingMatch[1],
        cost_usdc,
        real_balance: realBalance.toFixed(6),
        service: serviceCard,
        message: `Payment of ${cost_usdc.toFixed(4)} USDC requires your approval. Open the PIN popup to confirm.`,
      })
    }

    if (executeError && !executeResult) {
      return res.status(200).json({ ok: false, execute_error: true, reason: executeError, cost_usdc, service: serviceCard, nanopayment })
    }

    return res.status(200).json({
      ok: true,
      executed: true,
      result: executeResult,
      cost_usdc,
      real_balance: realBalance.toFixed(6),
      tx_ref: `nan-svc-${Date.now().toString(36)}`,
      service: serviceCard,
      nanopayment,
    })
  }

  // ── send — UCW createTransaction → challengeId for SDK execute ───────────
  if (action === 'send') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    const { to, amount: sendAmount, walletId } = body
    if (!userToken) return err(res, 401, 'userToken required')
    if (!to || !sendAmount || !walletId) return err(res, 400, 'to, amount, and walletId required')
    const parsed = parseFloat(sendAmount)
    if (!parsed || parsed <= 0) return err(res, 400, 'amount must be greater than 0')
    if (!/^0x[0-9a-fA-F]{40}$/.test(to)) return err(res, 400, 'Invalid recipient address')
    let sendReservation: string | undefined
    try {
      const guard = await guardAgentSpend(client, userToken, walletId, parsed, `Send to ${to.slice(0, 10)}…`)
      if (!guard.ok) return err(res, guard.status, guard.error)
      sendReservation = guard.reservationId
      // Balance pre-check: surface a clear error rather than letting Circle reject
      const balRes = await client.getWalletTokenBalance({ walletId, userToken })
      const usdcBal = (balRes.data?.tokenBalances ?? []).find(b => b.token?.symbol === 'USDC')
      const available = parseFloat(usdcBal?.amount ?? '0')
      if (available < parsed) {
        await releaseReservation(walletId, sendReservation)
        return res.status(200).json({ error: `Insufficient balance: ${available.toFixed(4)} USDC available, ${sendAmount} requested.` })
      }
      const response = await client.createTransaction({
        userToken,
        walletId,
        amounts: [sendAmount],
        destinationAddress: to,
        tokenAddress: ARC_USDC,
        blockchain: Blockchain.Arc,
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
        idempotencyKey: randomUUID(),
      })
      const challengeId = response.data?.challengeId
      if (!challengeId) throw new Error('No challengeId returned from Circle')
      return res.status(200).json({ ok: true, challengeId, reservationId: sendReservation })
    } catch (e) {
      await releaseReservation(walletId, sendReservation)
      return err(res, 500, e instanceof Error ? e.message : 'Send failed')
    }
  }

  // ── swap-quote — LiFi quote (Arc has no DEX; honest not-available) ─
  if (action === 'swap-quote') {
    const { fromToken: ft, toToken: tt, amount: swapAmt } = body
    if (!ft || !tt || !swapAmt) return err(res, 400, 'fromToken, toToken, amount required')
    // Arc has no live DEX liquidity — swap is not available for UCW agent wallets on this chain.
    // Return a clear, honest message instead of a fake quote.
    return res.status(200).json({
      ok: false,
      not_available: true,
      error: `Token swaps are not available for agent wallets on Arc. No DEX has live liquidity on this network. Use Bridge to move USDC to another chain where swaps are supported.`,
    })
  }

  // ── swap — not available on Arc ───────────────────────────────────
  if (action === 'swap') {
    return res.status(200).json({
      ok: false,
      not_available: true,
      error: 'Token swaps are not available for agent wallets on Arc. Use Bridge to move USDC cross-chain.',
    })
  }

  // ── bridge — UCW createUserTransactionContractExecutionChallenge (CCTP V2) ─
  // Step 1: USDC approve → challengeId for user to sign via PIN
  // Step 2 (separate call action='bridge-burn'): depositForBurn → challengeId
  // This matches the Circle UCW pattern: each on-chain tx needs a challengeId executed by the SDK.
  if (action === 'bridge' || action === 'bridge-approve') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    const { amount: bridgeAmt, walletId, toChain, destinationDomain, recipientAddress } = body
    if (!userToken) return err(res, 401, 'userToken required')
    if (!bridgeAmt || !walletId) return err(res, 400, 'amount and walletId required')
    const amountMicro = Math.floor(parseFloat(bridgeAmt) * 1e6).toString()

    // CCTP V2 destination domains
    const DEST_DOMAINS: Record<string, number> = {
      'ETH': 0, 'ETHEREUM': 0, 'AVAX': 1, 'AVALANCHE': 1,
      'OP': 2, 'OPTIMISM': 2, 'ARB': 3, 'ARBITRUM': 3,
      'BASE': 6, 'MATIC': 7, 'POLYGON': 7, 'ARC': 26, 'UNI': 10, 'UNICHAIN': 10,
    }
    const destDomain = destinationDomain
      ? parseInt(destinationDomain, 10)
      : DEST_DOMAINS[(toChain ?? '').toUpperCase()]
    if (destDomain === undefined || !ALLOWED_DEST_DOMAINS.has(destDomain)) return err(res, 400, 'Choose a supported destination chain.')
    if (recipientAddress !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(String(recipientAddress))) return err(res, 400, 'recipientAddress is not a valid address.')

    // Resolve agent wallet address
    let agentAddress: string | undefined
    let resolvedWalletId = walletId
    try {
      const wallets = await client.listWallets({ userToken })
      const aw = wallets.data?.wallets?.find(w => w.id === walletId)
      agentAddress = aw?.address
      if (aw) resolvedWalletId = aw.id
    } catch { /* leave undefined */ }
    if (!agentAddress) return err(res, 400, 'Agent wallet address not found')

    const recipient = recipientAddress ?? agentAddress
    // Pad recipient address to bytes32 for CCTP
    const recipientBytes32 = '0x' + '0'.repeat(24) + recipient.replace('0x', '')

    // The amount leaves the Agent Wallet, so the saved limits apply here too. The burn step must present this reservation.
    const bridgeAmountNum = parseFloat(bridgeAmt)
    if (!Number.isFinite(bridgeAmountNum) || bridgeAmountNum <= 0) return err(res, 400, 'amount must be greater than 0')
    const bridgeGuard = await guardAgentSpend(client, userToken, resolvedWalletId, bridgeAmountNum, `Bridge to domain ${destDomain}`)
    if (!bridgeGuard.ok) return err(res, bridgeGuard.status, bridgeGuard.error)

    // Step 1: approve TokenMessengerV2 to spend USDC
    // ABI: approve(address spender, uint256 amount) → bool
    try {
      const approveRes = await client.createUserTransactionContractExecutionChallenge({
        userToken,
        walletId: resolvedWalletId,
        contractAddress: ARC_USDC,
        abiFunctionSignature: 'approve(address,uint256)',
        abiParameters: [ARC_TOKEN_MESSENGER_V2, amountMicro],
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
        idempotencyKey: randomUUID(),
      })
      const challengeId = approveRes.data?.challengeId
      if (!challengeId) throw new Error('No challengeId from approve')
      return res.status(200).json({
        ok: true,
        step: 'approve',
        challengeId,
        reservationId: bridgeGuard.reservationId,
        // Pass through params needed for the burn step
        burnParams: { walletId: resolvedWalletId, amountMicro, destDomain, recipientBytes32, reservationId: bridgeGuard.reservationId },
      })
    } catch (e) {
      await releaseReservation(resolvedWalletId, bridgeGuard.reservationId)
      return err(res, 500, e instanceof Error ? e.message : 'Bridge approve failed')
    }
  }

  // ── bridge-burn — UCW depositForBurn after approve is signed ─────────────
  if (action === 'bridge-burn') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    const { walletId, amountMicro, destDomain, recipientBytes32, reservationId: burnReservation } = body
    if (!userToken) return err(res, 401, 'userToken required')
    if (!walletId || !amountMicro || destDomain === undefined || !recipientBytes32) {
      return err(res, 400, 'walletId, amountMicro, destDomain, recipientBytes32 required')
    }
    if (!ALLOWED_DEST_DOMAINS.has(Number(destDomain))) return err(res, 400, 'That destination chain is not supported.')
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(recipientBytes32)) || !/^\d{1,15}$/.test(String(amountMicro))) return err(res, 400, 'Invalid recipient or amount.')
    try {
      // The burn moves the money, so it must match a reservation made at the approve step (and so passed the saved limits).
      // An Agent Wallet burn with no matching reservation is refused. The main wallet is not governed by these limits.
      const mine = (await client.listWallets({ userToken })).data?.wallets?.find(w => w.id === walletId)
      if (!mine) return err(res, 403, 'That wallet is not on your account.')
      if (mine.refId === 'agent') {
        const held = burnReservation ? await getSpendRecord(walletId, String(burnReservation)) : null
        const microNeeded = Number(amountMicro) / 1e6
        if (!held || held.status === 'cancelled' || Math.abs(held.amount - microNeeded) > 0.000001) return err(res, 403, 'This bridge was not approved against your spending limits. Please start it again.')
        // One reservation pays for one burn.
        const kvBurn = getRedis()
        if (kvBurn && !(await kvBurn.set(`burnuse:${String(burnReservation)}`, '1', { nx: true, ex: 3600 }))) return err(res, 409, 'This bridge was already started. Please start a new one.')
      }
      // CCTP V2 depositForBurn(amount, destinationDomain, mintRecipient, burnToken, destinationCaller, maxFee, minFinalityThreshold), the same call PaywellEscrow makes
      const burnRes = await client.createUserTransactionContractExecutionChallenge({
        userToken,
        walletId,
        contractAddress: ARC_TOKEN_MESSENGER_V2,
        abiFunctionSignature: 'depositForBurn(uint256,uint32,bytes32,address,bytes32,uint256,uint32)',
        // destinationCaller 0 = anyone may mint, maxFee 0 and threshold 2000 = a standard (fully finalized) transfer.
        abiParameters: [String(amountMicro), Number(destDomain), recipientBytes32, ARC_USDC, ZERO_BYTES32, '0', 2000],
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
        idempotencyKey: randomUUID(),
      })
      const challengeId = burnRes.data?.challengeId
      if (!challengeId) throw new Error('No challengeId from depositForBurn')
      return res.status(200).json({ ok: true, step: 'burn', challengeId })
    } catch (e) {
      if (burnReservation) await getRedis()?.del(`burnuse:${String(burnReservation)}`).catch(() => 0)
      return err(res, 500, e instanceof Error ? e.message : 'Bridge burn failed')
    }
  }

  // ── spend — nanopayment Path B fallback: direct USDC transfer from agent wallet ─
  // Called by api/agent-execute.ts when x402 handshake fails and the service has a payment_address.
  if (action === 'spend') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    const { toAddress: spendTo, amount: spendAmount, walletId: spendWalletId, note: spendNote } = body
    if (!userToken) return err(res, 401, 'userToken required')
    if (!spendTo || !spendAmount) return err(res, 400, 'toAddress and amount required')
    const parsedSpend = parseFloat(spendAmount)
    if (!parsedSpend || parsedSpend <= 0) return err(res, 400, 'amount must be greater than 0')
    if (!/^0x[0-9a-fA-F]{40}$/.test(spendTo)) return err(res, 400, 'Invalid payment address')
    let spendReservation: string | undefined
    let spendWalletForRelease = ''
    try {
      // Resolve walletId if not provided
      let resolvedSpendWalletId = spendWalletId
      if (!resolvedSpendWalletId) {
        const walletList = await client.listWallets({ userToken })
        const aw = walletList.data?.wallets?.find(w => w.refId === 'agent')
        if (!aw) return err(res, 404, 'Agent wallet not found for userToken')
        resolvedSpendWalletId = aw.id
      }
      spendWalletForRelease = resolvedSpendWalletId
      // The saved spending limits apply to every payment from the Agent Wallet, and the wallet must be on this account.
      const spendGuard = await guardAgentSpend(client, userToken, resolvedSpendWalletId, parsedSpend, spendNote ?? `Payment to ${spendTo.slice(0, 10)}…`)
      if (!spendGuard.ok) return err(res, spendGuard.status, spendGuard.error)
      spendReservation = spendGuard.reservationId
      // Balance pre-check
      const balRes = await client.getWalletTokenBalance({ walletId: resolvedSpendWalletId, userToken })
      const usdcBal = (balRes.data?.tokenBalances ?? []).find(b => b.token?.symbol === 'USDC')
      const available = parseFloat(usdcBal?.amount ?? '0')
      if (available < parsedSpend) {
        await releaseReservation(resolvedSpendWalletId, spendReservation)
        return res.status(200).json({ ok: false, error: `Insufficient agent wallet balance: ${available.toFixed(4)} USDC available, ${spendAmount} requested.` })
      }
      const response = await client.createTransaction({
        userToken,
        walletId: resolvedSpendWalletId,
        amounts: [spendAmount],
        destinationAddress: spendTo,
        tokenAddress: ARC_USDC,
        blockchain: Blockchain.Arc,
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
        idempotencyKey: randomUUID(),
      })
      const challengeId = response.data?.challengeId
      if (!challengeId) throw new Error('No challengeId returned from Circle')
      return res.status(200).json({
        ok: true,
        challengeId,
        reservationId: spendReservation,
        note: spendNote ?? 'Agent wallet nanopayment fallback',
        amount_usdc: parsedSpend,
        to: spendTo,
      })
    } catch (e) {
      await releaseReservation(spendWalletForRelease, spendReservation)
      return err(res, 500, e instanceof Error ? e.message : 'spend failed')
    }
  }

  // ── send-usdc — developer-controlled UCW USDC transfer (recurring + agent-actions) ─
  if (action === 'send-usdc') {
    const userToken = (req.headers['x-user-token'] as string) ?? body.userToken
    const { toAddress, amount: sendUsdcAmount, walletId: sendWalletId } = body
    if (!userToken) return err(res, 401, 'userToken required')
    if (!toAddress || !sendUsdcAmount) return err(res, 400, 'toAddress and amount required')
    const parsedAmt = parseFloat(sendUsdcAmount)
    if (!parsedAmt || parsedAmt <= 0) return err(res, 400, 'amount must be greater than 0')
    if (!/^0x[0-9a-fA-F]{40}$/.test(toAddress)) return err(res, 400, 'Invalid recipient address')
    let usdcReservation: string | undefined
    let usdcWalletForRelease = ''
    try {
      // Resolve walletId if not provided
      let resolvedWalletId = sendWalletId
      if (!resolvedWalletId) {
        const walletList = await client.listWallets({ userToken })
        const aw = walletList.data?.wallets?.find(w => w.refId === 'agent')
        if (!aw) return err(res, 404, 'Agent wallet not found for userToken')
        resolvedWalletId = aw.id
      }
      usdcWalletForRelease = resolvedWalletId
      // The saved spending limits apply here too (this route is also used by recurring payments).
      const usdcGuard = await guardAgentSpend(client, userToken, resolvedWalletId, parsedAmt, `Send to ${toAddress.slice(0, 10)}…`)
      if (!usdcGuard.ok) return err(res, usdcGuard.status, usdcGuard.error)
      usdcReservation = usdcGuard.reservationId
      const response = await client.createTransaction({
        userToken,
        walletId: resolvedWalletId,
        amounts: [sendUsdcAmount],
        destinationAddress: toAddress,
        tokenAddress: ARC_USDC,
        blockchain: Blockchain.Arc,
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
        idempotencyKey: randomUUID(),
      })
      const challengeId = response.data?.challengeId
      if (!challengeId) throw new Error('No challengeId returned from Circle')
      return res.status(200).json({ ok: true, challengeId, reservationId: usdcReservation })
    } catch (e) {
      await releaseReservation(usdcWalletForRelease, usdcReservation)
      return err(res, 500, e instanceof Error ? e.message : 'send-usdc failed')
    }
  }

  return err(res, 400, `Unknown action: ${action ?? '(none)'}`)
}
