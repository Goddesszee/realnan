/**
 * NAN Backend Server
 * Bun + Express, runs on port 3001
 * Vite dev proxy forwards /api/* here
 */

import express from 'express'
import cors from 'cors'
import crypto from 'crypto'
import path from 'path'
import fs from 'fs'
import { createGatewayMiddleware } from '@circle-fin/x402-batching/server'
import { verifyArcTx, TX_HASH_RE } from '../api/_txverify.js'
import { createProximRouter } from './proxim.js'
import { handleProximWebhook } from '../api/_proxim-webhook.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleProximOfframp } from '../api/_proxim-offramp.js'
import { handleProximOnramp } from '../api/_proxim-onramp.js'
import { handleProximCustomer } from '../api/_proxim-customer.js'
import { bridgeFeeConfig, swapFeeConfig } from '../api/_fee-config.js'
import { handleOnrampFee, onrampFeeBlock, feeDueBody } from '../api/_onramp-fee.js'
import { handleAuth } from '../api/_auth.js'
import { handleFileLink } from '../api/_file-link.js'
import { handleNearby } from '../api/_nearby.js'
import { getRedis } from '../api/_redis.js'
import { getCaller, owns } from '../api/_caller.js'
import { checkPayCard } from '../api/_pay-card.js'
import { payEnough } from '../api/_pay-tolerance.js'
import { supportAi } from '../api/_support-ai.js'
import { handleBotWebhook } from '../api/_nan-bot-chat.js'
import { startBotSchedule } from '../api/_nan-bot-scan.js'

// ── Persistence helpers ───────────────────────────────────────────────────────
// Stores are persisted to DATA_DIR as JSON files so they survive Railway restarts.
// On Railway: add a Volume mounted at /data in your service settings.
// Locally: data/ dir is created automatically next to server/.
const DATA_DIR = process.env.DATA_DIR ?? path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data')
try { fs.mkdirSync(DATA_DIR, { recursive: true }) } catch { /* already exists */ }

function dataPath(name: string) { return path.join(DATA_DIR, `${name}.json`) }

function loadStore<T>(name: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(dataPath(name), 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function saveStore(name: string, data: unknown) {
  try { fs.writeFileSync(dataPath(name), JSON.stringify(data), 'utf8') } catch { /* disk full / read-only */ }
}

// Debounced save — batches rapid writes into one disk write per 2s
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
function debouncedSave(name: string, data: unknown) {
  const existing = saveTimers.get(name)
  if (existing) clearTimeout(existing)
  saveTimers.set(name, setTimeout(() => { saveStore(name, data); saveTimers.delete(name) }, 2000))
}

const app = express()
// Behind Railway's proxy, req.ip must be the visitor's address or every visitor shares one rate-limit bucket.
app.set('trust proxy', 1)
const PORT = Number(process.env.PORT ?? 3001)

const allowedOrigin = process.env.ALLOWED_ORIGIN ?? '*'
// With no ALLOWED_ORIGIN set, no other website gets CORS access (the app is served from this same server). A wildcard with cookies is never sent.
app.use(cors({ origin: allowedOrigin === '*' ? false : allowedOrigin, credentials: true }))
// Proxim webhooks are signed over the exact raw bytes, so this route must see the body before express.json().
app.post('/api/proxim/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  // The same receiver as Vercel: fees, sweeps, refunds, card and push handling all run here too.
  Promise.resolve(handleProximWebhook(req as unknown as VercelRequest, res as unknown as VercelResponse)).catch((e: unknown) => {
    console.error('[proxim-webhook]', e instanceof Error ? e.message : e)
    if (!res.headersSent) res.status(500).json({ success: false, error: 'Webhook handling failed.' })
  })
})
app.use(express.json({ limit: '5mb' }))
// NAN BOT: Telegram calls this with each message sent to the bot (secret header + owner chat checked inside).
app.post('/api/nanbot', (req, res) => { void handleBotWebhook(req, res) })
// The same baseline headers the Vercel deployment sends.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'")
  // The stricter policy is only reported for now (see the browser console): it is switched to enforcing once a real session shows no violations.
  res.setHeader('Content-Security-Policy-Report-Only', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https: wss:; frame-src https:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'")
  res.setHeader('Permissions-Policy', 'microphone=(), geolocation=(), usb=(), payment=()')
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
  next()
})

// Naira ramps and customer accounts. On Vercel these run through api/misc.ts (see vercel.json); here the same handlers serve the same paths,
// so a Railway or local server works too.
const asVercel = (fn: (req: VercelRequest, res: VercelResponse) => unknown) => (req: express.Request, res: express.Response) => {
  Promise.resolve(fn(req as unknown as VercelRequest, res as unknown as VercelResponse)).catch((e: unknown) => {
    console.error('[proxim]', e instanceof Error ? e.message : e)
    if (!res.headersSent) res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' })
  })
}
// Sign-in (Google, passkey, session cookie). Same handler as the Vercel route /api/auth.
app.all('/api/auth', asVercel(handleAuth))
app.all('/api/file', asVercel(handleFileLink))
app.all('/api/naira-ramp', asVercel(handleProximOfframp))
app.all('/api/proxim-onramp', asVercel(handleProximOnramp))
app.all('/api/proxim-customer', asVercel(handleProximCustomer))
app.all('/api/onramp-fee', asVercel(handleOnrampFee))
app.all('/api/nearby', asVercel(handleNearby))

// ── Who is calling ────────────────────────────────────────────────────────────
// The routes below keep a wallet's data. A wallet address in a header, a query or a body is public, so it proves nothing: the caller must be
// signed in (the HttpOnly cookie from /api/auth), and the wallet named must be one of that account's own wallets.
type PickWallet = (req: express.Request) => string | undefined
const walletGuard = (pick: PickWallet) => async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    const kv = getRedis()
    const caller = kv ? await getCaller(kv, req as unknown as VercelRequest) : null
    if (!caller) { res.status(401).json({ success: false, error: 'Please sign in.' }); return }
    const named = pick(req)
    if (!named || !owns(caller, named)) { res.status(403).json({ success: false, error: 'That wallet is not on your account.' }); return }
    next()
  } catch { res.status(503).json({ success: false, error: 'Please try again.' }) }
}
const headerWallet: PickWallet = req => String(req.headers['x-wallet-address'] ?? '')
const queryWallet: PickWallet = req => String(req.query.wallet ?? req.query.address ?? '')
const anyWallet: PickWallet = req => String(req.query.wallet ?? (req.body as { wallet?: string } | undefined)?.wallet ?? '')
const bodyWallet = (key: string): PickWallet => req => String((req.body as Record<string, unknown> | undefined)?.[key] ?? '')
app.use('/api/payment-requests', walletGuard(headerWallet))
app.use('/api/recurring-tasks', walletGuard(headerWallet))
app.post('/api/invoices', walletGuard(headerWallet))
app.delete('/api/invoices/:id', walletGuard(headerWallet))
app.get('/api/activity-feed', walletGuard(queryWallet))
app.get('/api/activity-stream', walletGuard(queryWallet))
app.use('/api/referral', walletGuard(anyWallet))
app.use('/api/rewards', walletGuard(anyWallet))
app.post('/api/push/subscribe', walletGuard(bodyWallet('address')))
app.post('/api/push/unsubscribe', walletGuard(bodyWallet('address')))
// These two move funds from server-held wallets, so they stay off unless the server owner switches them on, and then only for the caller's own wallet.
const appkitOff = (_req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (process.env.ENABLE_APPKIT_ROUTES !== '1') { res.status(404).json({ success: false, error: 'Not available.' }); return }
  next()
}
app.post('/api/appkit/swap', appkitOff, walletGuard(bodyWallet('walletAddress')))
app.post('/api/appkit/bridge', appkitOff, walletGuard(bodyWallet('walletAddress')), walletGuard(bodyWallet('destAddr')))
// Money bought with a card goes to a wallet on the caller's own account, and Circle is only asked on behalf of a signed-in person.
app.post(['/api/circle-services', '/api/onramp-session'], walletGuard(bodyWallet('destinationAddress')))
app.post('/api/gateway-proxy', async (req, res, next) => {
  const kv = getRedis()
  const caller = kv ? await getCaller(kv, req as unknown as VercelRequest) : null
  if (!caller) { res.status(401).json({ error: 'Please sign in.' }); return }
  next()
})
// A pay link can be claimed by anyone who has it, so claims are limited per person and per invoice.
const claimHits = new Map<string, { n: number; reset: number }>()
app.post('/api/invoice-claim', (req, res, next) => {
  const hit = (key: string, max: number, windowMs: number) => {
    const now = Date.now(); const cur = claimHits.get(key)
    if (!cur || cur.reset < now) { claimHits.set(key, { n: 1, reset: now + windowMs }); return true }
    cur.n += 1; return cur.n <= max
  }
  const inv = String((req.body as { invoiceId?: string } | undefined)?.invoiceId ?? '')
  if (!hit(`ip:${req.ip}`, 10, 3_600_000) || !hit(`inv:${inv}`, 20, 86_400_000)) { res.status(429).json({ success: false, error: 'Too many claims. Please wait and try again.' }); return }
  next()
})

// ── x402 Circle Gateway Nanopayments ──────────────────────────────────────────
// SELLER_ADDRESS: replace with your real EVM address to receive USDC payments.
// Until then the placeholder keeps the server running without payments enforced
// (gateway.require is skipped when SELLER_ADDRESS is the zero placeholder).
const SELLER_ADDRESS = (process.env.SELLER_ADDRESS ?? '0x0000000000000000000000000000000000000000') as `0x${string}`
const x402Enabled = SELLER_ADDRESS !== '0x0000000000000000000000000000000000000000'

let gateway: ReturnType<typeof createGatewayMiddleware> | null = null
if (x402Enabled) {
  gateway = createGatewayMiddleware({ sellerAddress: SELLER_ADDRESS })
  console.log(`  ✓  x402 Gateway Nanopayments enabled (seller: ${SELLER_ADDRESS})`)
} else {
  console.log('  ⚠  x402 disabled — set SELLER_ADDRESS in .env to enable paid endpoints')
}

// Helper: apply gateway.require only when x402 is enabled
function _paywall(price: string): express.RequestHandler {
  if (gateway) return gateway.require(price)
  return (_req, _res, next) => next()
}

// ── Stores (persisted to DATA_DIR, loaded on startup) ─────────────────────────
const otpStore = new Map<string, { otp: string; token: string; expiresAt: number }>()
const otpRateStore = new Map<string, { count: number; windowStart: number }>()
const sessionStore = new Map(
  Object.entries(loadStore<Record<string, { email: string; walletAddress: string; walletId: string; createdAt: number }>>('sessions', {}))
)
const activityStore = new Map<string, Array<{
  id: string; type: string; description: string
  amount: string; sign: string; timestamp: string
  status: string; counterparty?: string; txHash?: string; agentInitiated?: boolean; scope?: string
}>>()

// ── Global transaction ledger ─────────────────────────────────────────────────
interface TxRecord {
  id: string
  walletType: 'main' | 'agent'
  walletAddress: string
  userEmail: string
  type: string
  amount: number
  description: string
  counterparty?: string
  txHash?: string
  chain?: string
  timestamp: string
  /** Which space it belongs to, so a restored history keeps personal, business and agent apart. */
  scope?: 'personal' | 'business' | 'agent'
}
const txLedger: TxRecord[] = loadStore<TxRecord[]>('tx-ledger', [])

// Seed activityStore from persisted txLedger on startup so activity-feed
// returns real history on a fresh browser / new device.
for (const tx of [...txLedger].reverse()) {
  if (!tx.walletAddress || tx.walletAddress === 'unknown') continue
  const list = activityStore.get(tx.walletAddress) ?? []
  list.unshift({
    id: tx.id,
    type: tx.type,
    description: tx.description,
    amount: String(tx.amount),
    sign: (tx.type === 'received' || tx.type === 'bridge') ? '+' : '-',
    status: 'confirmed',
    counterparty: tx.counterparty,
    txHash: tx.txHash,
    timestamp: tx.timestamp,
    scope: tx.scope ?? 'personal',
  })
  activityStore.set(tx.walletAddress, list)
}

// ── Production startup guard ──────────────────────────────────────────────────
// In production, hard-fail if critical credentials are absent so the server
// never silently falls back to mocks with real user data at stake.
if (process.env.NODE_ENV === 'production') {
  const missing: string[] = []
  if (!process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY && !process.env.CIRCLE_API_KEY && !process.env.CIRCLE_USER_CONTROLLED_API_KEY) {
    missing.push('CIRCLE_DEVELOPER_CONTROLLED_API_KEY (or CIRCLE_API_KEY)')
  }
  if (!process.env.SMTP_HOST && !process.env.RESEND_API_KEY) {
    missing.push('SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS (or RESEND_API_KEY)')
  }
  const kvUrl = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  if (!kvUrl) {
    missing.push('KV_REST_API_URL (Upstash/Vercel KV Redis)')
  }
  if (missing.length > 0) {
    console.error('FATAL: Missing required production env vars:\n  ' + missing.join('\n  '))
    process.exit(1)
  }
}

// ── helpers ───────────────────────────────────────────────────────────────────

function genToken(len = 32) {
  return crypto.randomBytes(len).toString('hex')
}

function getSession(token?: string) {
  if (!token) return null
  const raw = token.replace(/^Bearer\s+/i, '')
  return sessionStore.get(raw) ?? null
}

function requireSession(req: express.Request, res: express.Response) {
  const token = req.headers.authorization
  const session = getSession(token)
  if (!session) {
    res.status(401).json({ success: false, error: 'Unauthorized' })
    return null
  }
  return session
}

// ── Admin authentication middleware ───────────────────────────────────────────
// All /api/admin/* routes require a constant-time-compared secret token.
// Set ADMIN_SECRET in your deployment environment (.env / Vercel env vars).
// Without it, admin routes return 403 — never leave them open in production.
const ADMIN_SECRET = process.env.ADMIN_SECRET ?? ''

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  // The header only: a secret in the address would end up in logs and browser history.
  const provided = (req.headers['x-admin-secret'] as string | undefined) ?? ''
  if (!ADMIN_SECRET) {
    // No secret configured — block all admin access rather than allowing open access
    res.status(403).json({ success: false, error: 'Admin access not configured (ADMIN_SECRET not set)' })
    return
  }
  // Constant-time comparison to prevent timing attacks
  const aBuffer = Buffer.from(provided)
  const bBuffer = Buffer.from(ADMIN_SECRET)
  if (aBuffer.length !== bBuffer.length || !crypto.timingSafeEqual(aBuffer, bBuffer)) {
    res.status(403).json({ success: false, error: 'Forbidden' })
    return
  }
  next()
}

app.use('/api/proxim', createProximRouter(requireAdmin))

// ── health ────────────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'nan-api', ts: Date.now() })
})

// ── Download helper ───────────────────────────────────────────────────────────
// POST /api/download  { html: string, filename: string }
// Returns { url: '/api/download/<id>' }  — a real HTTP URL the browser can open
// directly, bypassing blob-URL sandbox restrictions in previews/iframes.
// The content lives in memory for 5 minutes then is auto-cleaned.
const downloadStore = new Map<string, { html: string; filename: string; expiresAt: number }>()
setInterval(() => {
  const now = Date.now()
  for (const [id, entry] of downloadStore) {
    if (entry.expiresAt < now) downloadStore.delete(id)
  }
}, 60_000)

app.post('/api/download', (req, res) => {
  const { html, filename } = req.body as { html?: string; filename?: string }
  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'html required' }); return
  }
  if (html.length > 2_000_000 || downloadStore.size >= 200) { res.status(413).json({ error: 'Too large or too many downloads waiting. Try again in a few minutes.' }); return }
  const id = crypto.randomBytes(16).toString('hex')
  downloadStore.set(id, {
    html,
    // Only plain file-name characters: the name goes into a response header.
    filename: String(filename || 'download.html').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 80) || 'download.html',
    expiresAt: Date.now() + 5 * 60_000,
  })
  res.json({ url: `/api/download/${id}` })
})

app.get('/api/download/:id', (req, res) => {
  const entry = downloadStore.get(req.params.id)
  if (!entry || entry.expiresAt < Date.now()) {
    res.status(404).send('Download link expired or not found'); return
  }
  downloadStore.delete(req.params.id) // one-shot
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${entry.filename}"`)
  res.send(entry.html)
})

