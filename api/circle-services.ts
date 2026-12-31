/**
 * api/circle-services.ts — merged handler for circle-wallets and onramp-session
 * Replaces api/circle-wallets.ts and api/onramp-session.ts (both deleted).
 *
 * Route selection via query param:  ?service=wallets | onramp
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { initiateUserControlledWalletsClient } from '@circle-fin/user-controlled-wallets'
import { circleKeyInfo, requireCircleKey } from './_circle-key.js'
import { getRedis } from './_redis.js'
import { feeDueBody, onrampFeeBlock } from './_onramp-fee.js'

// ── shared helpers ─────────────────────────────────────────────────────────────

function circleKey(): string | undefined {
  return circleKeyInfo()?.key
}

function ucwClient() {
  const key = requireCircleKey()
  return initiateUserControlledWalletsClient({ apiKey: key })
}

interface SessionRecord {
  email: string
  walletId: string
  walletAddress: string
  userToken?: string
}

async function getSession(authHeader: string | undefined): Promise<SessionRecord | null> {
  if (!authHeader?.startsWith('Bearer ')) return null
  const token = authHeader.slice(7)
  try {
    const redis = getRedis()
    const raw = await redis.get<SessionRecord>(`session:${token}`)
    return raw ?? null
  } catch {
    return null
  }
}

// ── onramp — Circle Onramp Kit (App Kit server) ──────────────────────────────
// Docs: https://docs.arc.io/app-kit/onramp and /app-kit/references/onramp-hosting-requirements
// - Sessions are minted via POST {baseUrl}/v1/stablecoinKits/sessions. The SDK builds the wire body
//   (it maps destinationAddress -> walletAddress), so we call server.onramp.createSession().
//   createSessionRouteHandler is Fetch-only, but createSession() works in any Node runtime.
// - API keys are environment-bound. Set CIRCLE_STABLECOIN_KIT_API_KEY to your production key.
//   ONRAMP_API_BASE_URL defaults to https://api.circle.com (mainnet).
//   ONRAMP_WIDGET_BASE_URL defaults to https://onramp.arc.io (mainnet).
// - Use the key exactly as issued from the Console (prefix included).
const onrampApiKey =
  process.env.CIRCLE_STABLECOIN_KIT_API_KEY ??
  process.env.ONRAMP_API_KEY ??
  process.env.CIRCLE_API_KEY
const ONRAMP_API_BASE_URL = process.env.ONRAMP_API_BASE_URL ?? 'https://api.circle.com'
const ONRAMP_WIDGET_BASE_URL = process.env.ONRAMP_WIDGET_BASE_URL ?? 'https://onramp.arc.io'
// Bare hostname of the page embedding the widget — server-side config only (never from request headers).
const ONRAMP_REFERRER_DOMAIN = process.env.ONRAMP_REFERRER_DOMAIN ?? 'nanarc.xyz'
const ONRAMP_DESTINATION_CHAIN = process.env.ONRAMP_DESTINATION_CHAIN ?? 'Arc'

type OnrampServerKit = {
  onramp: { createSession: (p: Record<string, unknown>) => Promise<Record<string, unknown>> }
}
let _onrampServer: OnrampServerKit | null = null

async function getOnrampServer(): Promise<OnrampServerKit> {
  if (_onrampServer) return _onrampServer
  if (!onrampApiKey) throw new Error('Onramp API key not configured')
  const { createAppServerKit } = await import('@circle-fin/app-kit/server')
  _onrampServer = createAppServerKit({
    onramp: {
      apiKey: onrampApiKey,
      baseUrl: ONRAMP_API_BASE_URL,
      widgetBaseUrl: ONRAMP_WIDGET_BASE_URL,
      referrerDomain: ONRAMP_REFERRER_DOMAIN,
    },
  }) as unknown as OnrampServerKit
  return _onrampServer
}

async function mintOnrampSession(opts: {
  appUserId: string
  destinationAddress: string
  amount?: string
  currency?: string
}): Promise<Record<string, unknown>> {
  const server = await getOnrampServer()
  return server.onramp.createSession({
    appUserId: opts.appUserId,
    destinationAddress: opts.destinationAddress,
    destinationChain: ONRAMP_DESTINATION_CHAIN,
    ...(opts.amount ? { amount: opts.amount } : {}),
    currency: opts.currency ?? 'USD',
    assets: { tokens: ['USDC'], chains: ['arc'] },
  })
}

// ── main handler ──────────────────────────────────────────────────────────────

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  { const { sameSiteOnly } = await import('./_caller.js'); if (!sameSiteOnly(req, res)) return }
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' })

  const service = (req.query.service ?? '') as string

  // ── WALLETS ─────────────────────────────────────────────────────────────────
  if (service === 'wallets') {
    const session = await getSession(req.headers.authorization)
    if (!session) return res.status(401).json({ success: false, error: 'Unauthorized' })

    const body = req.body as { action?: string; to?: string; amount?: string; tokenSymbol?: string }
    const { action, to, amount, tokenSymbol = 'USDC' } = body

    if (action === 'getWallet') {
      const key = circleKey()
      if (key && session.walletId) {
        try {
          const client = ucwClient()
          if (session.userToken) {
            const resp = await client.listWalletBalance({ userToken: session.userToken, walletId: session.walletId })
            const tokenBalances = resp.data?.tokenBalances ?? []
            const balances = tokenBalances.map((b) => ({
              symbol: (b.token as { symbol?: string })?.symbol ?? 'USDC',
              amount: b.amount ?? '0',
            }))
            return res.status(200).json({ success: true, wallet: { id: session.walletId, address: session.walletAddress }, balances })
          }
          const r = await fetch(`https://api.circle.com/v1/w3s/wallets/${session.walletId}/balances`, {
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          })
          if (r.ok) {
            const data = await r.json() as { data?: { tokenBalances?: Array<{ token: { symbol: string }; amount: string }> } }
            const balances = (data.data?.tokenBalances ?? []).map((b) => ({ symbol: b.token.symbol, amount: b.amount }))
            return res.status(200).json({ success: true, wallet: { id: session.walletId, address: session.walletAddress }, balances })
          }
        } catch (e) {
          console.error('circle-services getWallet error:', e)
        }
      }
      return res.status(200).json({
        success: true,
        wallet: { id: session.walletId, address: session.walletAddress },
        balances: [{ symbol: 'USDC', amount: '0.00' }, { symbol: 'EURC', amount: '0.00' }],
      })
    }

    if (action === 'transfer') {
      // This route never moved money, so it must not say it did. Payments are made from the wallet itself, with the owner's PIN.
      void to; void amount; void tokenSymbol
      return res.status(501).json({ success: false, error: 'Not available. Send from your wallet in the app.' })
    }

    return res.status(400).json({ success: false, error: 'Unknown action' })
  }

  // ── PAY BY CARD (someone else's pay page) ───────────────────────────────────
  // The payer is usually not signed in and the USDC goes to the person who made the link. Rules: api/_pay-card.ts.
  if (service === 'paycard') {
    if (!onrampApiKey) return res.status(503).json({ error: 'Card payments are not set up yet.', message: 'Card payments are not set up yet.' })
    const { checkPayCard } = await import('./_pay-card.js')
    const check = await checkPayCard(req)
    if (!check.ok) return res.status(check.status).json({ error: check.error, message: check.error })
    try {
      const session = await mintOnrampSession({ appUserId: check.appUserId, destinationAddress: check.destinationAddress, amount: check.amount, currency: 'USD' })
      res.setHeader('Cache-Control', 'no-store')
      return res.status(200).json(session)
    } catch (err) {
      const e = err as { message?: string; type?: string; code?: number | string }
      console.error('[circle-services/paycard]', e?.type, e?.code, e?.message)
      const msg = 'Could not start the card checkout. Please try again.'
      return res.status(e?.type === 'INPUT' ? 400 : 502).json({ error: msg, message: msg })
    }
  }

  // ── ONRAMP ──────────────────────────────────────────────────────────────────
  if (service === 'onramp') {
    if (!onrampApiKey) {
      return res.status(503).json({
        error: 'onramp_not_configured',
        message: 'Add CIRCLE_STABLECOIN_KIT_API_KEY (or CIRCLE_API_KEY) to Vercel environment variables',
      })
    }

    const { destinationAddress, amount: amountRaw, appUserId } = (req.body ?? {}) as {
      destinationAddress?: string; amount?: string | number; appUserId?: string
    }

    if (!destinationAddress) {
      return res.status(400).json({ error: 'destinationAddress is required — connect a wallet first' })
    }
    // Same rule as /api/onramp-session: signed in, and the money goes to a wallet on the caller's own account.
    {
      const { getCaller, owns, limit } = await import('./_caller.js')
      const { getRedis } = await import('./_redis.js')
      const kv = getRedis()
      const who = kv ? await getCaller(kv, req) : null
      if (!who) return res.status(401).json({ error: 'Please sign in to add money.' })
      if (!owns(who, destinationAddress)) return res.status(403).json({ error: 'That wallet is not on your account.' })
      if (!(await limit(kv, 'onramp', who.uid, 20, 3600))) return res.status(429).json({ error: 'Too many requests. Please try again later.' })
    }

    const amount = amountRaw !== undefined ? String(amountRaw) : undefined

    // NAN's 1% fee from the last purchase must be paid before a new one starts (api/_onramp-fee.ts).
    const held = await onrampFeeBlock(req, destinationAddress)
    if (held.blocked) return res.status(402).json(feeDueBody(held.dueUsd))

    try {
      const session = await mintOnrampSession({
        appUserId: appUserId ?? destinationAddress,
        destinationAddress,
        amount,
        currency: 'USD',
      })
      res.setHeader('Cache-Control', 'no-store')
      return res.status(200).json(session)
    } catch (err) {
      // Map KitError.type -> HTTP status (same mapping as createSessionRouteHandler)
      const e = err as { message?: string; type?: string; code?: number | string }
      let status = 500
      switch (e?.type) {
        case 'INPUT': status = 400; break
        case 'RATE_LIMIT': status = 429; break
        case 'NETWORK': status = 504; break
        case 'SERVICE':
        case 'RPC': status = 502; break
      }
      const message = e?.message ?? 'Onramp session error'
      console.error('[circle-services/onramp]', e?.type, e?.code, message)
      return res.status(status).json({ message, error: message, code: e?.code })
    }
  }

  return res.status(400).json({ error: 'service param required: wallets | onramp | paycard' })
}
