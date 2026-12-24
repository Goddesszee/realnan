/**
 * api/onramp-session.ts — Circle Onramp Kit session minting (standalone function)
 *
 * Deliberately isolated from api/circle-services.ts: that file imports the wallet SDK and Redis
 * at module load, and any failure there crashes the whole function (FUNCTION_INVOCATION_FAILED)
 * before our error handling runs. This file has NO heavy top-level imports.
 *
 * Docs: https://docs.arc.io/app-kit/onramp · /app-kit/references/onramp-hosting-requirements
 * Arc => sandbox key + sandbox API + sandbox widget (defaults below).
 * Mainnet: ONRAMP_API_BASE_URL=https://api.circle.com, ONRAMP_WIDGET_BASE_URL=https://onramp.arc.io + production key.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'

type KitServer = {
  onramp: { createSession: (p: Record<string, unknown>) => Promise<Record<string, unknown>> }
}
let server: KitServer | null = null

function cleanEnv(v?: string): string {
  return (v ?? '').trim().replace(/^["']|["']$/g, '').trim()
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  // Sessions are made on the app's own Circle key, so only signed-in people from the app's own pages can ask for one.
  const { sameSiteOnly, getCaller, owns, limit } = await import('./_caller.js')
  if (!sameSiteOnly(req, res)) return
  if (req.method === 'GET') return res.status(200).json({ ok: true })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  try {
    const apiKey =
      process.env.CIRCLE_STABLECOIN_KIT_API_KEY ?? process.env.ONRAMP_API_KEY ?? process.env.CIRCLE_API_KEY
    if (!apiKey) {
      return res.status(503).json({
        error: 'onramp_not_configured',
        message: 'Add CIRCLE_STABLECOIN_KIT_API_KEY to Vercel environment variables',
      })
    }

    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {}) as {
      destinationAddress?: string; amount?: string | number; appUserId?: string
    }
    const { destinationAddress, amount } = body
    const { getRedis } = await import('./_redis.js')
    const kv = getRedis()
    const who = kv ? await getCaller(kv, req) : null
    if (!who) return res.status(401).json({ error: 'Please sign in to add money.' })
    // The money goes to a wallet on the caller's own account, and the session is made for that account.
    if (!owns(who, destinationAddress)) return res.status(403).json({ error: 'That wallet is not on your account.' })
    if (!(await limit(kv, 'onramp', who.uid, 20, 3600))) return res.status(429).json({ error: 'Too many requests. Please try again later.' })
    const appUserId = who.uid

    // NAN's 1% fee is collected after the purchase (Circle has no partner-fee option and sends no webhook):
    // the browser reports the deposit, the server reads it on the chain, and a new session is refused
    // until the fee is paid. See api/_onramp-fee.ts. Circle is sent the gross amount so its disclosure stays accurate.
    if (!destinationAddress) {
      return res.status(400).json({ error: 'destinationAddress is required — connect a wallet first' })
    }
    // NAN's 1% fee from the last purchase must be paid before a new one starts (api/_onramp-fee.ts).
    // Imported here, not at the top, so this function stays free of heavy top-level imports.
    const { onrampFeeBlock, feeDueBody } = await import('./_onramp-fee.js')
    const held = await onrampFeeBlock(req, destinationAddress)
    if (held.blocked) return res.status(402).json(feeDueBody(held.dueUsd))

    if (!server) {
      const { createAppServerKit } = await import('@circle-fin/app-kit/server')
      server = createAppServerKit({
        onramp: {
          apiKey,
          baseUrl: cleanEnv(process.env.ONRAMP_API_BASE_URL) || 'https://api.circle.com',
          widgetBaseUrl: cleanEnv(process.env.ONRAMP_WIDGET_BASE_URL) || 'https://onramp.arc.io',
          // single bare hostname, no scheme/port/path (per Circle docs); stray quotes/spaces in Vercel are stripped
          referrerDomain: cleanEnv(process.env.ONRAMP_REFERRER_DOMAIN) || 'nanarc.xyz',
        },
      }) as unknown as KitServer
    }

    const session = await server.onramp.createSession({
      appUserId: appUserId ?? destinationAddress,
      destinationAddress,
      destinationChain: process.env.ONRAMP_DESTINATION_CHAIN ?? 'Arc',
      ...(amount !== undefined ? { amount: String(amount) } : {}),
      currency: 'USD',
      assets: { tokens: ['USDC'], chains: ['arc'] },
    })
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(session)
  } catch (err) {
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
    console.error('[onramp-session]', e?.type, e?.code, message)
    return res.status(status).json({ message, error: message, code: e?.code })
  }
}