// ── OTP auth ─────────────────────────────────────────────────────────────────
const otpTries = new Map<string, number>()
app.post('/api/otp', async (req, res) => {
  try {
    const { action, email, otp, token, expiresAt } = req.body as {
      action: string; email: string; otp?: string; token?: string; expiresAt?: number
    }

    if (!email || typeof email !== 'string' || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ success: false, error: 'valid email required' })
      return
    }

    // Rate limit: max 5 OTP sends per email per hour
    const otpRateKey = `otp-rate:${email.toLowerCase()}`
    const otpRateEntry = otpRateStore.get(otpRateKey) ?? { count: 0, windowStart: Date.now() }
    const windowMs = 60 * 60 * 1000
    if (Date.now() - otpRateEntry.windowStart > windowMs) {
      otpRateEntry.count = 0; otpRateEntry.windowStart = Date.now()
    }
    if (otpRateEntry.count >= 5) {
      res.status(429).json({ success: false, error: 'Too many OTP requests. Try again in an hour.' })
      return
    }

    if (action === 'send') {
      otpRateEntry.count++
      otpRateStore.set(otpRateKey, otpRateEntry)
      // Generate a 6-digit OTP using a CSPRNG
      const code = crypto.randomInt(100000, 999999).toString()
      const otpToken = genToken()
      const exp = Date.now() + 1000 * 60 * 10 // 10 min

      otpStore.set(email, { otp: code, token: otpToken, expiresAt: exp })

      // Try to send via SMTP if configured
      const smtpUser = process.env.SMTP_USER
      if (smtpUser) {
        try {
          await sendOtpEmail(email, code)
        } catch (e) {
          console.error('SMTP failed:', e)
        }
      } else {
        // Dev mode — log to console
        console.log(`\n[PAYWELL OTP] ${email} → ${code}\n`)
      }

      // Only expose the raw OTP in the response body when SMTP is unconfigured
      // AND the server is explicitly in development mode.  Never leak it in
      // production regardless of NODE_ENV (Vercel does not always set NODE_ENV).
      const isDevMode = !smtpUser && process.env.NODE_ENV === 'development'
      res.json({
        success: true,
        token: otpToken,
        expiresAt: exp,
        dev: isDevMode,
        ...(isDevMode && { _devOtp: code }),
      })
      return
    }

    if (action === 'verify') {
      if (!otp || !token) {
        res.status(400).json({ success: false, error: 'otp and token required' })
        return
      }

      const stored = otpStore.get(email)
      if (!stored) {
        res.status(400).json({ success: false, error: 'No OTP found — request a new code' })
        return
      }
      if (stored.token !== token) {
        res.status(400).json({ success: false, error: 'Invalid token' })
        return
      }
      if (Date.now() > (expiresAt ?? stored.expiresAt)) {
        otpStore.delete(email)
        res.status(400).json({ success: false, error: 'OTP expired — request a new code' })
        return
      }
      if (stored.otp !== otp.trim()) {
        // Five wrong guesses and the code is gone, so a six-digit code cannot be found by trying them all.
        const tries = (otpTries.get(email) ?? 0) + 1
        otpTries.set(email, tries)
        if (tries >= 5) { otpStore.delete(email); otpTries.delete(email); res.status(429).json({ success: false, error: 'Too many wrong codes. Request a new one.' }); return }
        res.status(400).json({ success: false, error: 'Incorrect code' })
        return
      }
      otpTries.delete(email)

      otpStore.delete(email)

      // In production, block mock wallet assignment — real wallets must come from Circle API
      if (process.env.NODE_ENV === 'production') {
        const hasCircleKey = !!(process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY ?? process.env.CIRCLE_API_KEY ?? process.env.CIRCLE_USER_CONTROLLED_API_KEY)
        if (!hasCircleKey) {
          res.status(503).json({ success: false, error: 'Circle API credentials not configured — cannot create real wallet' })
          return
        }
      }

      // Create or reuse session
      const sessionToken = genToken()
      // Assign a deterministic mock wallet address per email in dev
      // (replaced by a real Circle wallet address in production flows via /api/wallet/initialize)
      const walletAddress = deterministicAddress(email)
      const walletId = `wallet-${crypto.createHash('sha256').update(email).digest('hex').slice(0, 16)}`

      sessionStore.set(sessionToken, {
        email,
        walletAddress,
        walletId,
        createdAt: Date.now(),
      })

      res.json({ success: true, sessionToken })
      return
    }

    res.status(400).json({ success: false, error: 'Unknown action' })
  } catch (e) {
    console.error('/api/otp error:', e)
    res.status(500).json({ success: false, error: 'Server error' })
  }
})

// ── Circle wallet — device token for social login ─────────────────────────────
app.post('/api/wallet/device-token', async (req, res) => {
  const { deviceId } = req.body as { deviceId: string }
  if (!deviceId) { res.status(400).json({ error: 'deviceId required' }); return }

  const apiKey = process.env.CIRCLE_USER_CONTROLLED_API_KEY || process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY
  if (!apiKey) {
    // dev mock — return placeholder tokens so the UI doesn't hard-error
    res.json({ deviceToken: `mock-dt-${deviceId.slice(0, 8)}`, deviceEncryptionKey: `mock-dk-${deviceId.slice(0, 8)}` })
    return
  }
  try {
    const { initiateUserControlledWalletsClient } = await import('@circle-fin/user-controlled-wallets')
    const client   = initiateUserControlledWalletsClient({ apiKey })
    const response = await client.createDeviceTokenForSocialLogin({ deviceId })
    const { deviceToken, deviceEncryptionKey } = response.data ?? {}
    res.json({ deviceToken, deviceEncryptionKey })
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Circle API error' })
  }
})

// ── Circle wallet — request email OTP ─────────────────────────────────────────
app.post('/api/wallet/request-otp', async (req, res) => {
  const { deviceId, email } = req.body as { deviceId: string; email: string }
  if (!deviceId || !email) { res.status(400).json({ error: 'deviceId and email required' }); return }

  const apiKey = process.env.CIRCLE_USER_CONTROLLED_API_KEY || process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: 'CIRCLE_USER_CONTROLLED_API_KEY not configured' })
    return
  }
  try {
    const { initiateUserControlledWalletsClient } = await import('@circle-fin/user-controlled-wallets')
    const client   = initiateUserControlledWalletsClient({ apiKey })
    const response = await client.createDeviceTokenForEmailLogin({ deviceId, email })
    const { deviceToken, deviceEncryptionKey, otpToken } = response.data ?? {}
    res.json({ deviceToken, deviceEncryptionKey, otpToken })
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Circle API error' })
  }
})

// ── Circle wallet — initialize user / create wallet challenge ─────────────────
app.post('/api/wallet/initialize', async (req, res) => {
  const { userToken } = req.body as { userToken: string }
  if (!userToken) { res.status(400).json({ error: 'userToken required' }); return }

  const apiKey = process.env.CIRCLE_USER_CONTROLLED_API_KEY || process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: 'CIRCLE_USER_CONTROLLED_API_KEY not configured' })
    return
  }
  try {
    const { initiateUserControlledWalletsClient, Blockchain } = await import('@circle-fin/user-controlled-wallets')
    const client   = initiateUserControlledWalletsClient({ apiKey })
    const response = await client.createUserPinWithWallets({
      userToken,
      blockchains: [Blockchain.Arc],
      accountType: 'SCA',
    })
    res.json({ challengeId: response.data?.challengeId })
  } catch (e) {
    const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
    if (code === 155106) { res.json({ code: 155106, message: 'User already initialized' }); return }
    res.status(500).json({ error: e instanceof Error ? e.message : 'Circle API error' })
  }
})

// ── Circle wallet — list wallets ───────────────────────────────────────────────
app.get('/api/wallet/wallets', async (req, res) => {
  const userToken = req.headers['x-user-token'] as string | undefined
  if (!userToken) { res.status(401).json({ error: 'x-user-token header required' }); return }

  const apiKey = process.env.CIRCLE_USER_CONTROLLED_API_KEY || process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: 'CIRCLE_USER_CONTROLLED_API_KEY not configured' })
    return
  }
  try {
    const { initiateUserControlledWalletsClient } = await import('@circle-fin/user-controlled-wallets')
    const client   = initiateUserControlledWalletsClient({ apiKey })
    const response = await client.listWallets({ userToken })
    res.json({ wallets: response.data?.wallets ?? [] })
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : 'Circle API error' })
  }
})

// ── Circle wallet — action-based handler (used by useCircleTransaction) ──────
// Mirrors api/wallet.ts for the Express dev server.
// Routes: create-transfer, create-contract-exec, poll-tx, list-balances
app.post('/api/wallet', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, string>
  const action = body.action

  const ucwApiKey =
    process.env.CIRCLE_USER_CONTROLLED_API_KEY ??
    process.env.CIRCLE_API_KEY ??
    process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY

  if (!ucwApiKey) {
    // No API key configured — return a clear error so the UI can surface it
    res.status(503).json({ error: 'CIRCLE_API_KEY not configured — wallet operations unavailable in dev without credentials' })
    return
  }

  try {
    const { initiateUserControlledWalletsClient } = await import('@circle-fin/user-controlled-wallets')
    const client = initiateUserControlledWalletsClient({ apiKey: ucwApiKey })

    // create-transfer
    if (action === 'create-transfer') {
      const { userToken, walletId, destinationAddress, amount, tokenAddress, blockchain } = body
      if (!userToken || !walletId || !destinationAddress || !amount) {
        res.status(400).json({ error: 'userToken, walletId, destinationAddress, amount required' }); return
      }
      const response = await client.createTransaction({
        userToken, walletId, destinationAddress, amounts: [amount],
        blockchain: (blockchain ?? 'ARC') as Parameters<typeof client.createTransaction>[0]['blockchain'],
        tokenAddress: tokenAddress ?? '',
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
      })
      res.json({ challengeId: response.data?.challengeId }); return
    }

    // create-contract-exec
    if (action === 'create-contract-exec') {
      const { userToken, walletId, contractAddress, abiFunctionSignature, abiParameters, callData, amount } = body
      if (!userToken || !walletId || !contractAddress) {
        res.status(400).json({ error: 'userToken, walletId, contractAddress required' }); return
      }
      const params: Record<string, unknown> = {
        userToken, walletId, contractAddress,
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
      }
      if (callData) {
        params.callData = callData
      } else {
        params.abiFunctionSignature = abiFunctionSignature
        params.abiParameters = abiParameters ? JSON.parse(abiParameters) : []
      }
      if (amount) params.amount = amount
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await (client.createContractExecutionTransaction as any)(params)
      res.json({ challengeId: response.data?.challengeId }); return
    }

    // poll-tx
    if (action === 'poll-tx') {
      const { userToken, transactionId } = body
      if (!userToken || !transactionId) {
        res.status(400).json({ error: 'userToken and transactionId required' }); return
      }
      const response = await client.getTransaction({ userToken, id: transactionId })
      res.json({ transaction: response.data?.transaction }); return
    }

    // list-balances
    if (action === 'list-balances') {
      const { userToken, walletId } = body
      if (!userToken || !walletId) {
        res.status(400).json({ error: 'userToken and walletId required' }); return
      }
      const response = await client.getWalletTokenBalance({ walletId, userToken })
      res.json({ tokenBalances: response.data?.tokenBalances ?? [] }); return
    }

    // sign-message — creates a sign-message challenge for UCW EIP-712 signing
    if (action === 'sign-message') {
      const { userToken, walletId, message } = body
      if (!userToken || !walletId || !message) {
        res.status(400).json({ error: 'userToken, walletId, message required' }); return
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await (client as any).createSignMessageChallenge?.({ userToken, walletId, message })
        // Fallback: some SDK versions expose it under signMessage
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ?? await (client as any).signMessage?.({ userToken, walletId, message })
      const challengeId = response?.data?.challengeId
      if (!challengeId) {
        res.status(500).json({ error: 'Circle SDK did not return a challengeId for sign-message' }); return
      }
      res.json({ challengeId }); return
    }

    res.status(400).json({ error: `Unknown action: ${action ?? '(none)'}` })
  } catch (e) {
    console.error('/api/wallet error:', e)
    res.status(500).json({ error: e instanceof Error ? e.message : 'Circle API error' })
  }
})

// ── Circle wallets ─────────────────────────────────────────────────────────────
app.post('/api/circle-wallets', async (req, res) => {
  try {
    const session = requireSession(req, res)
    if (!session) return

    const { action, to, amount, tokenSymbol } = req.body as {
      action: string; to?: string; amount?: string; tokenSymbol?: string
    }

    const circleKey = process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY
    const entitySecret = process.env.CIRCLE_ENTITY_SECRET

    if (action === 'getWallet') {
      if (circleKey && entitySecret) {
        // Real Circle path
        try {
          const result = await circleGetWallet(session.walletId, circleKey, entitySecret)
          res.json({ success: true, ...result })
          return
        } catch (e) {
          console.error('Circle getWallet failed, using mock:', e)
        }
      }
      // Mock wallet response
      res.json({
        success: true,
        wallet: { id: session.walletId, address: session.walletAddress },
        balances: [
          { symbol: 'USDC', amount: '100.00' },
          { symbol: 'EURC', amount: '0.00' },
        ],
      })
      return
    }

    if (action === 'transfer') {
      if (!to || !amount) {
        res.status(400).json({ success: false, error: 'to and amount required' })
        return
      }

      if (circleKey && entitySecret) {
        try {
          const result = await circleTransfer({
            walletId: session.walletId,
            to, amount,
            tokenSymbol: tokenSymbol ?? 'USDC',
            apiKey: circleKey,
            entitySecret,
          })
          // Log to activity
          addActivityRecord(session.walletAddress, {
            type: 'send',
            description: `Sent ${tokenSymbol ?? 'USDC'} to ${to.slice(0, 6)}...${to.slice(-4)}`,
            amount: `-${amount}`,
            sign: '-',
            status: 'pending',
            counterparty: to,
            txHash: result.txId,
          })
          res.json({ success: true, txId: result.txId })
          return
        } catch (e) {
          console.error('Circle transfer failed:', e)
          res.status(500).json({ success: false, error: String(e) })
          return
        }
      }

      // Mock transfer
      const txId = `mock-tx-${genToken(8)}`
      addActivityRecord(session.walletAddress, {
        type: 'send',
        description: `Sent ${amount} ${tokenSymbol ?? 'USDC'}`,
        amount: `-${amount}`,
        sign: '-',
        status: 'confirmed',
        counterparty: to,
        txHash: txId,
      })
      res.json({ success: true, txId, txHash: txId })
      return
    }

    res.status(400).json({ success: false, error: 'Unknown action' })
  } catch (e) {
    console.error('/api/circle-wallets error:', e)
    res.status(500).json({ success: false, error: 'Server error' })
  }
})

// ── Activity feed ──────────────────────────────────────────────────────────────
app.get('/api/activity-feed', (req, res) => {
  try {
    const wallet = req.query.wallet as string
    if (!wallet) {
      res.status(400).json({ success: false, error: 'wallet required' })
      return
    }
    const activities = activityStore.get(wallet) ?? []
    res.json({ success: true, activities })
  } catch {
    res.status(500).json({ success: false, error: 'Server error' })
  }
})

// ── AI chat — x402 nanopayment gate ───────────────────────────────────────────
// When SELLER_ADDRESS is set, each /api/chat request requires a 0.001 USDC
// x402 Gateway Nanopayment from the caller before the AI response is returned.
app.post('/api/chat', _paywall('0.001'), async (req, res) => {
  try {
    const session = requireSession(req, res)
    if (!session) return

    type ChatCtx = {
      mainBalance?: string; mainAddress?: string
      agentBalance?: string; agentAddress?: string
      agentWalletProvisioned?: boolean; agentWalletId?: string
      agentWalletBlockchain?: string; agentWalletAccountType?: string
      isCircleUcwUser?: boolean; isPasskeyUser?: boolean
      agentEnabled?: boolean; dailyLimit?: number; perTxLimit?: number
      perServiceLimit?: number; remainingToday?: number; agentDailyUsed?: number
      requireApproval?: boolean; requireApprovalAbove?: number; autoApproveUnder?: number
      crossChainBalances?: Record<string, string>; totalCrossChainBalance?: string
      displayName?: string; nanHandle?: string; contactCount?: number
      contacts?: Array<{ name: string; address: string }>
      unreadNotifications?: number
      timezone?: string
      recentActivity?: Array<{ type: string; amount: number; sign: string; description: string; counterparty?: string; timestamp: string; status: string; txHash?: string }>
      recurringTasks?: Array<{ name: string; recipient: string; amount: string; frequency: string; active: boolean; nextRunAt?: string; runCount: number }>
      openPaymentRequests?: Array<{ refNumber: string; title: string; amount: number; status: string; dueDate?: string }>
      recentInvoices?: Array<{ number: string; customerName: string; total: number; status: string; dueDate: string; amountDue: number }>
      recentAgentActions?: Array<{ userRequest: string; serviceName?: string; status: string; cost: number; timestamp: string }>
    }

    const { message, messages, history, usdcBal, userAddress, context: ctx } = req.body as {
      message?: string
      messages?: Array<{ role: string; content: string }>
      history?: Array<{ role: string; content: string }>
      usdcBal?: string
      userAddress?: string
      context?: ChatCtx
    }

    const groqKey = process.env.GROQ_API_KEY
    const openaiKey = process.env.OPENAI_API_KEY

    // Accept messages[] or message + history[]
    let userMsg: string
    let msgHistory: Array<{ role: string; content: string }>
    if (messages && messages.length > 0) {
      userMsg = messages[messages.length - 1]?.content ?? ''
      msgHistory = messages.slice(0, -1)
    } else {
      userMsg = message ?? ''
      msgHistory = history ?? []
    }
    const walletAddr = userAddress ?? ctx?.mainAddress ?? session.walletAddress

    // Build spending analytics context from the local tx ledger (available in memory for self-hosted)
    const walletTxs = txLedger.filter(t => t.walletAddress === walletAddr)
    const nowMs = Date.now()
    const monthStart = new Date(nowMs); monthStart.setDate(1); monthStart.setHours(0,0,0,0)
    const monthTxs = walletTxs.filter(t => new Date(t.timestamp).getTime() >= monthStart.getTime())
    const monthSent = monthTxs.filter(t => t.type === 'sent').reduce((s, t) => s + t.amount, 0)
    const monthReceived = monthTxs.filter(t => t.type === 'received').reduce((s, t) => s + t.amount, 0)
    const recent30 = walletTxs.slice(0, 30).map(t =>
      `${t.type === 'sent' ? '-' : '+'}${t.amount.toFixed(2)} USDC · ${t.description} · ${new Date(t.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric' })}`
    )

    // ── Rich system prompt (mirrors api/chat.ts v2 context blocks) ────────────
    const userTz = ctx?.timezone ?? process.env.DEFAULT_TIMEZONE ?? 'UTC'
    const nowMs2 = Date.now()
    const dateTimeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: userTz,
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      timeZoneName: 'short',
    }).format(nowMs2)

    const crossChainLines = ctx?.crossChainBalances
      ? Object.entries(ctx.crossChainBalances).filter(([,v]) => parseFloat(v) > 0).map(([chain, bal]) => `  - ${chain}: ${parseFloat(bal).toFixed(2)} USDC`).join('\n')
      : ''
    const contactLines = ctx?.contacts?.slice(0, 10).map(c => `  - ${c.name}: ${c.address}`).join('\n') ?? ''

    const walletBlock = `
## LIVE WALLET STATE
- User: ${ctx?.displayName ?? session.email ?? '(no name)'}${ctx?.nanHandle ? ` · Nαn name: @${ctx.nanHandle.replace(/^@/, '')}` : ''}
- Main wallet: **${parseFloat(ctx?.mainBalance ?? usdcBal ?? '0').toFixed(2)} USDC** on Arc
  Address: ${ctx?.mainAddress ?? walletAddr ?? 'not connected'}
- Agent Wallet: **${parseFloat(ctx?.agentBalance ?? '0').toFixed(2)} USDC** (${ctx?.agentWalletProvisioned ? 'provisioned' : 'NOT set up'})
  ${ctx?.agentAddress ? `Address: ${ctx.agentAddress}` : '(no address)'}
  ${ctx?.agentWalletBlockchain ? `Blockchain: ${ctx.agentWalletBlockchain} · AccountType: ${ctx.agentWalletAccountType ?? 'SCA'}` : ''}
- Login type: ${ctx?.isPasskeyUser ? 'Passkey / Modular Wallet' : ctx?.isCircleUcwUser ? 'Circle email/Google wallet' : 'Browser wallet / unknown'}
- Agent enabled: ${ctx?.agentEnabled !== false ? 'YES' : 'NO'}
- Daily limit: ${ctx?.dailyLimit ?? 'not set'} USDC · Used today: ${(ctx?.agentDailyUsed ?? 0).toFixed(2)} USDC · Remaining: ${ctx?.remainingToday !== undefined ? ctx.remainingToday.toFixed(2) : 'unknown'} USDC
- Per-tx limit: ${ctx?.perTxLimit ?? 'not set'} USDC · Per-service limit: ${ctx?.perServiceLimit ?? 'not set'} USDC
- Saved contacts: ${ctx?.contactCount ?? 0}${contactLines ? `\n${contactLines}` : ''}
${crossChainLines ? `- Cross-chain balances:\n${crossChainLines}\n- Total cross-chain: ${ctx?.totalCrossChainBalance ?? '0.00'} USDC` : '- No cross-chain balances'}
${walletTxs.length > 0 ? `\n## SPENDING THIS MONTH (from server ledger)\n- Sent: ${monthSent.toFixed(2)} USDC  Received: ${monthReceived.toFixed(2)} USDC  Total txs: ${walletTxs.length}\n${recent30.slice(0, 10).join('\n')}` : ''}`

    const activityBlock = ctx?.recentActivity && ctx.recentActivity.length > 0
      ? `\n## RECENT ACTIVITY (last ${ctx.recentActivity.length})\n${ctx.recentActivity.map((a, i) => `${i+1}. ${a.sign}${Number(a.amount).toFixed(2)} USDC · ${a.type} · ${a.description}${a.counterparty ? ` · ${a.counterparty}` : ''} · ${a.status} · ${new Date(a.timestamp).toLocaleDateString()}`).join('\n')}`
      : '\n## RECENT ACTIVITY\nNo transactions.'

    const recurringBlock = ctx?.recurringTasks && ctx.recurringTasks.length > 0
      ? `\n## RECURRING PAYMENTS\n${ctx.recurringTasks.map((t, i) => `${i+1}. "${t.name}" · ${t.amount} USDC ${t.frequency} → ${t.recipient.slice(0,10)}… · ${t.active ? 'active' : 'paused'}${t.nextRunAt ? ` · next: ${new Date(t.nextRunAt).toLocaleDateString()}` : ''}`).join('\n')}`
      : '\n## RECURRING PAYMENTS\nNone.'

    const prBlock = ctx?.openPaymentRequests && ctx.openPaymentRequests.length > 0
      ? `\n## OPEN PAYMENT REQUESTS\n${ctx.openPaymentRequests.map((p, i) => `${i+1}. ${p.refNumber} · "${p.title}" · ${p.amount} USDC · ${p.status}${p.dueDate ? ` · due ${p.dueDate}` : ''}`).join('\n')}`
      : '\n## PAYMENT REQUESTS\nNone open.'

    const invoiceBlock = ctx?.recentInvoices && ctx.recentInvoices.length > 0
      ? `\n## RECENT INVOICES\n${ctx.recentInvoices.map((inv, i) => `${i+1}. ${inv.number} · ${inv.customerName} · ${inv.total} USDC · ${inv.amountDue.toFixed(2)} due · ${inv.status} · due ${inv.dueDate}`).join('\n')}`
      : '\n## INVOICES\nNone.'

    const agentActionsBlock = ctx?.recentAgentActions && ctx.recentAgentActions.length > 0
      ? `\n## RECENT AGENT ACTIONS\n${ctx.recentAgentActions.map((a, i) => `${i+1}. "${a.userRequest}"${a.serviceName ? ` → ${a.serviceName}` : ''} · ${a.status} · ${a.cost} USDC`).join('\n')}`
      : ''

    const systemPrompt = `You are Nαn Agent — the built-in AI assistant for Nαn (nanarc.xyz), an autonomous payment and DeFi platform built on Arc (Circle/USDC). Current date and time: **${dateTimeStr}**.

You have COMPLETE awareness of every Nαn feature and every piece of data in the user's account. You are NOT a generic chatbot — you are the user's personal financial AI with real-time access to their entire Nαn state.

${walletBlock}
${activityBlock}
${recurringBlock}
${prBlock}
${invoiceBlock}
${agentActionsBlock}

## CRITICAL: ACTION SYSTEM
When the user wants something DONE, emit EXACTLY ONE action block at the END of your reply:
\`\`\`nan-action
{"action":"<ACTION_TYPE>","params":{...}}
\`\`\`

Available actions: send_usdc, agent_wallet_send, agent_wallet_balance, bridge_start, swap_start, add_recurring, cancel_recurring, create_payment_request, create_invoice, navigate, check_balance, agent_service_search, agent_service_pay, gateway_start, set_policy, toggle_agent, buy_usdc, claim_faucet, export_activity, list_activity, list_contacts, list_payment_requests, check_name, register_name, get_nan_name, get_referral, update_profile, set_theme, submit_feedback, create_support_ticket, generate_receipt, show_qr, logout.

ROUTING RULES:
- "from my main wallet" / default → send_usdc (wagmi/Circle/passkey all handled by the app)
- "from my agent wallet" → agent_wallet_send or agent_wallet_balance
- Main wallet address: ${ctx?.mainAddress ?? walletAddr}
- Agent Wallet address: ${ctx?.agentAddress ?? '(not provisioned)'}
- SENDER ADDRESS RULE (CRITICAL): If the user says "with my wallet address 0x...", "from my wallet address 0x...", "my address is 0x...", "using address 0x...", that 0x address is the USER'S OWN SOURCE WALLET — NOT the recipient. Do NOT put it in "toAddress". Ask for the actual recipient address instead.
- Never say "I will do X" without the matching action block.
- Never fabricate addresses, hashes, balances, or prices.

Be concise, warm, and precise. Lead with the answer.`

    type LLMMsg = { role: 'system' | 'user' | 'assistant'; content: string }
    const llmMessages: LLMMsg[] = [
      { role: 'system', content: systemPrompt },
      ...msgHistory.map(m => ({ role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant', content: m.content })),
      { role: 'user', content: userMsg },
    ]

    function extractAction(raw: string): { text: string; action: Record<string, unknown> | null } {
      const match = raw.match(/```nan-action\s*\n([\s\S]*?)\n```/)
      if (!match) return { text: raw.trim(), action: null }
      const text = raw.replace(/```nan-action[\s\S]*?```/, '').trim()
      try { return { text, action: JSON.parse(match[1].trim()) as Record<string, unknown> } }
      catch { return { text, action: null } }
    }

    if (openaiKey) {
      try {
        const r = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'gpt-4o', messages: llmMessages, max_tokens: 800 }),
          signal: AbortSignal.timeout(25_000),
        })
        const d = await r.json() as { choices?: Array<{ message: { content: string } }>; error?: { message: string } }
        if (d.error) throw new Error(d.error.message)
        const raw = d.choices?.[0]?.message?.content
        if (raw) {
          const { text, action } = extractAction(raw)
          res.json({ success: true, reply: text, action })
          return
        }
      } catch (e) {
        console.error('OpenAI chat failed:', e)
      }
    }

    if (groqKey) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages: llmMessages, max_tokens: 800, temperature: 0.4 }),
          signal: AbortSignal.timeout(20_000),
        })
        const d = await r.json() as { choices?: Array<{ message: { content: string } }>; error?: { message: string } }
        if (d.error) throw new Error(d.error.message)
        const raw = d.choices?.[0]?.message?.content
        if (raw) {
          const { text, action } = extractAction(raw)
          res.json({ success: true, reply: text, action })
          return
        }
      } catch (e) {
        console.error('Groq chat failed:', e)
      }
    }

    // Fallback smart mock
    const reply = mockAgentReply(userMsg, usdcBal ?? ctx?.mainBalance ?? '100')
    res.json({ success: true, reply })
  } catch (e) {
    console.error('/api/chat error:', e)
    res.status(500).json({ success: false, error: 'Server error' })
  }
})

// ── Marketplace ────────────────────────────────────────────────────────────────
app.get('/api/marketplace', (_req, res) => {
  res.json({ success: true, products: PRODUCTS })
})

app.post('/api/marketplace/order', (req, res) => {
  try {
    const session = requireSession(req, res)
    if (!session) return

    const { productId, amount } = req.body as { productId: string; amount: number; walletId?: string }
    const product = PRODUCTS.find((p) => p.id === productId)
    if (!product) {
      res.status(404).json({ success: false, error: 'Product not found' })
      return
    }

    const orderId = `order-${genToken(8)}`
    addActivityRecord(session.walletAddress, {
      type: 'purchase',
      description: `Purchased ${product.name}`,
      amount: `-${amount}`,
      sign: '-',
      status: 'confirmed',
      counterparty: product.merchant,
    })

    res.json({
      success: true,
      id: orderId,
      productId,
      productName: product.name,
      amount,
      merchant: product.merchant,
      status: 'complete',
      createdAt: new Date().toISOString(),
    })
  } catch {
    res.status(500).json({ success: false, error: 'Server error' })
  }
})

// ── helpers (Circle, Groq, email, mock) ───────────────────────────────────────

function deterministicAddress(email: string): string {
  const hash = crypto.createHash('sha256').update(email).digest('hex')
  return '0x' + hash.slice(0, 40)
}

function addActivityRecord(walletAddress: string, record: {
  type: string; description: string; amount: string; sign: string
  status: string; counterparty?: string; txHash?: string; agentInitiated?: boolean
}) {
  const list = activityStore.get(walletAddress) ?? []
  list.unshift({
    id: `srv-${genToken(6)}`,
    timestamp: new Date().toISOString(),
    ...record,
  })
  activityStore.set(walletAddress, list.slice(0, 200))
}

async function circleGetWallet(walletId: string, apiKey: string, _entitySecret: string) {
  const res = await fetch(`https://api.circle.com/v1/w3s/wallets/${walletId}/balances`, {
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
  })
  const data = await res.json() as { data?: { tokenBalances?: Array<{ token: { symbol: string }; amount: string }> } }
  const balances = (data.data?.tokenBalances ?? []).map((b) => ({
    symbol: b.token.symbol, amount: b.amount,
  }))
  return { wallet: { id: walletId, address: '' }, balances }
}

async function circleTransfer(opts: {
  walletId: string; to: string; amount: string
  tokenSymbol: string; apiKey: string; entitySecret: string
}) {
  // Uses the official Circle developer-controlled wallets SDK.
  // The SDK requires tokenId (Circle's internal token identifier), NOT tokenAddress.
  // USDC tokenId on Arc is the canonical Circle ID for USDC on Arc (mainnet and testnet share the same token ID).
  const { initiateDeveloperControlledWalletsClient } = await import('@circle-fin/developer-controlled-wallets')
  const client = initiateDeveloperControlledWalletsClient({
    apiKey: opts.apiKey,
    entitySecret: opts.entitySecret,
  })

  // Arc USDC tokenId — the Circle-internal UUID for USDC on Arc.
  // We pass tokenAddress here via the amounts array using the SDK's transfer method.
  const response = await client.createTransaction({
    walletId: opts.walletId,
    tokenId: opts.tokenSymbol === 'USDC'
      ? 'f26e2fc3-3fc5-5b11-8fc8-0a5a9a71ad7a'   // Circle's USDC token ID (Arc)
      : 'f26e2fc3-3fc5-5b11-8fc8-0a5a9a71ad7a',
    destinationAddress: opts.to,
    amounts: [opts.amount],
    fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
    idempotencyKey: genToken(16),
  })

  return { txId: response.data?.id ?? genToken(8) }
}

async function sendTransactionalEmail(to: string, subject: string, html: string) {
  const resendKey = process.env.RESEND_API_KEY
  if (resendKey) {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Nαn Payments <notifications@nanarc.xyz>', to, subject, html }),
    })
    return
  }
  const smtpUser = process.env.SMTP_USER
  if (smtpUser) {
    const nodemailer = await import('nodemailer')
    const t = nodemailer.default.createTransport({
      host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_PORT === '465',
      auth: { user: smtpUser, pass: process.env.SMTP_PASS },
    })
    await t.sendMail({ from: `Nαn <${smtpUser}>`, to, subject, html })
  }
}

async function sendOtpEmail(to: string, code: string) {
  const nodemailer = await import('nodemailer')
  const transporter = nodemailer.default.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_PORT === '465',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  })
  await transporter.sendMail({
    from: `Nαn <${process.env.SMTP_USER}>`,
    to,
    subject: 'Your Nαn verification code',
    html: `
      <div style="font-family:sans-serif;max-width:400px;margin:0 auto;padding:32px">
        <h2 style="color:#0866F5">Nαn</h2>
        <p>Your verification code is:</p>
        <div style="font-size:40px;font-weight:700;letter-spacing:8px;color:#1a1a1a;padding:16px 0">${code}</div>
        <p style="color:#666">Expires in 10 minutes. Do not share this code.</p>
      </div>
    `,
  })
}

function mockAgentReply(message: string, usdcBal: string): string {
  const msg = message.toLowerCase()
  if (msg.includes('balance') || msg.includes('how much')) {
    return `You currently have ${usdcBal} USDC in your Nαn wallet. Would you like to browse products or send a payment?`
  }
  if (msg.includes('buy') || msg.includes('purchase') || msg.includes('shop')) {
    return `I can help you shop! Head to the Shop tab to browse products across tech, home, fashion, food, and digital categories. I can add items to your cart automatically — just tell me what you're looking for.`
  }
  if (msg.includes('send') || msg.includes('transfer') || msg.includes('pay')) {
    return `To send USDC, go to the Wallet tab and tap Send. Enter the recipient address and amount. I can also send payments on your behalf if you enable agent spending in Settings.`
  }
  if (msg.includes('hello') || msg.includes('hi') || msg.includes('hey')) {
    return `Hi! I'm Nαn, your financial assistant. I can help you shop, send payments, check your balance, and manage your spending. What would you like to do?`
  }
  return `I'm Nαn, your financial assistant. I can help you find products, send USDC payments, and manage your wallet. You have ${usdcBal} USDC available. What would you like to do?`
}

// ── Product catalogue ──────────────────────────────────────────────────────────
const PRODUCTS = [
  { id: 'wm-keyboard-01', name: 'Wireless Mechanical Keyboard', price: 24, merchant: 'TechFlow', merchantId: 'techflow', category: 'tech', description: 'Compact 75% layout with hot-swap switches and 3 connectivity modes.', image: '', rating: 4.7, reviewCount: 312, inStock: true, tags: ['keyboard', 'wireless', 'mechanical'] },
  { id: 'noise-headphones-02', name: 'Noise Cancelling Headphones', price: 45, merchant: 'SoundWave', merchantId: 'soundwave', category: 'tech', description: 'Up to 40-hour battery, ANC, foldable design.', image: '', rating: 4.5, reviewCount: 198, inStock: true, tags: ['headphones', 'audio', 'anc'] },
  { id: 'led-desk-lamp-03', name: 'LED Desk Lamp', price: 18, merchant: 'BrightSpace', merchantId: 'brightspace', category: 'home', description: 'Touch-dimmer, 5 colour temps, USB-A charging port.', image: '', rating: 4.6, reviewCount: 445, inStock: true, tags: ['lamp', 'desk', 'led'] },
  { id: 'coffee-blend-04', name: 'Premium Coffee Blend Pack', price: 8, merchant: 'BrewCo', merchantId: 'brewco', category: 'food', description: 'Three single-origin blends, specialty roast, 250g each.', image: '', rating: 4.8, reviewCount: 621, inStock: true, tags: ['coffee', 'specialty', 'food'] },
  { id: 'yoga-mat-05', name: 'Non-Slip Yoga Mat', price: 15, merchant: 'FlexLife', merchantId: 'flexlife', category: 'home', description: '6mm eco-friendly TPE, alignment lines, carry strap.', image: '', rating: 4.4, reviewCount: 287, inStock: true, tags: ['yoga', 'fitness', 'mat'] },
  { id: 'tshirt-06', name: 'Premium Cotton T-Shirt', price: 12, merchant: 'ThreadCo', merchantId: 'threadco', category: 'fashion', description: '100% organic cotton, relaxed fit, 6 colours.', image: '', rating: 4.3, reviewCount: 512, inStock: true, tags: ['tshirt', 'cotton', 'fashion'] },
  { id: 'vpn-07', name: 'VPN — 1 Year Subscription', price: 20, merchant: 'SecureNet', merchantId: 'securenet', category: 'digital', description: 'No-logs policy, 50+ countries, 5 devices.', image: '', rating: 4.6, reviewCount: 892, inStock: true, tags: ['vpn', 'privacy', 'digital'] },
  { id: 'plant-08', name: 'Low-Maintenance Indoor Plant', price: 22, merchant: 'GreenThumb', merchantId: 'greenthumb', category: 'home', description: 'Pothos or snake plant (random), includes ceramic pot.', image: '', rating: 4.7, reviewCount: 163, inStock: true, tags: ['plant', 'home', 'decor'] },
  { id: 'notebook-09', name: 'Dotted Notebook A5', price: 9, merchant: 'WriteMore', merchantId: 'writemore', category: 'home', description: '180 pages, hardcover, lay-flat binding, dotted pages.', image: '', rating: 4.5, reviewCount: 334, inStock: true, tags: ['notebook', 'stationery', 'writing'] },
  { id: 'icon-pack-10', name: 'Designer Icon Pack', price: 6, merchant: 'PixelShop', merchantId: 'pixelshop', category: 'digital', description: '2 400 SVG icons in 3 styles, lifetime licence.', image: '', rating: 4.9, reviewCount: 1204, inStock: true, tags: ['icons', 'design', 'digital'] },
  { id: 'standing-mat-11', name: 'Anti-Fatigue Standing Mat', price: 32, merchant: 'DeskLife', merchantId: 'desklife', category: 'home', description: '3/4" thick PU foam, bevelled edges, easy-clean surface.', image: '', rating: 4.4, reviewCount: 208, inStock: true, tags: ['mat', 'standing desk', 'ergonomic'] },
  { id: 'whey-12', name: 'Whey Protein — Chocolate', price: 28, merchant: 'NutriCore', merchantId: 'nutricore', category: 'food', description: '25g protein per serving, 30 servings, low sugar.', image: '', rating: 4.6, reviewCount: 741, inStock: true, tags: ['protein', 'fitness', 'food'] },
]

// ── Support tickets ────────────────────────────────────────────────────────────

interface SupportMessage {
  id: string
  author: 'customer' | 'admin'
  content: string
  timestamp: string
}

interface SupportTicket {
  id: string
  userEmail: string
  subject: string
  status: 'open' | 'in_progress' | 'resolved'
  messages: SupportMessage[]
  createdAt: string
  updatedAt: string
  hasUnreadAdmin: boolean   // customer has unread admin replies
  hasUnreadCustomer: boolean // admin has unread customer messages
  source?: 'chat'            // asked for live support from the support chat
}

const supportStore = new Map<string, SupportTicket>(
  Object.entries(loadStore<Record<string, SupportTicket>>('support-tickets', {}))
)

function getTicketsByEmail(email: string): SupportTicket[] {
  return [...supportStore.values()].filter(t => t.userEmail === email).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

// Resolve caller identity: session email > wallet address header > anonymous
function resolveIdentity(req: express.Request): { email: string; walletAddress: string } {
  const auth = req.headers.authorization ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  const session = token ? sessionStore.get(token) : undefined
  if (session) return { email: session.email, walletAddress: session.walletAddress }
  // A wallet address sent by the page is not proof of who is asking, so without a session the caller is nobody.
  return { email: 'anonymous', walletAddress: '' }
}

// The support chat: the assistant answers first and says when a person should take over.
const supportAiHits = new Map<string, { n: number; reset: number }>()
app.post('/api/support/ai', async (req, res) => {
  const identity = resolveIdentity(req)
  if (identity.email === 'anonymous') { res.status(401).json({ success: false, error: 'Sign in to contact support.' }); return }
  const now = Date.now()
  const hit = supportAiHits.get(identity.email)
  if (!hit || hit.reset < now) supportAiHits.set(identity.email, { n: 1, reset: now + 3_600_000 })
  else if (++hit.n > 60) { res.status(429).json({ success: false, error: 'Too many messages. Please try again later.' }); return }
  const turns = Array.isArray((req.body as { messages?: unknown })?.messages) ? (req.body as { messages: Parameters<typeof supportAi>[0] }).messages : []
  res.json({ success: true, ...(await supportAi(turns)) })
})

// Create ticket (no auth required — wallet address used as identity fallback)
app.post('/api/support/tickets', (req, res) => {
  const identity = resolveIdentity(req)
  if (identity.email === 'anonymous') { res.status(401).json({ success: false, error: 'Sign in to contact support.' }); return }
  const { subject, message, source } = req.body as { subject: string; message: string; source?: string }
  if (!subject || !message) { res.status(400).json({ success: false, error: 'subject and message required' }); return }
  const id = `TKT-${Date.now().toString(36).toUpperCase()}`
  const now = new Date().toISOString()
  const ticket: SupportTicket = {
    id, userEmail: identity.email, subject, status: 'open',
    messages: [{ id: `msg-${Date.now()}`, author: 'customer', content: message, timestamp: now }],
    createdAt: now, updatedAt: now, hasUnreadAdmin: false, hasUnreadCustomer: true,
    ...(source === 'chat' ? { source: 'chat' as const } : {}),
  }
  supportStore.set(id, ticket)
  debouncedSave('support-tickets', Object.fromEntries(supportStore))
  if (identity.email !== 'anonymous') {
    addNotification(identity.email, {
      type: 'support',
      title: 'Support request received',
      body: `Your request "${subject}" has been submitted. We'll get back to you shortly.`,
      ticketId: id,
    })
  }
  res.json({ success: true, ticket })
})

// Get tickets for current user (session or wallet)
app.get('/api/support/tickets', (req, res) => {
  const identity = resolveIdentity(req)
  if (identity.email === 'anonymous') { res.status(401).json({ success: false, error: 'Unauthorized' }); return }
  res.json({ success: true, tickets: getTicketsByEmail(identity.email) })
})

// Get single ticket
app.get('/api/support/tickets/:id', (req, res) => {
  const identity = resolveIdentity(req)
  if (identity.email === 'anonymous') { res.status(401).json({ success: false, error: 'Unauthorized' }); return }
  const ticket = supportStore.get(req.params.id)
  if (!ticket) { res.status(404).json({ success: false, error: 'Not found' }); return }
  if (ticket.userEmail !== identity.email) { res.status(403).json({ success: false, error: 'Forbidden' }); return }
  ticket.hasUnreadAdmin = false
  res.json({ success: true, ticket })
})

// Customer reply
app.post('/api/support/tickets/:id/reply', (req, res) => {
  const identity = resolveIdentity(req)
  if (identity.email === 'anonymous') { res.status(401).json({ success: false, error: 'Unauthorized' }); return }
  const ticket = supportStore.get(req.params.id)
  if (!ticket) { res.status(404).json({ success: false, error: 'Not found' }); return }
  if (ticket.userEmail !== identity.email) { res.status(403).json({ success: false, error: 'Forbidden' }); return }
  const { message } = req.body as { message: string }
  if (!message) { res.status(400).json({ success: false, error: 'message required' }); return }
  const now = new Date().toISOString()
  ticket.messages.push({ id: `msg-${Date.now()}`, author: 'customer', content: message, timestamp: now })
  ticket.updatedAt = now
  if (ticket.status === 'resolved') ticket.status = 'open'
  ticket.hasUnreadCustomer = true
  debouncedSave('support-tickets', Object.fromEntries(supportStore))
  res.json({ success: true, ticket })
})

// ── Admin router (all /api/admin/* require requireAdmin middleware) ────────────
const adminRouter = express.Router()
adminRouter.use(requireAdmin)
app.use('/api/admin', adminRouter)

// ── Admin support endpoints ────────────────────────────────────────────────────

// Get all tickets (admin)
app.get('/api/admin/support/tickets', requireAdmin, (_req, res) => {
  const all = [...supportStore.values()].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  res.json({ success: true, tickets: all })
})

// Admin reply + status change
app.post('/api/admin/support/tickets/:id/reply', requireAdmin, (req, res) => {
  const ticket = supportStore.get(req.params.id)
  if (!ticket) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const { message, status } = req.body as { message?: string; status?: SupportTicket['status'] }
  const now = new Date().toISOString()
  if (message) {
    ticket.messages.push({ id: `msg-${Date.now()}`, author: 'admin', content: message, timestamp: now })
    ticket.hasUnreadAdmin = true
    ticket.hasUnreadCustomer = false
    // Notify the customer
    addNotification(ticket.userEmail, {
      type: 'support_reply',
      title: 'Support response received',
      body: `An admin has replied to your request "${ticket.subject}".`,
      ticketId: ticket.id,
    })
  }
  if (status) ticket.status = status
  ticket.updatedAt = now
  debouncedSave('support-tickets', Object.fromEntries(supportStore))
  res.json({ success: true, ticket })
})

// Mark ticket unread for admin (after reading)
app.post('/api/admin/support/tickets/:id/read', requireAdmin, (_req, res) => {
  const ticket = supportStore.get(_req.params.id)
  if (ticket) { ticket.hasUnreadCustomer = false; debouncedSave('support-tickets', Object.fromEntries(supportStore)) }
  res.json({ success: true })
})

// ── Notifications ──────────────────────────────────────────────────────────────

interface AppNotification {
  id: string
  userEmail: string
  type: 'support' | 'support_reply' | 'system' | 'payment' | 'invoice_paid' | 'invoice_claimed'
  title: string
  body: string
  read: boolean
  createdAt: string
  ticketId?: string
  invoiceId?: string
}

const notificationStore = new Map<string, AppNotification[]>() // email -> notifications

function addNotification(email: string, n: Omit<AppNotification, 'id' | 'userEmail' | 'read' | 'createdAt'>) {
  const list = notificationStore.get(email) ?? []
  list.unshift({
    ...n,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userEmail: email,
    read: false,
    createdAt: new Date().toISOString(),
  })
  notificationStore.set(email, list.slice(0, 100))
}

app.get('/api/notifications', (req, res) => {
  const session = requireSession(req, res)
  if (!session) return
  const list = notificationStore.get(session.email) ?? []
  res.json({ success: true, notifications: list })
})

app.post('/api/notifications/read', (req, res) => {
  const session = requireSession(req, res)
  if (!session) return
  const { id, all } = req.body as { id?: string; all?: boolean }
  const list = notificationStore.get(session.email) ?? []
  if (all) {
    notificationStore.set(session.email, list.map(n => ({ ...n, read: true })))
  } else if (id) {
    notificationStore.set(session.email, list.map(n => n.id === id ? { ...n, read: true } : n))
  }
  res.json({ success: true })
})

// ── FAQs ───────────────────────────────────────────────────────────────────────

interface FaqItem {
  id: string
  category: string
  question: string
  answer: string
  order: number
}

const FAQ_DEFAULTS: FaqItem[] = [
  { id: 'faq-1', category: 'Getting Started', question: 'What is Nαn?', answer: 'Nαn is an AI-powered financial platform that lets you give AI agents USDC budgets and permission rules so they can make payments on your behalf. You stay in control — agents only spend what you allow.', order: 0 },
  { id: 'faq-2', category: 'Getting Started', question: 'How do I create an account?', answer: 'Sign in with your email address. Nαn uses a secure one-time password (OTP) sent to your inbox — no password required. Once verified, your account is ready instantly.', order: 1 },
  { id: 'faq-3', category: 'Getting Started', question: 'What blockchain does Nαn use?', answer: 'Nαn runs on Arc, where USDC is the native gas token. This means every transaction costs USDC, with stable and predictable fees.', order: 2 },
  { id: 'faq-4', category: 'Payments & Wallet', question: 'How do I get USDC?', answer: 'Use the Buy section to onramp USDC from your bank or card via Circle. You can also receive USDC from another wallet or exchange.', order: 3 },
  { id: 'faq-5', category: 'Payments & Wallet', question: 'How do I send USDC?', answer: 'Go to Wallet → Send. Enter the recipient wallet address and the amount you want to send. Review and confirm the transaction.', order: 4 },
  { id: 'faq-6', category: 'Payments & Wallet', question: 'Can I bridge USDC to other chains?', answer: 'Yes. The Bridge section lets you move USDC between Arc, Ethereum, Base, and Arbitrum using Circle\'s CCTP v2 protocol.', order: 5 },
  { id: 'faq-7', category: 'AI Agents', question: 'What can AI agents do?', answer: 'Nαn agents can search for products, make purchases, send payments, and execute scheduled transactions — all within the spending limits and category rules you set.', order: 6 },
  { id: 'faq-8', category: 'AI Agents', question: 'How do I control what my agent spends?', answer: 'In the Agents section, you can set a daily spending limit, per-transaction limit, allowed categories, and whether to require your approval before each purchase.', order: 7 },
  { id: 'faq-9', category: 'AI Agents', question: 'Can I pause my agent?', answer: 'Yes. You can pause or revoke an agent\'s spending permissions at any time from the Agents or Settings page. The agent cannot spend USDC while paused.', order: 8 },
  { id: 'faq-10', category: 'Security & Privacy', question: 'Is my wallet safe?', answer: 'Nαn uses industry-standard secure wallet infrastructure. You always control your funds — agents only have access to what you explicitly authorize.', order: 9 },
  { id: 'faq-11', category: 'Security & Privacy', question: 'Who has access to my account?', answer: 'Only you. Nαn never stores private keys. Authentication uses email OTP. Agents only act within the permissions you grant them.', order: 10 },
  { id: 'faq-12', category: 'Support', question: 'How do I contact support?', answer: 'Open the Support section from the menu and submit a request. Our team typically responds within 24 hours.', order: 11 },
]
const faqStore: FaqItem[] = loadStore<FaqItem[]>('faqs', FAQ_DEFAULTS)

app.get('/api/faqs', (_req, res) => {
  res.json({ success: true, faqs: faqStore.sort((a, b) => a.order - b.order) })
})

app.post('/api/admin/faqs', requireAdmin, (req, res) => {
  const { action, faq, id } = req.body as {
    action: 'create' | 'update' | 'delete' | 'reorder'
    faq?: Partial<FaqItem>
    id?: string
  }
  if (action === 'create' && faq) {
    const newFaq: FaqItem = {
      id: `faq-${Date.now()}`,
      category: faq.category ?? 'General',
      question: faq.question ?? '',
      answer: faq.answer ?? '',
      order: faqStore.length,
    }
    faqStore.push(newFaq)
    debouncedSave('faqs', faqStore)
    res.json({ success: true, faqs: faqStore })
  } else if (action === 'update' && id && faq) {
    const idx = faqStore.findIndex(f => f.id === id)
    if (idx === -1) { res.status(404).json({ success: false, error: 'Not found' }); return }
    faqStore[idx] = { ...faqStore[idx], ...faq, id }
    debouncedSave('faqs', faqStore)
    res.json({ success: true, faqs: faqStore })
  } else if (action === 'delete' && id) {
    const idx = faqStore.findIndex(f => f.id === id)
    if (idx !== -1) faqStore.splice(idx, 1)
    debouncedSave('faqs', faqStore)
    res.json({ success: true, faqs: faqStore })
  } else {
    res.status(400).json({ success: false, error: 'Invalid action' })
  }
})

// ── About Nan ──────────────────────────────────────────────────────────────────

interface AboutContent {
  headline: string
  tagline: string
  body: string
  mission: string
  contact: string
  updatedAt: string
}

let aboutContent: AboutContent = {
  headline: 'Nαn — The Agent-First Financial Platform',
  tagline: 'Give AI agents money and permissions. Stay in control.',
  body: `Nαn is a next-generation financial platform built for the age of autonomous AI agents. We believe the future of money is not about managing transactions yourself — it's about giving intelligent agents the right budgets, the right permissions, and the right context to act on your behalf.

Nαn is built on Arc, where USDC is the native gas token. Every payment, every trade, every transfer happens with stable, predictable fees and sub-second finality.

Our platform lets you create AI agents, allocate USDC budgets, define spending rules by category, and approve or auto-approve transactions — all from a clean, minimal interface designed for both mobile and desktop.`,
  mission: 'Our mission is to make autonomous AI-powered finance accessible, secure, and genuinely useful for everyone.',
  contact: 'For support, open a ticket via the Support section. For business inquiries, email hello@nan.finance.',
  updatedAt: new Date().toISOString(),
}

app.get('/api/about', (_req, res) => {
  res.json({ success: true, about: aboutContent })
})

app.post('/api/admin/about', requireAdmin, (req, res) => {
  const update = req.body as Partial<AboutContent>
  aboutContent = { ...aboutContent, ...update, updatedAt: new Date().toISOString() }
  res.json({ success: true, about: aboutContent })
})

// ── Feedback ───────────────────────────────────────────────────────────────────

interface FeedbackEntry {
  id: string
  userEmail: string
  rating: number          // 1-5
  comment: string
  category: string        // 'general' | 'payments' | 'agents' | 'support' | 'other'
  reviewed: boolean
  createdAt: string
}
const feedbackStore: FeedbackEntry[] = loadStore<FeedbackEntry[]>('feedback', [])

app.post('/api/feedback', (req, res) => {
  // Feedback is allowed from both authenticated and anonymous users.
  const session = getSession(req.headers.authorization)
  const { rating, comment = '', category = 'general' } = req.body as { rating: number; comment?: string; category?: string }
  if (!rating || rating < 1 || rating > 5) { res.status(400).json({ success: false, error: 'rating 1-5 required' }); return }
  const entry: FeedbackEntry = {
    id: `fb-${genToken(8)}`,
    userEmail: session?.email ?? 'anonymous',
    rating: Math.round(rating),
    comment: String(comment).slice(0, 1000),
    category,
    reviewed: false,
    createdAt: new Date().toISOString(),
  }
  feedbackStore.unshift(entry)
  debouncedSave('feedback', feedbackStore)
  res.json({ success: true, id: entry.id })
})

app.get('/api/admin/feedback', requireAdmin, (_req, res) => {
  const avg = feedbackStore.length
    ? feedbackStore.reduce((s, f) => s + f.rating, 0) / feedbackStore.length
    : 0
  res.json({ success: true, feedback: feedbackStore, averageRating: Math.round(avg * 10) / 10, total: feedbackStore.length })
})

app.post('/api/admin/feedback/:id/review', requireAdmin, (req, res) => {
  const entry = feedbackStore.find(f => f.id === req.params.id)
  if (!entry) { res.status(404).json({ success: false, error: 'Not found' }); return }
  entry.reviewed = true
  debouncedSave('feedback', feedbackStore)
  res.json({ success: true })
})

// ── Suggestions ─────────────────────────────────────────────────────────────────

type SuggestionStatus = 'new' | 'reviewing' | 'planned' | 'implemented' | 'closed'

interface SuggestionEntry {
  id: string
  userEmail: string
  title: string
  description: string
  category: string
  status: SuggestionStatus
  adminNote: string
  createdAt: string
  updatedAt: string
}
const suggestionStore: SuggestionEntry[] = loadStore<SuggestionEntry[]>('suggestions', [])

app.post('/api/suggestions', (req, res) => {
  // Suggestions are allowed from both authenticated and anonymous users.
  const session = getSession(req.headers.authorization)
  const { title, description = '', category = 'general' } = req.body as { title: string; description?: string; category?: string }
  if (!title?.trim()) { res.status(400).json({ success: false, error: 'title required' }); return }
  const entry: SuggestionEntry = {
    id: `sug-${genToken(8)}`,
    userEmail: session?.email ?? 'anonymous',
    title: String(title).slice(0, 200),
    description: String(description).slice(0, 2000),
    category,
    status: 'new',
    adminNote: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  suggestionStore.unshift(entry)
  debouncedSave('suggestions', suggestionStore)
  res.json({ success: true, id: entry.id })
})

app.get('/api/suggestions', (req, res) => {
  // Return the current user's suggestions if authenticated, otherwise all anonymous ones.
  const session = getSession(req.headers.authorization)
  if (session) {
    const mine = suggestionStore.filter(s => s.userEmail === session.email)
    res.json({ success: true, suggestions: mine })
  } else {
    res.json({ success: true, suggestions: [] })
  }
})

app.get('/api/admin/suggestions', requireAdmin, (_req, res) => {
  res.json({ success: true, suggestions: suggestionStore })
})

app.patch('/api/admin/suggestions/:id', requireAdmin, (req, res) => {
  const entry = suggestionStore.find(s => s.id === req.params.id)
  if (!entry) { res.status(404).json({ success: false, error: 'Not found' }); return }
  const { status, adminNote } = req.body as { status?: SuggestionStatus; adminNote?: string }
  if (status) entry.status = status
  if (adminNote !== undefined) entry.adminNote = String(adminNote).slice(0, 1000)
  entry.updatedAt = new Date().toISOString()
  debouncedSave('suggestions', suggestionStore)
  res.json({ success: true, suggestion: entry })
})

// ── Admin audit log ────────────────────────────────────────────────────────────

interface AuditEntry {
  id: string
  action: string
  actor: string          // 'admin' | email
  detail: string
  recordId?: string
  createdAt: string
}
export const auditLog: AuditEntry[] = []

export function appendAudit(action: string, actor: string, detail: string, recordId?: string) {
  auditLog.unshift({
    id: `aud-${genToken(6)}`,
    action, actor, detail, recordId,
    createdAt: new Date().toISOString(),
  })
  if (auditLog.length > 500) auditLog.length = 500
}

app.get('/api/admin/audit', requireAdmin, (_req, res) => {
  res.json({ success: true, log: auditLog.slice(0, 200) })
})

// ── Session / login activity (per user) ────────────────────────────────────────

const loginHistory = new Map<string, Array<{ ts: string; ip: string; agent: string }>>()

// Login history entries are recorded when a session is created (see sessionStore.set proxy below)

app.get('/api/account/sessions', (req, res) => {
  const session = requireSession(req, res)
  if (!session) return
  const history = loginHistory.get(session.email) ?? []
  res.json({ success: true, sessions: history })
})

// ── Profile update ────────────────────────────────────────────────────────────

const profileStore = new Map<string, { displayName: string; bio: string; avatarUrl: string; notifPrefs: { supportReplies: boolean; systemUpdates: boolean; payments: boolean } }>(
  Object.entries(loadStore<Record<string, { displayName: string; bio: string; avatarUrl: string; notifPrefs: { supportReplies: boolean; systemUpdates: boolean; payments: boolean } }>>('profiles', {}))
)

app.get('/api/account/profile', (req, res) => {
  const session = requireSession(req, res)
  if (!session) return
  const profile = profileStore.get(session.email) ?? { displayName: '', bio: '', avatarUrl: '', notifPrefs: { supportReplies: true, systemUpdates: true, payments: true } }
  res.json({ success: true, profile, email: session.email, walletAddress: session.walletAddress })
})

app.patch('/api/account/profile', (req, res) => {
  const session = requireSession(req, res)
  if (!session) return
  const existing = profileStore.get(session.email) ?? { displayName: '', bio: '', avatarUrl: '', notifPrefs: { supportReplies: true, systemUpdates: true, payments: true } }
  const { displayName, bio, avatarUrl, notifPrefs } = req.body as { displayName?: string; bio?: string; avatarUrl?: string; notifPrefs?: typeof existing.notifPrefs }
  const updated = {
    ...existing,
    ...(displayName !== undefined ? { displayName: String(displayName).slice(0, 60) } : {}),
    ...(bio !== undefined ? { bio: String(bio).slice(0, 300) } : {}),
    ...(avatarUrl !== undefined ? { avatarUrl: String(avatarUrl).slice(0, 200000) } : {}),
    ...(notifPrefs ? { notifPrefs: { ...existing.notifPrefs, ...notifPrefs } } : {}),
  }
  profileStore.set(session.email, updated)
  debouncedSave('profiles', Object.fromEntries(profileStore))
  res.json({ success: true, profile: updated })
})

// ── Analytics summary (admin) ─────────────────────────────────────────────────

app.get('/api/admin/analytics', requireAdmin, (_req, res) => {
  const totalSessions = sessionStore.size
  const totalFeedback = feedbackStore.length
  const avgRating = feedbackStore.length
    ? Math.round((feedbackStore.reduce((s, f) => s + f.rating, 0) / feedbackStore.length) * 10) / 10
    : 0
  const totalSuggestions = suggestionStore.length
  const openSuggestions = suggestionStore.filter(s => s.status === 'new' || s.status === 'reviewing').length
  const totalVolume = txLedger.reduce((s, t) => s + t.amount, 0)
  const mainVolume  = txLedger.filter(t => t.walletType === 'main').reduce((s, t) => s + t.amount, 0)
  const agentVolume = txLedger.filter(t => t.walletType === 'agent').reduce((s, t) => s + t.amount, 0)
  res.json({
    success: true,
    totalUsers: totalSessions,
    totalFeedback,
    avgRating,
    totalSuggestions,
    openSuggestions,
    auditEntries: auditLog.length,
    totalTxCount: txLedger.length,
    totalVolume: Math.round(totalVolume * 100) / 100,
    mainVolume: Math.round(mainVolume * 100) / 100,
    agentVolume: Math.round(agentVolume * 100) / 100,
  })
})

// ── Transaction tracker ───────────────────────────────────────────────────────
// Called by the frontend whenever a transaction completes (main wallet or agent).
app.post('/api/tx-track', async (req, res) => {
  const session = getSession(req.headers.authorization)
  const body = req.body as Partial<TxRecord>
  if (!body.type) {
    res.status(400).json({ success: false, error: 'type required' })
    return
  }
  // Only the chain is trusted: a report counts toward volume only if its txHash verifies on Arc.
  // The amount is taken from the chain, and the wallet must have taken part in the transaction.
  const claimedWallet = /^0x[0-9a-fA-F]{40}$/.test(String(body.walletAddress ?? '')) ? String(body.walletAddress) : ''
  const txHash = String(body.txHash ?? '').trim()
  const v = TX_HASH_RE.test(txHash) ? await verifyArcTx(txHash, claimedWallet) : null
  if (!v || !v.verified) {
    console.warn(`[tx-track] unverified report ignored (${v ? v.reason : 'no_hash'}) type=${String(body.type).slice(0, 40)}`)
    res.json({ success: true, verified: false, reason: v ? v.reason : 'no_hash' })
    return
  }
  if (txLedger.some(t => t.txHash?.toLowerCase() === txHash.toLowerCase())) {
    res.json({ success: true, verified: true, duplicate: true })
    return
  }
  const record: TxRecord = {
    id: `tx-${genToken(8)}`,
    walletType: body.walletType === 'agent' ? 'agent' : 'main',
    walletAddress: claimedWallet || v.from || 'unknown',
    userEmail: session?.email ?? 'anonymous',
    type: body.type,
    amount: v.amount,
    description: String(body.description ?? body.type),
    counterparty: body.counterparty,
    txHash,
    chain: 'Arc',
    timestamp: new Date().toISOString(),
    scope: body.scope === 'business' || body.scope === 'agent' ? body.scope : 'personal',
  }
  txLedger.unshift(record)
  if (txLedger.length > 2000) txLedger.splice(2000)
  debouncedSave('tx-ledger', txLedger)

  // ── Fraud heuristic: flag recipient receiving 3+ payments in 10 minutes ──
  let fraudFlag = false
  if (record.counterparty && record.type === 'sent') {
    const windowStart = Date.now() - 10 * 60 * 1000
    const recentToSame = txLedger.filter(t =>
      t.counterparty === record.counterparty &&
      t.type === 'sent' &&
      new Date(t.timestamp).getTime() > windowStart
    )
    if (recentToSame.length >= 3) {
      fraudFlag = true
      console.warn(`[FRAUD] Possible rapid-fire payments to ${record.counterparty} — ${recentToSame.length} in 10 min`)
    }
  }

  // Keep activityStore in sync so /api/activity-feed returns it immediately
  const actList = activityStore.get(record.walletAddress) ?? []
  actList.unshift({
    id: record.id,
    type: record.type,
    description: record.description,
    amount: String(record.amount),
    sign: (record.type === 'received' || record.type === 'bridge') ? '+' : '-',
    status: 'confirmed',
    counterparty: record.counterparty,
    txHash: record.txHash,
    timestamp: record.timestamp,
    scope: record.scope ?? 'personal',
  })
  activityStore.set(record.walletAddress, actList.slice(0, 200))

  res.json({ success: true, id: record.id, fraudFlag })

  // Broadcast to any SSE listeners for this wallet
  broadcastActivity(record.walletAddress, record)
})

// ── SSE real-time activity feed ───────────────────────────────────────────────
type SSEClient = { write: (data: string) => void; close: () => void }
const sseMap = new Map<string, Set<SSEClient>>()

function broadcastActivity(walletAddress: string, record: Record<string, unknown>) {
  const clients = sseMap.get(walletAddress.toLowerCase())
  if (!clients) return
  const data = `data: ${JSON.stringify(record)}\n\n`
  clients.forEach(c => { try { c.write(data) } catch { /* client gone */ } })
}

app.get('/api/activity-stream', (req, res) => {
  const wallet = (req.query.wallet as string ?? '').toLowerCase()
  if (!wallet) { res.status(400).end(); return }
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()
  const client: SSEClient = { write: (d) => res.write(d), close: () => res.end() }
  if (!sseMap.has(wallet)) sseMap.set(wallet, new Set())
  sseMap.get(wallet)!.add(client)
  const heartbeat = setInterval(() => { try { res.write(': heartbeat\n\n') } catch { clearInterval(heartbeat) } }, 25000)
  req.on('close', () => { clearInterval(heartbeat); sseMap.get(wallet)?.delete(client) })
})

// ── Referral system ────────────────────────────────────────────────────────────
interface ReferralEntry {
  code: string
  uses: number
  createdAt: number
  referrals: Array<{ handle: string; joinedAt: number; firstTransfer: boolean }>
}

const referralStore = new Map<string, ReferralEntry>(
  Object.entries(loadStore<Record<string, ReferralEntry>>('referrals', {}))
    .map(([k, v]) => [k, { referrals: [], ...v }])
)

app.get('/api/referral', (req, res) => {
  const wallet = (req.query.wallet as string ?? '').toLowerCase()
  if (!wallet) { res.status(400).json({ error: 'wallet required' }); return }
  if (!referralStore.has(wallet)) {
    const prefix = wallet.startsWith('0x')
      ? wallet.slice(2, 8)
      : wallet.replace(/[^a-z0-9]/gi, '').slice(0, 6)
    // Deterministic suffix from key hash so code is stable across restarts
    let h = 0; for (const c of wallet) { h = (h * 31 + c.charCodeAt(0)) >>> 0 }
    const suffix = h.toString(36).slice(0, 3).toUpperCase()
    const code = (prefix.slice(0, 4) + suffix).toUpperCase()
    referralStore.set(wallet, { code, uses: 0, createdAt: Date.now(), referrals: [] })
    debouncedSave('referrals', Object.fromEntries(referralStore))
  }
  res.json({ success: true, ...referralStore.get(wallet) })
})

// A person can be referred once. Each referred wallet is remembered, so repeating the request cannot raise anyone's reward.
const referredWallets = new Set<string>(loadStore<string[]>('referred-wallets', []))

app.post('/api/referral/use', (req, res) => {
  const { code, handle, wallet } = req.body as { code: string; handle?: string; wallet?: string }
  if (!code) { res.status(400).json({ error: 'code required' }); return }
  // walletGuard has already proved the caller owns `wallet`: that is the person being referred.
  const referred = String(wallet ?? '').toLowerCase()
  if (!referred) { res.status(400).json({ error: 'wallet required' }); return }
  if (referralStore.get(referred)?.code === code.toUpperCase()) { res.status(400).json({ error: 'You cannot use your own code' }); return }
  if (referredWallets.has(referred)) { res.json({ success: true, alreadyCounted: true }); return }
  let found = false
  referralStore.forEach((v, k) => {
    if (v.code === code.toUpperCase()) {
      const entry: ReferralEntry = {
        ...v,
        uses: v.uses + 1,
        referrals: [...(v.referrals ?? []), {
          handle: handle ?? `Friend #${v.uses + 1}`,
          joinedAt: Date.now(),
          firstTransfer: false,
        }],
      }
      referralStore.set(k, entry)
      found = true
    }
  })
  if (!found) { res.status(404).json({ error: 'Invalid referral code' }); return }
  referredWallets.add(referred)
  debouncedSave('referrals', Object.fromEntries(referralStore))
  debouncedSave('referred-wallets', [...referredWallets])
  res.json({ success: true })
})

// ── Rewards system ─────────────────────────────────────────────────────────────
// Each referred user earns the referrer 1 USDC (mock — server records it).
// Claimable balance = unclaimed_uses * 1.00 USDC.
// On claim, balance is zeroed and a mock txHash is returned.
// A real implementation would trigger a Circle developer-controlled wallet transfer here.

const rewardClaimedStore = new Map<string, { claimed: number; lastClaimedAt: number }>(
  Object.entries(loadStore<Record<string, { claimed: number; lastClaimedAt: number }>>('rewards-claimed', {}))
)

const REWARD_PER_REFERRAL = 1.00 // USDC per successful referral

app.get('/api/rewards/balance', (req, res) => {
  const wallet = (req.query.wallet as string ?? '').toLowerCase()
  if (!wallet) { res.status(400).json({ error: 'wallet required' }); return }
  const ref = referralStore.get(wallet)
  const claimed = rewardClaimedStore.get(wallet)?.claimed ?? 0
  const totalEarned = (ref?.uses ?? 0) * REWARD_PER_REFERRAL
  const claimable = Math.max(0, totalEarned - claimed)
  res.json({ success: true, claimable: claimable.toFixed(2), totalEarned: totalEarned.toFixed(2), claimed: claimed.toFixed(2), referralCount: ref?.uses ?? 0 })
})

// One claim per wallet at a time: two requests at once used to read the same balance and both pay it.
const claimingNow = new Set<string>()

app.post('/api/rewards/claim', async (req, res) => {
  const { wallet } = req.body as { wallet: string }
  if (!wallet) { res.status(400).json({ error: 'wallet required' }); return }
  const key = wallet.toLowerCase()
  if (claimingNow.has(key)) { res.status(409).json({ error: 'A claim is already in progress' }); return }
  claimingNow.add(key)
  try {
    await claimRewards(wallet, key, res)
  } finally { claimingNow.delete(key) }
})

async function claimRewards(wallet: string, key: string, res: express.Response): Promise<void> {
  const ref = referralStore.get(key)
  const prev = rewardClaimedStore.get(key)?.claimed ?? 0
  const totalEarned = (ref?.uses ?? 0) * REWARD_PER_REFERRAL
  const claimable = Math.max(0, totalEarned - prev)
  if (claimable <= 0) { res.status(400).json({ error: 'No rewards to claim' }); return }

  // Option A: personal wallet via private key (simpler — just needs REWARDS_PRIVATE_KEY + REWARDS_WALLET_ADDRESS)
  // Option B: Circle developer-controlled wallet (REWARDS_WALLET_ID + circle creds)
  const rewardsPrivateKey = process.env.REWARDS_PRIVATE_KEY as `0x${string}` | undefined
  const circleKey = process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY ?? process.env.CIRCLE_API_KEY
  const entitySecret = process.env.CIRCLE_ENTITY_SECRET
  const rewardsWalletId = process.env.REWARDS_WALLET_ID

  const hasPersonalWallet = !!rewardsPrivateKey
  const hasCircleWallet   = !!(circleKey && entitySecret && rewardsWalletId)

  if (!hasPersonalWallet && !hasCircleWallet) {
    if (process.env.NODE_ENV === 'production') {
      res.status(503).json({ error: 'Rewards not configured — set REWARDS_PRIVATE_KEY (personal wallet) or CIRCLE_DEVELOPER_CONTROLLED_API_KEY + CIRCLE_ENTITY_SECRET + REWARDS_WALLET_ID' })
      return
    }
    // Dev-only mock
    const newClaimed = prev + claimable
    rewardClaimedStore.set(key, { claimed: newClaimed, lastClaimedAt: Date.now() })
    debouncedSave('rewards-claimed', Object.fromEntries(rewardClaimedStore))
    const txHash = '0x' + crypto.randomBytes(32).toString('hex')
    res.json({ success: true, amount: claimable.toFixed(2), txHash, _mock: true })
    return
  }

  try {
    let txHash: string

    if (hasPersonalWallet) {
      // Send USDC from personal wallet using viem.
      // Requires env vars: REWARDS_PRIVATE_KEY, ARC_MAINNET_USDC_ADDRESS, ARC_MAINNET_CHAIN_ID
      // and either RPC_PROXY_BASE_URL (provisioned) or ARC_MAINNET_RPC_URL.
      const { createWalletClient, createPublicClient, http, parseUnits } = await import('viem')
      const { privateKeyToAccount } = await import('viem/accounts')

      const proxyChains = (process.env.RPC_PROXY_CHAINS ?? '').split(',').map((s: string) => s.trim())
      const rpcUrl = process.env.RPC_PROXY_BASE_URL && proxyChains.includes('Arc_Mainnet')
        ? `${process.env.RPC_PROXY_BASE_URL}/api/rpc/Arc_Mainnet?_rpc_token=${process.env.RPC_PROXY_TOKEN}`
        : process.env.ARC_MAINNET_RPC_URL

      if (!rpcUrl) throw new Error('No RPC URL — set ARC_MAINNET_RPC_URL in Vercel env vars')

      const USDC_ADDRESS = process.env.ARC_MAINNET_USDC_ADDRESS as `0x${string}`
      if (!USDC_ADDRESS) throw new Error('ARC_MAINNET_USDC_ADDRESS not set in env')

      const ERC20_ABI = [{
        name: 'transfer', type: 'function', stateMutability: 'nonpayable',
        inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }],
        outputs: [{ name: '', type: 'bool' }],
      }] as const

      const chainId = Number(process.env.ARC_MAINNET_CHAIN_ID ?? 5042)
      const arcChain = {
        id: chainId, name: 'Arc',
        nativeCurrency: { name: 'USD Coin', symbol: 'USDC', decimals: 18 },
        rpcUrls: { default: { http: [rpcUrl] } },
      } as const

      const account = privateKeyToAccount(rewardsPrivateKey!)
      const walletClient = createWalletClient({ account, chain: arcChain, transport: http(rpcUrl) })
      const publicClient = createPublicClient({ chain: arcChain, transport: http(rpcUrl) })

      const hash = await walletClient.writeContract({
        address: USDC_ADDRESS, abi: ERC20_ABI, functionName: 'transfer',
        args: [wallet as `0x${string}`, parseUnits(claimable.toFixed(6), 6)],
      })
      await publicClient.waitForTransactionReceipt({ hash })
      txHash = hash
    } else {
      const result = await circleTransfer({
        walletId: rewardsWalletId!, to: wallet,
        amount: claimable.toFixed(6), tokenSymbol: 'USDC',
        apiKey: circleKey!, entitySecret: entitySecret!,
      })
      txHash = result.txId
    }

    const newClaimed = prev + claimable
    rewardClaimedStore.set(key, { claimed: newClaimed, lastClaimedAt: Date.now() })
    debouncedSave('rewards-claimed', Object.fromEntries(rewardClaimedStore))
    res.json({ success: true, amount: claimable.toFixed(2), txHash })
  } catch (e) {
    console.error('Rewards claim transfer failed:', e)
    res.status(500).json({ error: 'Transfer failed — please try again' })
  }
}

app.get('/api/admin/tx-report', requireAdmin, (_req, res) => {
  const totalVolume = txLedger.reduce((s, t) => s + t.amount, 0)
  const mainVolume  = txLedger.filter(t => t.walletType === 'main').reduce((s, t) => s + t.amount, 0)
  const agentVolume = txLedger.filter(t => t.walletType === 'agent').reduce((s, t) => s + t.amount, 0)
  const byType = txLedger.reduce<Record<string, { count: number; volume: number }>>((acc, t) => {
    if (!acc[t.type]) acc[t.type] = { count: 0, volume: 0 }
    acc[t.type].count++
    acc[t.type].volume = Math.round((acc[t.type].volume + t.amount) * 100) / 100
    return acc
  }, {})
  res.json({
    success: true,
    totalVolume: Math.round(totalVolume * 100) / 100,
    mainVolume:  Math.round(mainVolume  * 100) / 100,
    agentVolume: Math.round(agentVolume * 100) / 100,
    txCount: txLedger.length,
    byType,
    recent: txLedger.slice(0, 100),
  })
})

// Patch the OTP verify handler to record login history
// (done by wrapping the existing sessionStore.set call — we proxy via a helper here)
const _origSet = sessionStore.set.bind(sessionStore)
sessionStore.set = function(key: string, value: { email: string; walletAddress: string; walletId: string; createdAt: number }) {
  _origSet(key, value)
  debouncedSave('sessions', Object.fromEntries(sessionStore))
  const list = loginHistory.get(value.email) ?? []
  // Only record if this is a brand-new session (not an overwrite)
  if (!list.find(l => l.ts === new Date(value.createdAt).toISOString())) {
    list.unshift({
      ts: new Date().toISOString(),
      ip: 'recorded-on-verify',
      agent: 'browser',
    })
    loginHistory.set(value.email, list.slice(0, 20))
  }
  return sessionStore
}

// ── Google OAuth (dev server) ─────────────────────────────────────────────────
// Mirrors the Vercel function at api/misc.ts for the local Express dev server.

app.get('/api/auth/google', (req, res) => {
  const clientId = process.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) {
    // No client-id configured — redirect back with a mock session so devs can
    // still exercise the auth flow without a real Google project.
    const mockToken = Buffer.from(JSON.stringify({ email: 'demo@google.com', name: 'Demo User', exp: Date.now() + 86400000 })).toString('base64')
    const appUrl = `http://localhost:${PORT === 3001 ? 5173 : PORT}/#google-auth=${encodeURIComponent(mockToken)}&email=${encodeURIComponent('demo@google.com')}&name=${encodeURIComponent('Demo User')}`
    res.redirect(appUrl)
    return
  }
  const redirectUri = `${req.protocol}://${req.headers.host}/api/auth/google/callback`
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
  })
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
})

app.get('/api/auth/google/callback', async (req, res) => {
  const code = req.query.code as string | undefined
  const clientId = process.env.VITE_GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  const redirectUri = `${req.protocol}://${req.headers.host}/api/auth/google/callback`
  // Use the configured public URL (Railway/Vercel) or derive from the Host header
  const appBase = process.env.APP_URL
    ?? (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : null)
    ?? `${req.protocol}://${(req.headers.host ?? 'localhost:5173').replace(':3001', ':5173')}`

  if (!code || !clientId || !clientSecret) {
    res.redirect(`${appBase}/#google-error=missing_config`)
    return
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
    })
    const tokens = await tokenRes.json() as { id_token?: string; access_token?: string; error?: string }
    if (tokens.error || !tokens.access_token) throw new Error(tokens.error ?? 'No access_token')

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    const user = await userRes.json() as { email?: string; name?: string; picture?: string }

    const sessionToken = Buffer.from(JSON.stringify({ email: user.email, name: user.name, exp: Date.now() + 86400000 })).toString('base64')
    const appUrl = `${appBase}/#google-auth=${encodeURIComponent(sessionToken)}&email=${encodeURIComponent(user.email ?? '')}&name=${encodeURIComponent(user.name ?? '')}`
    res.redirect(appUrl)
  } catch (e) {
    console.error('Google callback error:', e)
    res.redirect(`${appBase}/#google-error=${encodeURIComponent(e instanceof Error ? e.message : 'auth_error')}`)
  }
})

// ── App Kit — swap + bridge via developer-controlled wallets (nan pattern) ───────
// These routes serve Circle users whose wallets are managed server-side.
// Wagmi/browser wallet users call App Kit directly from the frontend.

const APPKIT_CHAIN = 'Arc'
// Token addresses come from env — never hardcoded in source.
const APPKIT_USDC = process.env.VITE_USDC_ADDRESS
const APPKIT_EURC = process.env.VITE_EURC_ADDRESS

const BRIDGE_CHAIN_MAP: Record<string, string> = {
  // Mainnets
  'Arc':           'Arc',
  'Ethereum':      'Ethereum',
  'Base':          'Base',
  'Arbitrum':      'Arbitrum',
  'Optimism':      'Optimism',
  'Polygon':       'Polygon',
  'Avalanche':     'Avalanche',
  'Unichain':      'Unichain',
  'Linea':         'Linea',
  'Sei':           'Sei',
  'World_Chain':   'World_Chain',
  // Testnets (kept for compatibility)
  'Arc_Testnet':          'Arc_Testnet',
  'Ethereum_Sepolia':     'Ethereum_Sepolia',
  'Base_Sepolia':         'Base_Sepolia',
  'Arbitrum_Sepolia':     'Arbitrum_Sepolia',
  'Optimism_Sepolia':     'Optimism_Sepolia',
  'Polygon_Amoy_Testnet': 'Polygon_Amoy_Testnet',
  'Avalanche_Fuji':       'Avalanche_Fuji',
  'Unichain_Sepolia':     'Unichain_Sepolia',
  'Sei_Testnet':          'Sei_Testnet',
  'World_Chain_Sepolia':  'World_Chain_Sepolia',
}

// Cache AppKit singleton so it warms up once and reuses across requests
let _appKitCache: { kit: import('@circle-fin/app-kit').AppKit; adapter: unknown } | null = null
async function getAppKit() {
  if (_appKitCache) return _appKitCache
  const { AppKit } = await import('@circle-fin/app-kit')
  const { createCircleWalletsAdapter } = await import('@circle-fin/adapter-circle-wallets')
  const apiKey = process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY ?? process.env.CIRCLE_API_KEY
  const entitySecret = process.env.CIRCLE_ENTITY_SECRET
  if (!apiKey || !entitySecret) throw new Error('Circle developer-controlled wallet credentials not configured.')
  const adapter = createCircleWalletsAdapter({ apiKey, entitySecret })
  _appKitCache = { kit: new AppKit(), adapter }
  return _appKitCache
}

// POST /api/appkit/swap — action: 'quote' | 'swap'
app.post('/api/appkit/swap', async (req, res) => {
  const { action, walletAddress, tokenIn, tokenOut, amountIn } = req.body as {
    action?: string; walletAddress?: string; tokenIn?: string; tokenOut?: string; amountIn?: string
  }
  const fromToken = (tokenIn  ?? 'USDC').toUpperCase()
  const toToken   = (tokenOut ?? 'EURC').toUpperCase()
  const amtIn     = parseFloat(amountIn ?? '0')
  if (!amtIn || amtIn <= 0) { res.json({ success: false, error: 'Valid amountIn required' }); return }

  const TOKEN_ADDRESSES: Record<string, string | undefined> = { USDC: APPKIT_USDC, EURC: APPKIT_EURC }
  if (!TOKEN_ADDRESSES[fromToken] || !TOKEN_ADDRESSES[toToken]) {
    res.json({ success: false, error: `Unsupported token pair: ${fromToken} → ${toToken}. Only USDC and EURC are supported on Arc. (VITE_USDC_ADDRESS / VITE_EURC_ADDRESS may not be set in .env)` }); return
  }

  try {
    const { kit, adapter } = await getAppKit()
    const swapParams = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      from: { adapter: adapter as any, chain: APPKIT_CHAIN as any, address: walletAddress ?? 'estimate' },
      tokenIn: fromToken, tokenOut: toToken, amountIn: amtIn.toString(),
      config: { slippageBps: 300, ...swapFeeConfig() },
    }

    if (action === 'quote') {
      const estimate = await kit.estimateSwap(swapParams)
      res.json({
        success: true,
        amountOut:       estimate.estimatedOutput?.amount ?? null,
        estimatedOutput: estimate.estimatedOutput ?? null,
        stopLimit:       estimate.stopLimit ?? null,
        fees:            estimate.fees ?? [],
      })
      return
    }

    if (!walletAddress) { res.json({ success: false, error: 'walletAddress required for swap' }); return }

    // Non-blocking — return immediately, swap executes in background.
    // Frontend shows "Swap submitted" and polls balance for the change.
    res.json({ success: true, pending: true, message: 'Swap submitted via Circle App Kit' })
    kit.swap(swapParams)
      .then(r => console.log('[appkit/swap] done:', (r as { txHash?: string }).txHash))
      .catch(e => console.error('[appkit/swap] error:', e instanceof Error ? e.message : e))
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Swap failed'
    console.error('[appkit/swap]', msg)
    if (!res.headersSent) res.json({ success: false, error: msg.slice(0, 150) })
  }
})

// POST /api/appkit/bridge
app.post('/api/appkit/bridge', async (req, res) => {
  const { walletAddress, fromChain, destChain, destAddr, amount } = req.body as {
    walletAddress?: string; fromChain?: string; destChain?: string; destAddr?: string; amount?: string
  }
  const parsed = parseFloat(amount ?? '0')
  const srcChainName  = fromChain ? (BRIDGE_CHAIN_MAP[fromChain] ?? APPKIT_CHAIN) : APPKIT_CHAIN
  const destChainName = destChain ? BRIDGE_CHAIN_MAP[destChain] : undefined

  if (!walletAddress || !destChain || !parsed || parsed <= 0)
    { res.json({ success: false, error: 'walletAddress, destChain, amount required' }); return }
  if (!destChainName)
    { res.json({ success: false, error: `Unsupported destination chain: ${destChain}. Supported: ${Object.keys(BRIDGE_CHAIN_MAP).join(', ')}` }); return }
  if (srcChainName === destChainName)
    { res.json({ success: false, error: 'Source and destination chains must be different.' }); return }

  try {
    const { kit, adapter } = await getAppKit()

    // Non-blocking — CCTP bridge takes 8-30s via the Forwarding Service.
    // Return immediately so the frontend does not timeout.
    res.json({ success: true, pending: true, state: 'pending', message: `Bridge submitted via CCTP V2 — ${srcChainName} → ${destChainName}` })

    kit.bridge({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      from: { adapter: adapter as any, chain: srcChainName as any, address: walletAddress },
      to: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        adapter: adapter as any,
        chain: destChainName as string,
        address: destAddr ?? walletAddress,
      },
      amount: parsed.toFixed(2),
      token: 'USDC',
      config: { ...bridgeFeeConfig(parsed) },
    })
      .then(r => console.log('[appkit/bridge] complete, state:', (r as { state?: string }).state))
      .catch(e => console.error('[appkit/bridge] background error:', e instanceof Error ? e.message : e))
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Bridge failed'
    console.error('[appkit/bridge]', msg)
    if (!res.headersSent) res.json({ success: false, error: msg.slice(0, 200) })
  }
})

// Warm up AppKit singleton at server start when credentials are present
if (process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY && process.env.CIRCLE_ENTITY_SECRET) {
  getAppKit()
    .then(() => console.log('  ✓  AppKit singleton warmed (Circle dev wallets ready)'))
    .catch(e => console.log('  ⚠  AppKit warmup skipped:', e instanceof Error ? e.message : e))
}

// ── Web Push / VAPID ──────────────────────────────────────────────────────────
import webpush from 'web-push'

const VAPID_PUBLIC  = process.env.VAPID_PUBLIC_KEY  ?? ''
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY ?? ''
const VAPID_CONTACT = process.env.VAPID_CONTACT     ?? 'mailto:admin@paywell.app'

// Map<walletAddress, Set<serialisedSubscription>>
const pushSubStore = new Map<string, Set<string>>()

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_CONTACT, VAPID_PUBLIC, VAPID_PRIVATE)
  console.log('  ✓  Web Push (VAPID) enabled')
} else {
  console.log('  ⚠  VAPID keys not set — push notifications disabled')
}

app.get('/api/push/vapid-public-key', (_req, res) => {
  res.json({ publicKey: VAPID_PUBLIC || null })
})

app.post('/api/push/subscribe', (req, res) => {
  const { address, subscription } = req.body as {
    address: string
    subscription: webpush.PushSubscription
  }
  if (!address || !subscription?.endpoint) {
    res.status(400).json({ success: false, error: 'address and subscription required' })
    return
  }
  const key = address.toLowerCase()
  const subs = pushSubStore.get(key) ?? new Set()
  subs.add(JSON.stringify(subscription))
  pushSubStore.set(key, subs)
  console.log(`[push] subscribed ${key} (${subs.size} total)`)
  res.json({ success: true })
})

app.post('/api/push/unsubscribe', (req, res) => {
  const { address, subscription } = req.body as {
    address: string
    subscription: webpush.PushSubscription
  }
  if (!address) { res.json({ success: true }); return }
  const key = address.toLowerCase()
  const subs = pushSubStore.get(key)
  if (subs) {
    subs.delete(JSON.stringify(subscription))
    if (subs.size === 0) pushSubStore.delete(key)
  }
  res.json({ success: true })
})

async function sendPushToAddress(address: string, payload: object) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return
  const key  = address.toLowerCase()
  const subs = pushSubStore.get(key)
  if (!subs || subs.size === 0) return
  const dead: string[] = []
  for (const raw of subs) {
    try {
      await webpush.sendNotification(
        JSON.parse(raw) as webpush.PushSubscription,
        JSON.stringify(payload),
      )
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) dead.push(raw)
      else console.error('[push] send error:', e instanceof Error ? e.message : e)
    }
  }
  dead.forEach(r => subs.delete(r))
}

// ── Chain Watcher — polls Arc for incoming USDC transfers ─────────────
import { createPublicClient, http, parseAbiItem, formatUnits } from 'viem'

// Build Arc RPC URL: prefer the provisioned proxy, fall back to the
// public endpoint read from the onchain-facts registry (never a typed literal).
function buildArcRpcUrl(): string {
  const proxyBase   = process.env.RPC_PROXY_BASE_URL
  const proxyToken  = process.env.RPC_PROXY_TOKEN
  const proxyChains = (process.env.RPC_PROXY_CHAINS ?? '').split(',').map(s => s.trim())
  const CHAIN_KEY   = 'Arc'
  if (proxyBase && proxyToken && proxyChains.includes(CHAIN_KEY)) {
    return `${proxyBase}/api/rpc/${CHAIN_KEY}?_rpc_token=${proxyToken}`
  }
  // Public fallback — rate limit unknown; may throttle under heavy load
  console.log('  ⚠  Arc RPC proxy not available — using public endpoint for chain watcher')
  return 'https://rpc.mainnet.arc.io' // arc-studio-allow-onchain-literal
}

// USDC address on Arc — read from onchain-facts at runtime.
// We inline the import statically to avoid a dynamic import in a hot path.
import { getUsdc } from '../src/onchain-facts.js'

const ARC_CHAIN_ID  = 5042
const usdcFact      = getUsdc(ARC_CHAIN_ID)
if (!usdcFact) throw new Error('USDC facts not found for Arc')
const USDC_ADDR     = usdcFact.address as `0x${string}`
const USDC_DEC      = usdcFact.decimals
const WATCHER_INTERVAL = 30_000

let watcherLastBlock: bigint | null = null

function buildArcClient() {
  const rpc = buildArcRpcUrl()
  return createPublicClient({
    chain: {
      id: ARC_CHAIN_ID,
      name: 'Arc',
      nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
      rpcUrls: { default: { http: [rpc] } },
    },
    transport: http(rpc),
  })
}

const arcClient = buildArcClient()

const transferEvent = parseAbiItem(
  'event Transfer(address indexed from, address indexed to, uint256 value)',
)

async function runWatcher() {
  try {
    const latest = await arcClient.getBlockNumber()
    if (watcherLastBlock === null) {
      // Always initialize the cursor, even with no subscribers yet,
      // so we don't miss transfers that arrive before the first user subscribes.
      watcherLastBlock = latest
      return
    }
    if (pushSubStore.size === 0) return
    if (latest <= watcherLastBlock) return
    const fromBlock = watcherLastBlock + 1n
    const toBlock   = latest
    watcherLastBlock = latest

    const logs = await arcClient.getLogs({
      address: USDC_ADDR,
      event: transferEvent,
      fromBlock,
      toBlock,
    })

    for (const log of logs) {
      const to = (log.args.to as string | undefined)?.toLowerCase()
      if (!to || !pushSubStore.has(to)) continue
      const amount = parseFloat(formatUnits(log.args.value ?? 0n, USDC_DEC))
      const from   = (log.args.from as string | undefined) ?? ''
      const short  = from ? `${from.slice(0, 6)}…${from.slice(-4)}` : 'someone'
      const txHash = log.transactionHash ?? ''
      await sendPushToAddress(to, { type: 'payment', title: `You received ${amount.toFixed(2)} USDC`, body: `From ${short}`, txHash, amount, from })
      console.log(`[watcher] pushed → ${to} (${amount} USDC)`)
    }
  } catch (e) {
    console.error('[watcher] error:', e instanceof Error ? e.message : e)
  }
}

function startChainWatcher() {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    console.log('  ⚠  Chain watcher disabled (VAPID keys missing)')
    return
  }
  console.log('  ✓  Chain watcher started (Arc, 30 s interval)')
  void runWatcher()
  setInterval(() => { void runWatcher() }, WATCHER_INTERVAL)
}

// ── Payment Requests ─────────────────────────────────────────────────────────
// Keyed by walletAddress (lower-cased). Persisted to DATA_DIR/payment-requests.json.

interface StoredPaymentRequest {
  id: string; refNumber: string; title: string; description?: string
  recipientName?: string; amount: number; currency: string; note?: string
  reference?: string; dueDate?: string; createdAt: string; status: string
  paidAt?: string; paidTxHash?: string; paidAmount?: number; creatorAddress?: string
  updatedAt: string
}

const prStore = new Map<string, StoredPaymentRequest[]>(
  Object.entries(loadStore<Record<string, StoredPaymentRequest[]>>('payment-requests', {}))
)

function prKey(req: express.Request): string {
  const wallet = (req.headers['x-wallet-address'] as string | undefined ?? '').toLowerCase()
  const session = getSession(req.headers.authorization)
  return wallet || session?.walletAddress?.toLowerCase() || ''
}

app.get('/api/payment-requests', (req, res) => {
  const key = prKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  res.json({ success: true, requests: prStore.get(key) ?? [] })
})

app.post('/api/payment-requests', (req, res) => {
  const key = prKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  const body = req.body as Partial<StoredPaymentRequest>
  if (!body.title || !body.amount || !body.currency) {
    res.status(400).json({ success: false, error: 'title, amount, currency required' }); return
  }
  const list = prStore.get(key) ?? []
  const seq = (list.length + 1).toString().padStart(4, '0')
  const pr: StoredPaymentRequest = {
    id: body.id ?? `pr-${genToken(8)}`,
    refNumber: body.refNumber ?? `NAN-PR-${seq}`,
    title: body.title, description: body.description,
    recipientName: body.recipientName, amount: Number(body.amount),
    currency: body.currency, note: body.note, reference: body.reference,
    dueDate: body.dueDate, createdAt: body.createdAt ?? new Date().toISOString(),
    status: body.status ?? 'pending', paidAt: body.paidAt, paidTxHash: body.paidTxHash,
    paidAmount: body.paidAmount, creatorAddress: body.creatorAddress ?? key,
    updatedAt: new Date().toISOString(),
  }
  list.unshift(pr)
  prStore.set(key, list.slice(0, 500))
  debouncedSave('payment-requests', Object.fromEntries(prStore))
  res.json({ success: true, request: pr })
})

app.patch('/api/payment-requests/:id', (req, res) => {
  const key = prKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  const list = prStore.get(key) ?? []
  const idx = list.findIndex(r => r.id === req.params.id)
  if (idx === -1) { res.status(404).json({ success: false, error: 'Not found' }); return }
  list[idx] = { ...list[idx], ...(req.body as Partial<StoredPaymentRequest>), id: req.params.id, updatedAt: new Date().toISOString() }
  prStore.set(key, list)
  debouncedSave('payment-requests', Object.fromEntries(prStore))
  res.json({ success: true, request: list[idx] })
})

app.delete('/api/payment-requests/:id', (req, res) => {
  const key = prKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  const list = prStore.get(key) ?? []
  prStore.set(key, list.filter(r => r.id !== req.params.id))
  debouncedSave('payment-requests', Object.fromEntries(prStore))
  res.json({ success: true })
})

// ── Recurring Tasks ───────────────────────────────────────────────────────────
// Keyed by walletAddress. Persisted to DATA_DIR/recurring-tasks.json.

interface StoredRecurringTask {
  id: string; name: string; recipient: string; amount: string
  active: boolean; frequency: string; nextRunAt?: string
  lastRun?: string; lastTxHash?: string; runCount: number; createdAt: string
}

const rtStore = new Map<string, StoredRecurringTask[]>(
  Object.entries(loadStore<Record<string, StoredRecurringTask[]>>('recurring-tasks', {}))
)

function rtKey(req: express.Request): string {
  const wallet = (req.headers['x-wallet-address'] as string | undefined ?? '').toLowerCase()
  const session = getSession(req.headers.authorization)
  return wallet || session?.walletAddress?.toLowerCase() || ''
}

app.get('/api/recurring-tasks', (req, res) => {
  const key = rtKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  res.json({ success: true, tasks: rtStore.get(key) ?? [] })
})

app.post('/api/recurring-tasks', (req, res) => {
  const key = rtKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  const body = req.body as Partial<StoredRecurringTask>
  if (!body.name || !body.recipient || !body.amount) {
    res.status(400).json({ success: false, error: 'name, recipient, amount required' }); return
  }
  const list = rtStore.get(key) ?? []
  const task: StoredRecurringTask = {
    id: body.id ?? `rec-${genToken(8)}`,
    name: body.name, recipient: body.recipient, amount: body.amount,
    active: body.active ?? true, frequency: body.frequency ?? 'manual',
    nextRunAt: body.nextRunAt, lastRun: body.lastRun, lastTxHash: body.lastTxHash,
    runCount: body.runCount ?? 0, createdAt: body.createdAt ?? new Date().toISOString(),
  }
  list.push(task)
  rtStore.set(key, list.slice(0, 200))
  debouncedSave('recurring-tasks', Object.fromEntries(rtStore))
  res.json({ success: true, task })
})

app.patch('/api/recurring-tasks/:id', (req, res) => {
  const key = rtKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  const list = rtStore.get(key) ?? []
  const idx = list.findIndex(t => t.id === req.params.id)
  if (idx === -1) { res.status(404).json({ success: false, error: 'Not found' }); return }
  list[idx] = { ...list[idx], ...(req.body as Partial<StoredRecurringTask>), id: req.params.id }
  rtStore.set(key, list)
  debouncedSave('recurring-tasks', Object.fromEntries(rtStore))
  res.json({ success: true, task: list[idx] })
})

app.delete('/api/recurring-tasks/:id', (req, res) => {
  const key = rtKey(req)
  if (!key) { res.status(401).json({ success: false, error: 'wallet address required' }); return }
  const list = rtStore.get(key) ?? []
  rtStore.set(key, list.filter(t => t.id !== req.params.id))
  debouncedSave('recurring-tasks', Object.fromEntries(rtStore))
  res.json({ success: true })
})

// ── Circle Services — onramp session minting ─────────────────────────────────
// Mirrors api/circle-services.ts (Vercel). Route: POST /api/circle-services?service=onramp
// Docs: https://docs.arc.io/app-kit/onramp · /app-kit/references/onramp-hosting-requirements
// Keys are environment-bound: Arc => sandbox key + sandbox API/widget (defaults below).
// For mainnet set ONRAMP_API_BASE_URL=https://api.circle.com and
// ONRAMP_WIDGET_BASE_URL=https://onramp.arc.io with a production key.

const _onrampApiKey =
  process.env.CIRCLE_STABLECOIN_KIT_API_KEY ?? process.env.ONRAMP_API_KEY ?? process.env.CIRCLE_API_KEY
const _onrampBaseUrl = process.env.ONRAMP_API_BASE_URL ?? 'https://api.circle.com'
const _onrampWidgetUrl = process.env.ONRAMP_WIDGET_BASE_URL ?? 'https://onramp.arc.io'
// Bare hostname of the page embedding the widget (server-side config only)
const _onrampReferrer = process.env.ONRAMP_REFERRER_DOMAIN ?? 'nanarc.xyz'
const _onrampDestChain = process.env.ONRAMP_DESTINATION_CHAIN ?? 'Arc'

type _OnrampServer = { onramp: { createSession: (p: Record<string, unknown>) => Promise<Record<string, unknown>> } }
let _onrampServer: _OnrampServer | null = null

async function getOnrampServer(): Promise<_OnrampServer> {
  if (_onrampServer) return _onrampServer
  if (!_onrampApiKey) throw new Error('Onramp API key not configured')
  const { createAppServerKit } = await import('@circle-fin/app-kit/server')
  _onrampServer = createAppServerKit({
    onramp: {
      apiKey: _onrampApiKey,
      baseUrl: _onrampBaseUrl,
      widgetBaseUrl: _onrampWidgetUrl,
      referrerDomain: _onrampReferrer,
    },
  }) as unknown as _OnrampServer
  return _onrampServer
}

// A card payment on someone else's pay page: the payer is usually not signed in, and the USDC goes to the person who made the link.
// Mirrors ?service=paycard in api/circle-services.ts. Rules live in api/_pay-card.ts.
app.post('/api/pay-card', async (req, res) => {
  if (!_onrampApiKey) {
    res.status(503).json({ error: 'Card payments are not set up yet.', message: 'Card payments are not set up yet.' })
    return
  }
  const check = await checkPayCard(req as unknown as VercelRequest)
  if (!check.ok) { res.status(check.status).json({ error: check.error, message: check.error }); return }
  try {
    const server = await getOnrampServer()
    const session = await server.onramp.createSession({
      appUserId: check.appUserId,
      destinationAddress: check.destinationAddress,
      destinationChain: _onrampDestChain,
      amount: check.amount,
      currency: 'USD',
      assets: { tokens: ['USDC'], chains: ['arc'] },
    })
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).json(session)
  } catch (err) {
    const e = err as { message?: string; type?: string; code?: number | string }
    console.error('[pay-card]', e?.type, e?.code, e?.message)
    res.status(e?.type === 'INPUT' ? 400 : 502).json({ error: 'Could not start the card checkout. Please try again.', message: 'Could not start the card checkout. Please try again.' })
  }
})

app.post(['/api/circle-services', '/api/onramp-session'], async (req, res) => {
  const service = req.path.endsWith('/onramp-session') ? 'onramp' : ((req.query.service ?? '') as string)

  if (service !== 'onramp') {
    res.status(400).json({ error: 'service param required: onramp' })
    return
  }

  if (!_onrampApiKey) {
    res.status(503).json({
      error: 'onramp_not_configured',
      message: 'Add CIRCLE_STABLECOIN_KIT_API_KEY or CIRCLE_API_KEY to .env to enable fiat onramp.',
    })
    return
  }

  const { destinationAddress, amount: amountRaw, appUserId } = (req.body ?? {}) as {
    destinationAddress?: string; amount?: string | number; appUserId?: string
  }

  if (!destinationAddress) {
    res.status(400).json({ error: 'destinationAddress is required — connect a wallet first' })
    return
  }

  // NAN's 1% fee from the last purchase must be paid before a new one starts (api/_onramp-fee.ts).
  const held = await onrampFeeBlock(req as unknown as VercelRequest, destinationAddress)
  if (held.blocked) {
    res.status(402).json(feeDueBody(held.dueUsd))
    return
  }

  try {
    const server = await getOnrampServer()
    const session = await server.onramp.createSession({
      appUserId: appUserId ?? destinationAddress,
      destinationAddress,
      destinationChain: _onrampDestChain,
      ...(amountRaw !== undefined ? { amount: String(amountRaw) } : {}),
      currency: 'USD',
      assets: { tokens: ['USDC'], chains: ['arc'] },
    })
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).json(session)
  } catch (err) {
    // Same KitError.type -> HTTP status mapping as createSessionRouteHandler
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
    res.status(status).json({ message, error: message, code: e?.code })
  }
})

// ── Serve Vite build (production) ─────────────────────────────────────────────
// In dev, Vite proxies /api to this server; in production Express serves both.
const DIST = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'dist')
app.use(express.static(DIST))
// SPA fallback: any non-API route returns index.html
// ── Gateway REST proxy ────────────────────────────────────────────────────────
// Mirrors api/gateway-proxy.ts (Vercel) for the local Express dev server.
// Passkey transfer path in GatewayPage.tsx calls /api/gateway-proxy to avoid CORS.
const GATEWAY_API_BASE = 'https://gateway-api.circle.com/v1'
const gwBigintReplacer = (_k: string, v: unknown): unknown =>
  typeof v === 'bigint' ? v.toString() : v

app.post('/api/gateway-proxy', async (req, res) => {
  const action = (req.query.action ?? '') as string

  if (action === 'gateway-transfer') {
    const { items, enableForwarder } = req.body as { items?: unknown[]; enableForwarder?: boolean }
    if (!items || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'items array required' }); return
    }
    const url = enableForwarder
      ? `${GATEWAY_API_BASE}/transfer?enableForwarder=true`
      : `${GATEWAY_API_BASE}/transfer`
    try {
      const gwRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(items, gwBigintReplacer),
      })
      const text = await gwRes.text()
      res.setHeader('content-type', 'application/json')
      res.status(gwRes.status).send(text)
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Gateway transfer failed' })
    }
    return
  }

  if (action === 'gateway-poll') {
    const { transferId } = req.body as { transferId?: string }
    if (!transferId) { res.status(400).json({ error: 'transferId required' }); return }
    try {
      const pollRes = await fetch(`${GATEWAY_API_BASE}/transfer/${transferId}`)
      const text = await pollRes.text()
      res.setHeader('content-type', 'application/json')
      res.status(pollRes.status).send(text)
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Gateway poll failed' })
    }
    return
  }

  if (action === 'gateway-estimate') {
    const { items, enableForwarder } = req.body as { items?: unknown[]; enableForwarder?: boolean }
    if (!items || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'items array required' }); return
    }
    const url = enableForwarder
      ? `${GATEWAY_API_BASE}/estimate?enableForwarder=true`
      : `${GATEWAY_API_BASE}/estimate`
    try {
      const gwRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(items, gwBigintReplacer),
      })
      const text = await gwRes.text()
      res.setHeader('content-type', 'application/json')
      res.status(gwRes.status).send(text)
    } catch (e) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Gateway estimate failed' })
    }
    return
  }

  res.status(400).json({ error: 'action param required: gateway-transfer | gateway-poll | gateway-estimate' })
})

// ── Invoices (public pay-link store) ─────────────────────────────────────────
// Keyed by invoice id. Persisted to DATA_DIR/invoices.json.
// GET /api/invoice/:id — public (no auth) — used by pay-link recipients
// POST /api/invoice    — upsert (auth optional; uses wallet header)
// DELETE /api/invoice/:id — requires wallet header matching the creator

interface StoredInvoice {
  id: string
  number: string
  status: string
  businessName: string
  businessEmail?: string
  businessAddress?: string
  customerName: string
  customerEmail?: string
  currency: string
  issueDate: string
  dueDate: string
  notes?: string
  paymentInstructions?: string
  payToAddress?: string
  items: Array<{ id: string; name: string; description?: string; quantity: number; unitPrice: number; discount?: number; tax?: number }>
  subtotal: number
  discountTotal: number
  taxTotal: number
  total: number
  payments: Array<{ id: string; date: string; amount: number; txHash?: string; note?: string }>
  amountPaid: number
  amountDue: number
  creatorAddress?: string
  createdAt: string
  updatedAt: string
}

const invoiceStore = new Map<string, StoredInvoice>(
  Object.entries(loadStore<Record<string, StoredInvoice>>('invoices', {}))
)

// ── Bank details to be paid on ────────────────────────────────────────────────
// The owner's app saves the account details they can receive money on (naira account, USD, EUR, GBP and so on) for a wallet they own, and the
// public pay pages and receipts read them. Details only, never balances. Saving needs a signed-in owner of the wallet; reading is public.
interface PayAccountRow { code: string; title: string; rows: Array<[string, string]> }
const payDetailsStore = new Map<string, PayAccountRow[]>(Object.entries(loadStore<Record<string, PayAccountRow[]>>('pay-details', {})))
const cleanPayAccounts = (v: unknown): PayAccountRow[] => {
  if (!Array.isArray(v)) return []
  const text = (x: unknown, n: number) => String(x ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n)
  const out: PayAccountRow[] = []
  for (const a of v.slice(0, 10) as Array<{ code?: unknown; title?: unknown; rows?: unknown }>) {
    const code = text(a?.code, 6).toUpperCase()
    if (!/^[A-Z]{3}$/.test(code) || !Array.isArray(a.rows)) continue
    const rows: Array<[string, string]> = []
    for (const r of (a.rows as unknown[]).slice(0, 12)) {
      if (!Array.isArray(r)) continue
      const k = text(r[0], 40), val = text(r[1], 160)
      if (k && val) rows.push([k, val])
    }
    if (rows.length) out.push({ code, title: text(a.title, 40) || code, rows })
  }
  return out
}
app.post('/api/pay-details', walletGuard(headerWallet), (req, res) => {
  const wallet = String(req.headers['x-wallet-address'] ?? '').toLowerCase()
  const accounts = cleanPayAccounts((req.body as { accounts?: unknown } | undefined)?.accounts)
  if (accounts.length) payDetailsStore.set(wallet, accounts)
  else payDetailsStore.delete(wallet)
  debouncedSave('pay-details', Object.fromEntries(payDetailsStore))
  res.json({ success: true, saved: accounts.length })
})
app.get('/api/pay-details/:address', (req, res) => {
  const a = String(req.params.address ?? '').toLowerCase()
  if (!/^0x[0-9a-f]{40}$/.test(a)) { res.status(400).json({ success: false, accounts: [] }); return }
  res.setHeader('Cache-Control', 'public, max-age=60')
  res.json({ success: true, accounts: payDetailsStore.get(a) ?? [] })
})

// Public GET — no auth required so pay links work for anyone
app.get('/api/invoices/:id', (req, res) => {
  const inv = invoiceStore.get(req.params.id)
  if (!inv) { res.status(404).json({ success: false, error: 'Invoice not found' }); return }
  // The person paying sees the invoice, not who owns it or the customer's email.
  const { creatorAddress: _c, customerEmail: _e, ...publicInvoice } = inv as StoredInvoice & { customerEmail?: string }
  void _c; void _e
  res.json({ success: true, invoice: publicInvoice })
})

// Upsert — called by the client whenever an invoice is created or updated
app.post('/api/invoices', (req, res) => {
  const body = req.body as Partial<StoredInvoice>
  if (!body.id || !body.businessName || !body.customerName) {
    res.status(400).json({ success: false, error: 'id, businessName, customerName required' }); return
  }
  const creator = (req.headers['x-wallet-address'] as string | undefined ?? '').toLowerCase()
  const existing = invoiceStore.get(body.id)
  // An invoice can only be changed by the wallet that made it.
  if (existing?.creatorAddress && existing.creatorAddress !== creator) { res.status(403).json({ success: false, error: 'This invoice belongs to another account.' }); return }
  const inv: StoredInvoice = {
    ...(existing ?? {}),
    ...body,
    id: body.id,
    number: body.number ?? existing?.number ?? body.id,
    status: body.status ?? existing?.status ?? 'draft',
    businessName: body.businessName,
    customerName: body.customerName,
    currency: body.currency ?? existing?.currency ?? 'USDC',
    issueDate: body.issueDate ?? existing?.issueDate ?? new Date().toISOString().slice(0, 10),
    dueDate: body.dueDate ?? existing?.dueDate ?? new Date().toISOString().slice(0, 10),
    items: body.items ?? existing?.items ?? [],
    subtotal: body.subtotal ?? existing?.subtotal ?? 0,
    discountTotal: body.discountTotal ?? existing?.discountTotal ?? 0,
    taxTotal: body.taxTotal ?? existing?.taxTotal ?? 0,
    total: body.total ?? existing?.total ?? 0,
    payments: body.payments ?? existing?.payments ?? [],
    amountPaid: body.amountPaid ?? existing?.amountPaid ?? 0,
    amountDue: body.amountDue ?? existing?.amountDue ?? 0,
    creatorAddress: creator || existing?.creatorAddress,
    createdAt: existing?.createdAt ?? body.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  invoiceStore.set(inv.id, inv)
  debouncedSave('invoices', Object.fromEntries(invoiceStore))
  res.json({ success: true, invoice: inv })
})

// Delete — only the creator can delete
app.delete('/api/invoices/:id', (req, res) => {
  const creator = (req.headers['x-wallet-address'] as string | undefined ?? '').toLowerCase()
  const inv = invoiceStore.get(req.params.id)
  if (!inv) { res.status(404).json({ success: false, error: 'Not found' }); return }
  if (inv.creatorAddress !== creator) {
    res.status(403).json({ success: false, error: 'Forbidden' }); return
  }
  invoiceStore.delete(req.params.id)
  debouncedSave('invoices', Object.fromEntries(invoiceStore))
  res.json({ success: true })
})

// ── Invoice payment claim + reconciliation ────────────────────────────────────
// POST /api/invoice-claim { invoiceId, txHash?, payerName? }
// Scans Arc for a matching USDC transfer, generates an AI verdict, notifies
// the merchant in-app and by email.
const ARC_CLAIM_RPC = process.env.RPC_PROXY_BASE_URL && process.env.RPC_PROXY_TOKEN
  ? `${process.env.RPC_PROXY_BASE_URL}/api/rpc/5042?_rpc_token=${process.env.RPC_PROXY_TOKEN}`
  : 'https://rpc.mainnet.arc.io' // arc-studio-allow-onchain-literal
const USDC_ARC_CLAIM = '0x3600000000000000000000000000000000000000' // arc-studio-allow-onchain-literal
const TRANSFER_SIG_CLAIM = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // arc-studio-allow-onchain-literal

async function claimArcRpc(method: string, params: unknown[]): Promise<unknown> {
  const r = await fetch(ARC_CLAIM_RPC, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const j = await r.json() as { result?: unknown; error?: { message: string } }
  if (j.error) throw new Error(j.error.message)
  return j.result
}

async function findInvoiceTransfer(toAddress: string, expectedAmount: number, issuedAt: string) {
  try {
    const expRaw = BigInt(Math.round(expectedAmount * 1_000_000))
    const nowBlock = Number(await claimArcRpc('eth_blockNumber', []))
    const ageSeconds = Math.max(0, (Date.now() - new Date(issuedAt).getTime()) / 1000)
    const fromBlock = Math.max(0, nowBlock - Math.min(Math.ceil(ageSeconds / 1.4) + 200, Math.ceil(30 * 86400 / 1.4)))
    const toTopic = '0x' + toAddress.replace(/^0x/, '').toLowerCase().padStart(64, '0')
    const logs = await claimArcRpc('eth_getLogs', [{
      fromBlock: '0x' + fromBlock.toString(16), toBlock: 'latest',
      address: USDC_ARC_CLAIM, topics: [TRANSFER_SIG_CLAIM, null, toTopic],
    }]) as Array<{ data: string; transactionHash: string }>
    for (const log of (logs ?? []).reverse()) {
      const amt = BigInt('0x' + log.data.replace(/^0x/, '').padStart(64, '0'))
      if (payEnough(amt, expRaw))
        return { matched: true, txHash: log.transactionHash, foundAmount: Number(amt) / 1_000_000 }
    }
  } catch (e) { console.warn('[invoice-claim] scan failed:', e) }
  return { matched: false, txHash: undefined, foundAmount: undefined }
}

app.post('/api/invoice-claim', async (req, res) => {
  const { invoiceId, txHash: claimedTxHash, payerName } =
    (req.body ?? {}) as { invoiceId?: string; txHash?: string; payerName?: string }
  if (!invoiceId) { res.status(400).json({ success: false, error: 'invoiceId required' }); return }

  const inv = invoiceStore.get(invoiceId)
  if (!inv) { res.status(404).json({ success: false, error: 'Invoice not found' }); return }

  const claimId   = `claim-${genToken(6)}`
  const issuedAt  = inv.issueDate ?? inv.createdAt ?? new Date(Date.now() - 7 * 86400_000).toISOString()
  const { matched, txHash: foundTxHash, foundAmount } = inv.payToAddress
    ? await findInvoiceTransfer(inv.payToAddress, inv.amountDue, issuedAt)
    : { matched: false, txHash: undefined, foundAmount: undefined }

  const resolvedTxHash  = foundTxHash ?? claimedTxHash
  const customerDisplay = payerName ?? inv.customerName ?? 'Your customer'
  const currency        = inv.currency ?? 'USDC'

  // AI summary
  let aiSummary = matched
    ? `Payment of ${(foundAmount ?? inv.amountDue).toFixed(2)} ${currency} confirmed on the Arc blockchain — funds are in your wallet.`
    : `${customerDisplay} claims to have sent ${inv.amountDue.toFixed(2)} ${currency} — no matching transfer found yet. Check your wallet in a few minutes.`
  const llmPrompt = matched
    ? `Invoice ${inv.number}: ${customerDisplay} paid ${(foundAmount ?? inv.amountDue).toFixed(2)} ${currency} (tx ${resolvedTxHash?.slice(0, 14)}). One sentence confirming payment is in the merchant wallet.`
    : `Invoice ${inv.number}: ${customerDisplay} claimed ${inv.amountDue.toFixed(2)} ${currency} but no onchain transfer found. One sentence telling the merchant to check their wallet in a few minutes.`
  const callLlm = async (key: string, base: string, model: string) => {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [
        { role: 'system', content: 'You are the Nαn payment reconciliation AI. One concise sentence, no markdown.' },
        { role: 'user', content: llmPrompt },
      ], max_tokens: 80 }),
    })
    const d = await r.json() as { choices?: Array<{ message: { content: string } }> }
    return d.choices?.[0]?.message?.content?.trim() ?? ''
  }
  if (process.env.GROQ_API_KEY) {
    try { const s = await callLlm(process.env.GROQ_API_KEY, 'https://api.groq.com/openai/v1', 'llama-3.1-8b-instant'); if (s) aiSummary = s } catch { /* fallthrough */ }
  } else if (process.env.OPENAI_API_KEY) {
    try { const s = await callLlm(process.env.OPENAI_API_KEY, 'https://api.openai.com/v1', 'gpt-4o-mini'); if (s) aiSummary = s } catch { /* fallthrough */ }
  }

  // Update invoice store
  if (matched) {
    invoiceStore.set(invoiceId, { ...inv, status: 'paid', amountPaid: inv.total, amountDue: 0,
      paidAt: new Date().toISOString(), paidTxHash: resolvedTxHash } as StoredInvoice & { paidAt?: string; paidTxHash?: string })
    debouncedSave('invoices', Object.fromEntries(invoiceStore))
  }

  // In-app notification to creator
  const creatorWallet = inv.creatorAddress ?? ''
  if (creatorWallet) {
    addNotification(creatorWallet, {
      type: (matched ? 'invoice_paid' : 'invoice_claimed') as AppNotification['type'],
      title: matched ? `Invoice ${inv.number} paid ✓` : `Payment claimed — ${inv.number}`,
      body: aiSummary,
      invoiceId,
    })
  }

  // Email notification
  if (inv.businessEmail) {
    try {
      const { invoiceClaimEmail } = await import('../api/_emails.js')
      const { subject, html } = invoiceClaimEmail({
        invoiceNumber: inv.number, customerName: customerDisplay,
        amount: inv.amountDue, currency, matched, txHash: resolvedTxHash, aiSummary, invoiceId,
      })
      await sendTransactionalEmail(inv.businessEmail, subject, html)
    } catch (e) { console.warn('[invoice-claim] email failed:', e) }
  }

  res.json({ success: true, claimId, matched, txHash: resolvedTxHash, aiSummary })
})

app.get(/^(?!\/api).*$/, (_req, res) => {
  res.sendFile(path.join(DIST, 'index.html'))
})

// ── start ──────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Nαn API running on port ${PORT}`)
  if (!process.env.OPENAI_API_KEY && !process.env.GROQ_API_KEY) console.log('  ⚠  OPENAI_API_KEY / GROQ_API_KEY not set — using mock AI replies')
  if (process.env.OPENAI_API_KEY) console.log('  ✓  OpenAI GPT-4o-mini enabled for AI chat')
  else if (process.env.GROQ_API_KEY) console.log('  ✓  Groq LLaMA enabled for AI chat')
  if (!process.env.CIRCLE_DEVELOPER_CONTROLLED_API_KEY) console.log('  ⚠  CIRCLE_DEVELOPER_CONTROLLED_API_KEY not set — using mock wallets')
  if (!process.env.SMTP_USER) console.log('  ⚠  SMTP not configured — OTP codes printed to console')
  startChainWatcher()
  startBotSchedule()
})
