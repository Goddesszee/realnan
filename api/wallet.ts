/**
 * api/wallet.ts — NAN wallet handler (user-controlled wallets)
 *
 * All Circle operations use user-controlled wallets (UCW) — the user retains
 * custody via 2-of-2 MPC. Developer-controlled wallets are never used here.
 *
 * Login paths supported:
 *   - Email OTP  → createDeviceTokenForEmailLogin → W3S OTP popup
 *   - Google     → createDeviceTokenForSocialLogin → W3S social popup
 *   - Wagmi      → no server needed (browser wallet signs directly)
 *   - Passkey    → no server needed (Circle Modular Wallets, client-side)
 *
 * Actions (all POST unless noted):
 *   device-token       POST  get device token for social (Google) login
 *   request-otp        POST  get device token + OTP token for email login
 *   initialize         POST  create user PIN + wallets (first-time setup)
 *   list               GET   list wallets for a userToken
 *   create-transfer    POST  create a USDC transfer challenge (returns challengeId)
 *   create-contract-exec POST create a contract execution challenge
 *   poll-tx            POST  poll a transaction until terminal state
 *   list-balances      POST  get token balances for a wallet
 *   ucw-swap-estimate  POST  get a swap quote for a UCW user (no signing)
 *   ucw-swap-start     POST  start a UCW swap — returns challengeId for W3S PIN approval
 *   ucw-swap-confirm   POST  confirm UCW swap after PIN — polls until terminal
 *   ucw-bridge-start   POST  start a UCW CCTP V2 bridge — returns challengeId
 *   ucw-bridge-confirm POST  confirm UCW bridge after PIN — polls until terminal
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { initiateUserControlledWalletsClient, Blockchain } from '@circle-fin/user-controlled-wallets'
import { circleKeyInfo, requireCircleKey } from './_circle-key.js'
import { AppKit } from '@circle-fin/app-kit'
import { clientIp, rateLimit, sameOrigin } from './_auth-core.js'
import { bridgeFeeConfig, swapFeeConfig } from './_fee-config.js'
import { BUSINESS_WALLET_NAME, BUSINESS_WALLET_REF, findBusinessWallet, type WalletRow } from './_business-wallet.js'

// ── helpers ──────────────────────────────────────────────────────────────────

function apiKey(): string | undefined {
  return circleKeyInfo()?.key
}

/** App Kit swap needs a Circle API key in its config on mainnet. KIT_KEY (legacy kit key) wins if set, else the LIVE Circle API key. */
function swapApiKey(fallback: string): string {
  return (process.env.KIT_KEY ?? process.env.CIRCLE_KIT_KEY ?? '').trim().replace(/^["']|["']$/g, '') || fallback
}

const swapFeeCfg = swapFeeConfig
const bridgeFeeCfg = (amount: string) => bridgeFeeConfig(amount)

/**
 * The account type of one of the person's own Circle wallets, as Circle lists it. The personal wallet is a smart account (SCA) and the business
 * wallet is a plain one (EOA), so a swap must be built for the right kind. Falls back to SCA when Circle does not say.
 */
async function ucwAccountType(userToken: string, walletId: string): Promise<'SCA' | 'EOA'> {
  try {
    const list = (await ucwClient().listWallets({ userToken })).data?.wallets ?? []
    const w = list.find(x => x.id === walletId) as { accountType?: string } | undefined
    return w?.accountType === 'EOA' ? 'EOA' : 'SCA'
  } catch { return 'SCA' }
}

function ucwClient() {
  const key = requireCircleKey()
  return initiateUserControlledWalletsClient({ apiKey: key })
}

function err(res: VercelResponse, status: number, message: string) {
  return res.status(status).json({ error: message })
}

const TERMINAL_STATES = new Set(['COMPLETE', 'FAILED', 'DENIED', 'CANCELLED'])

async function pollTransaction(userToken: string, transactionId: string, timeoutMs = 45_000) {
  const client = ucwClient()
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 2000))
    const resp = await client.getTransaction({ userToken, id: transactionId })
    const tx = resp.data?.transaction
    if (!tx) continue
    if (TERMINAL_STATES.has(tx.state ?? '')) return tx
  }
  return null
}

// ── main handler ─────────────────────────────────────────────────────────────

async function handleWallet(req: VercelRequest, res: VercelResponse) {
  // These calls carry a person's Circle session, so only this site's own pages (or sites named in AUTH_ALLOWED_ORIGINS) may make them.
  const origin = String(req.headers.origin ?? '')
  if (origin && !sameOrigin(req)) return res.status(403).json({ error: 'Request blocked.' })
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-token')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'OPTIONS') return res.status(200).end()

  // ── GET /api/wallet?action=health — non-secret setup check (open in a browser) ──
  if (req.method === 'GET' && req.query.action === 'health') {
    const info = circleKeyInfo()
    return res.json({
      circleApiKey: info ? { env: info.env, type: info.kind } : 'missing',
      mainnetReady: info?.kind === 'live',
      hint: !info ? 'Set CIRCLE_API_KEY to a LIVE_API_KEY:… key'
        : info.kind === 'test' ? 'This is a TEST key. Arc mainnet needs a LIVE_API_KEY:… key in CIRCLE_API_KEY'
        : 'Server key looks correct for mainnet',
    })
  }

  // ── GET /api/wallet?action=list ──────────────────────────────────────────
  if (req.method === 'GET') {
    const userToken = req.headers['x-user-token'] as string
    if (!userToken) return err(res, 401, 'x-user-token header required')
    try {
      const client = ucwClient()
      const response = await client.listWallets({ userToken })
      // Always list the Arc wallet first: much of the app (swap, send, login) takes wallets[0] as the user's
      // main wallet, and wallets created on other chains (for bridging) must never become the main one.
      const wallets = [...(response.data?.wallets ?? [])].sort((a, b) =>
        // the dedicated agent wallet (refId='agent') and the business wallet must never become the main wallet
        (Number(a.refId === 'agent' || a.refId === BUSINESS_WALLET_REF) - Number(b.refId === 'agent' || b.refId === BUSINESS_WALLET_REF)) ||
        Number(/^ARC(-|$)/.test(String(b.blockchain))) - Number(/^ARC(-|$)/.test(String(a.blockchain))))

      // Write a session record to Redis so community endpoints (suggestions,
      // feedback, support) can resolve this user from their sessionToken.
      try {
        const { getRedis } = await import('./_redis.js')
        const kv = getRedis()
        if (kv && wallets.length > 0) {
          const wallet = wallets[0]
          // Use wallet address as the identity key — resolveSession in community.ts
          // accepts 0x addresses as valid email-equivalent identities.
          const email = wallet.address ?? ''
          await kv.set(`session:${userToken}`, {
            email,
            walletAddress: wallet.address ?? '',
            walletId: wallet.id ?? '',
            createdAt: Date.now(),
          }, { ex: 60 * 60 * 24 * 7 }) // 7 days
        }
      } catch { /* Redis not configured — skip session write */ }

      return res.json({ wallets })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  if (req.method !== 'POST') return err(res, 405, 'Method not allowed')

  const body = (req.body ?? {}) as Record<string, string>
  const action = body.action ?? (req.query.action as string)

  // ── device-token — social (Google) login ──────────────────────────────────
  if (action === 'device-token') {
    const { deviceId } = body
    if (!deviceId) return err(res, 400, 'deviceId required')
    // This route needs no sign-in (it runs before one exists), so it is rate-limited per address to protect the Circle quota.
    try {
      const { getRedis } = await import('./_redis.js')
      const kv = getRedis()
      if (kv && !(await rateLimit(kv, 'devtoken', clientIp(req), 40, 600))) return res.status(429).json({ error: 'Too many tries. Please wait a few minutes.' })
    } catch { /* Redis unavailable: allow, like the email code limit below */ }
    try {
      const client = ucwClient()
      const response = await client.createDeviceTokenForSocialLogin({ deviceId })
      const { deviceToken, deviceEncryptionKey } = response.data ?? {}
      return res.json({ deviceToken, deviceEncryptionKey })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── request-otp — email login (rate-limited: 5 per email per 10 min) ────────
  if (action === 'request-otp') {
    const { deviceId, email } = body
    if (!deviceId || !email) return err(res, 400, 'deviceId and email required')

    // Rate limit: max 5 OTP requests per normalised email per 10 minutes.
    // Gracefully skipped when Redis is not configured (no silent failure).
    try {
      const { getRedis } = await import('./_redis.js')
      const kv = getRedis()
      if (kv) {
        const key = `otp_rl:${email.toLowerCase().trim()}`
        const count = await kv.incr(key)
        if (count === 1) await kv.expire(key, 600) // 10-minute window
        if (count > 5) {
          return res.status(429).json({ error: 'Too many code requests. Please wait 10 minutes and try again.' })
        }
        // Also per person (by address): one machine cannot send login emails to thousands of different inboxes.
        const ipKey = `otp_rl_ip:${String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()}`
        const ipCount = await kv.incr(ipKey)
        if (ipCount === 1) await kv.expire(ipKey, 3600)
        if (ipCount > 15) return res.status(429).json({ error: 'Too many code requests. Please try again later.' })
      } else {
        return res.status(503).json({ error: 'Sign-in is not available right now. Please try again later.' })
      }
    } catch { return res.status(503).json({ error: 'Sign-in is not available right now. Please try again later.' }) }
    if (!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(String(email)) || String(email).length > 254) return err(res, 400, 'A valid email is required')

    // Signing in (purpose 'login'): anyone who can read the code Circle emails to them may sign in, whatever their account uses. The email is
    // noted against this device so the sign-in can land in their own account. Opening a business or Agent wallet is different: an email that
    // belongs to another account cannot be used for it, because each wallet belongs to one account. (No purpose means the stricter rule.)
    const login = body.purpose === 'login'
    try {
      const { getRedis } = await import('./_redis.js')
      const kv = getRedis()
      if (kv && login) {
        const { normEmail, sha256 } = await import('./_auth-core.js')
        await kv.set(`auth:otpdev:${sha256(String(deviceId))}`, { email: normEmail(String(email)), t: Date.now() }, { ex: 900 })
      } else if (kv) {
        const { uidByEmail, getUser, getSession } = await import('./_auth-core.js')
        const holder = await uidByEmail(kv as never, String(email))
        if (holder) {
          const sess = await getSession(kv as never, req as never)
          const owner = await getUser(kv as never, holder)
          if (sess?.uid !== holder && !(owner?.methods ?? []).includes('circle')) {
            return res.status(409).json({ error: 'That email already belongs to a Nαn account. Sign in with Google or your passkey instead.', code: 'email_taken' })
          }
        }
      }
    } catch { /* a courtesy check: the code Circle emails still proves who owns the inbox */ }

    try {
      const client = ucwClient()
      const response = await client.createDeviceTokenForEmailLogin({ deviceId, email })
      const { deviceToken, deviceEncryptionKey, otpToken } = response.data ?? {}
      return res.json({ deviceToken, deviceEncryptionKey, otpToken })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── initialize — first-time PIN + wallet creation ──────────────────────────
  if (action === 'initialize') {
    const { userToken } = body
    if (!userToken) return err(res, 400, 'userToken required')
    try {
      const client = ucwClient()
      const response = await client.createUserPinWithWallets({
        userToken,
        blockchains: [Blockchain.Arc],
        accountType: 'SCA',
      })
      return res.json({ challengeId: response.data?.challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      // 155106 = user already initialized
      if (code === 155106) return res.json({ code: 155106, message: 'User already initialized' })
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── ucw-create-wallet — add the user's wallet on another chain (PIN challenge) ─────────
  // Needed so email/Google users can bridge FROM chains other than Arc. Circle: POST /user/wallets
  // with the new blockchain and the same user token (SCA wallets: one blockchain per request).
  if (action === 'ucw-create-wallet') {
    const { userToken, blockchain } = body
    const ALLOWED = ['ETH', 'BASE', 'ARB', 'OP', 'MATIC', 'AVAX', 'UNI']
    if (!userToken || !ALLOWED.includes(String(blockchain)))
      return err(res, 400, `userToken and blockchain (${ALLOWED.join('|')}) required`)
    try {
      const client = ucwClient()
      const response = await client.createWallet({
        userToken,
        blockchains: [blockchain as never],
        // EOA on other chains: the user pays gas in that chain's native token (ETH on Base/Ethereum),
        // so no Gas Station policy is needed there. (Arc stays SCA — its gas is USDC.)
        accountType: 'EOA',
      })
      return res.json({ challengeId: response.data?.challengeId })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Could not create wallet')
    }
  }

  // ── business wallet: the business account's own USDC and EURC wallet on Arc ──────────────
  // A second user-controlled wallet under the same person, told apart by its reference id. The person's PIN approves it; Nαn holds no key.
  if (action === 'ucw-business-wallet-create') {
    const { userToken } = body
    if (!userToken) return err(res, 400, 'userToken required')
    try {
      const client = ucwClient()
      const existing = await client.listWallets({ userToken })
      if (findBusinessWallet((existing.data?.wallets ?? []) as WalletRow[])) return res.json({ code: 'exists', message: 'The business wallet already exists' })
      const response = await client.createWallet({
        userToken,
        blockchains: [Blockchain.Arc],
        // EOA on Arc: gas is USDC from the wallet itself, so no gas policy is needed and it never collides with the personal SCA wallet.
        accountType: 'EOA',
        metadata: [{ name: BUSINESS_WALLET_NAME, refId: BUSINESS_WALLET_REF }],
      })
      return res.json({ challengeId: response.data?.challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      if (code === 155104) return res.status(401).json({ error: 'Please sign in again to continue. Your money is safe.', code: 155104 })
      return err(res, 500, e instanceof Error ? e.message : 'Could not create the business wallet')
    }
  }

  if (action === 'ucw-business-wallet') {
    const { userToken } = body
    if (!userToken) return err(res, 400, 'userToken required')
    try {
      const client = ucwClient()
      const r = await client.listWallets({ userToken })
      const found = findBusinessWallet((r.data?.wallets ?? []) as WalletRow[])
      return res.json({ wallet: found })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      if (code === 155104) return res.status(401).json({ error: 'Please sign in again to continue. Your money is safe.', code: 155104 })
      return err(res, 500, e instanceof Error ? e.message : 'Could not read wallets')
    }
  }

  // ── create-transfer — USDC send challenge ─────────────────────────────────
  if (action === 'create-transfer') {
    const { userToken, walletId, destinationAddress, amount, tokenAddress, blockchain } = body
    if (!userToken || !walletId || !destinationAddress || !amount)
      return err(res, 400, 'userToken, walletId, destinationAddress, amount required')
    try {
      const client = ucwClient()
      const response = await client.createTransaction({
        userToken,
        walletId,
        destinationAddress,
        amounts: [amount],
        blockchain: (blockchain ?? 'ARC') as Parameters<typeof client.createTransaction>[0]['blockchain'],
        tokenAddress: tokenAddress ?? '',
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
      })
      return res.json({ challengeId: response.data?.challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      if (code === 155104) return res.status(401).json({ error: 'Please sign in again to continue. Your money is safe.', code: 155104 })
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── create-contract-exec — smart contract execution challenge ─────────────
  if (action === 'create-contract-exec') {
    const { userToken, walletId, walletAddress, blockchain, contractAddress, abiFunctionSignature, abiParameters, callData, amount } = body
    if (!userToken || (!walletId && !walletAddress) || !contractAddress)
      return err(res, 400, 'userToken, (walletId or walletAddress+blockchain), contractAddress required')
    try {
      const client = ucwClient()
      // blockchain + walletAddress are mutually exclusive with walletId (Circle SDK rule).
      // When a destination blockchain is specified (cross-chain execution), use walletAddress+blockchain.
      // Otherwise fall back to walletId (same-chain execution on the wallet's home chain).
      const params: Record<string, unknown> = {
        userToken,
        contractAddress,
        fee: { type: 'level', config: { feeLevel: 'MEDIUM' } },
      }
      if (blockchain && walletAddress) {
        params.walletAddress = walletAddress
        params.blockchain = blockchain
      } else {
        params.walletId = walletId
      }
      if (callData) {
        params.callData = callData
      } else {
        params.abiFunctionSignature = abiFunctionSignature
        params.abiParameters = abiParameters ? JSON.parse(abiParameters) : []
      }
      if (amount) params.amount = amount
      const response = await client.createUserTransactionContractExecutionChallenge(
        params as Parameters<typeof client.createUserTransactionContractExecutionChallenge>[0]
      )
      return res.json({ challengeId: response.data?.challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      if (code === 155104) return res.status(401).json({ error: 'Please sign in again to continue. Your money is safe.', code: 155104 })
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── poll-tx — get transaction state ───────────────────────────────────────
  if (action === 'poll-tx') {
    const { userToken, transactionId } = body
    if (!userToken || !transactionId)
      return err(res, 400, 'userToken and transactionId required')
    try {
      const client = ucwClient()
      const response = await client.getTransaction({ userToken, id: transactionId })
      return res.json({ transaction: response.data?.transaction })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── list-balances — token balances for a wallet ───────────────────────────
  if (action === 'list-balances') {
    const { userToken, walletId } = body
    if (!userToken || !walletId) return err(res, 400, 'userToken and walletId required')
    try {
      const client = ucwClient()
      const response = await client.getWalletTokenBalance({ walletId, userToken })
      return res.json({ tokenBalances: response.data?.tokenBalances ?? [] })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Circle API error')
    }
  }

  // ── ucw-swap-estimate — get a swap quote (no signing) ────────────────────
  // Uses Circle App Kit + UCW adapter read-only path.
  if (action === 'ucw-swap-estimate') {
    const { userToken, walletAddress, walletId, tokenIn, tokenOut, amountIn, slippageBps } = body
    if (!userToken || !walletAddress || !walletId || !tokenIn || !tokenOut || !amountIn)
      return err(res, 400, 'userToken, walletAddress, walletId, tokenIn, tokenOut, amountIn required')

    const key = apiKey()
    if (!key) return err(res, 503, 'CIRCLE_API_KEY not configured')

    try {
      const { createCircleUserWalletAdapter } = await import('@circle-fin/adapter-circle-wallets/ucw/server')
      const kit = new AppKit()
      const adapter = await createCircleUserWalletAdapter({
        apiKey: key,
        userToken,
        walletId,
        walletAddress: walletAddress as `0x${string}`,
        chain: 'Arc',
        accountType: await ucwAccountType(userToken, walletId),
      })
      const estimate = await kit.estimateSwap({
        from: { adapter, chain: 'Arc' },
        tokenIn, tokenOut, amountIn,
        // SCA wallets (UCW) must use 'approve' — USDC permit uses ecrecover which rejects SCA signatures
        config: { slippageBps: slippageBps ? Number(slippageBps) : 300, allowanceStrategy: 'approve', apiKey: swapApiKey(key), ...swapFeeCfg() },
      })
      return res.json({ estimate })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Swap estimate failed')
    }
  }

  // ── ucw-swap-start — begin a UCW swap, return challengeId ────────────────
  // The App Kit calls onChallenge with the challengeId the user must approve
  // via the W3S SDK PIN popup in the browser. We race the swap start against
  // the challenge arriving (fast), then return the challengeId.
  if (action === 'ucw-swap-start') {
    const { userToken, walletAddress, walletId, tokenIn, tokenOut, amountIn, slippageBps } = body
    if (!userToken || !walletAddress || !walletId || !tokenIn || !tokenOut || !amountIn)
      return err(res, 400, 'userToken, walletAddress, walletId, tokenIn, tokenOut, amountIn required')

    const key = apiKey()
    if (!key) return err(res, 503, 'CIRCLE_API_KEY not configured')

    try {
      const { createCircleUserWalletAdapter } = await import('@circle-fin/adapter-circle-wallets/ucw/server')
      const kit = new AppKit()

      let resolveChallenge!: (id: string) => void
      let rejectChallenge!: (e: Error) => void
      const challengePromise = new Promise<string>((resolve, reject) => { resolveChallenge = resolve; rejectChallenge = reject })
      challengePromise.catch(() => { /* surfaced via Promise.race below */ })

      const adapter = await createCircleUserWalletAdapter({
        apiKey: key,
        userToken,
        walletId,
        walletAddress: walletAddress as `0x${string}`,
        chain: 'Arc',
        accountType: await ucwAccountType(userToken, walletId),
        onChallenge: ({ challengeId }: { challengeId: string }) => { resolveChallenge(challengeId) },
      })

      // Fire swap (will pause at onChallenge)
      void kit.swap({
        from: { adapter, chain: 'Arc' },
        tokenIn, tokenOut, amountIn,
        // SCA wallets (UCW) must use 'approve' — USDC permit uses ecrecover which rejects SCA signatures
        config: { slippageBps: slippageBps ? Number(slippageBps) : 300, allowanceStrategy: 'approve', apiKey: swapApiKey(key), ...swapFeeCfg() },
      }).catch((e: unknown) => {
        // The swap failed before any PIN challenge was issued — report the real reason.
        console.error('[ucw-swap-start] kit.swap failed:', e)
        rejectChallenge(e instanceof Error ? e : new Error(String(e)))
      })

      // Wait for the challenge; must stay under the function's maxDuration (60s) so we reply with JSON.
      const challengeId = await Promise.race([
        challengePromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timed out waiting for the swap approval request. Please try again.')), 40_000)
        ),
      ])

      return res.json({ challengeId })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Swap start failed')
    }
  }

  // ── ucw-swap-confirm — poll swap transaction after PIN approval ───────────
  if (action === 'ucw-swap-confirm') {
    const { userToken, transactionId } = body
    if (!userToken || !transactionId)
      return err(res, 400, 'userToken and transactionId required')
    try {
      const tx = await pollTransaction(userToken, transactionId)
      if (!tx) return res.status(202).json({ pending: true })
      if (tx.state === 'COMPLETE')
        return res.json({ result: { txHash: tx.txHash, explorerUrl: `https://explorer.arc.io/tx/${tx.txHash}` } })
      return err(res, 400, `Swap ${tx.state ?? 'failed'}: ${tx.errorReason ?? ''}`)
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Swap confirm failed')
    }
  }

  // ── ucw-bridge-stream — streaming NDJSON bridge for UCW email/Google users ──
  // kit.bridge() fires onChallenge once per transaction (approve + burn = 2 challenges).
  // A single HTTP response cannot return two challenge IDs sequentially — so we use a
  // streaming NDJSON response. The server writes one JSON line per event:
  //   {"type":"challenge","challengeId":"...","step":"approve"|"burn"}
  //   {"type":"done","txHash":"..."}
  //   {"type":"error","message":"..."}
  // The client reads the stream line-by-line, shows the PIN popup for each challenge,
  // and waits for the next line. The Vercel function stays open for the full bridge.
  if (action === 'ucw-bridge-stream') {
    const { userToken, walletAddress, walletId, fromChain, destChain, amount, accountType: walletAccountType, recipientAddress } = body
    if (!userToken || !walletAddress || !walletId || !destChain || !amount)
      return err(res, 400, 'userToken, walletAddress, walletId, destChain, amount required')

    const CHAIN_MAP: Record<string, string> = {
      'Arc': 'Arc', 'Ethereum': 'Ethereum', 'Base': 'Base', 'Arbitrum': 'Arbitrum',
      'Optimism': 'Optimism', 'Polygon': 'Polygon', 'Avalanche': 'Avalanche',
      'Unichain': 'Unichain', 'Linea': 'Linea', 'Sei': 'Sei', 'World_Chain': 'World_Chain',
      'Arbitrum One': 'Arbitrum', 'OP Mainnet': 'Optimism',
    }
    const srcChain = (fromChain ? (CHAIN_MAP[String(fromChain)] ?? 'Arc') : 'Arc') as Parameters<InstanceType<typeof AppKit>['bridge']>[0]['from']['chain']
    const dstChain = (CHAIN_MAP[String(destChain)] ?? String(destChain)) as Parameters<InstanceType<typeof AppKit>['bridge']>[0]['to']['chain']

    const key = apiKey()
    if (!key) return err(res, 503, 'CIRCLE_API_KEY not configured')

    // Set up streaming response
    res.setHeader('Content-Type', 'application/x-ndjson')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    const send = (obj: Record<string, unknown>) => {
      try { res.write(JSON.stringify(obj) + '\n') } catch { /* client disconnected */ }
    }

    try {
      const { createCircleUserWalletAdapter, toCircleBlockchain } = await import('@circle-fin/adapter-circle-wallets/ucw/server')
      const kit = new AppKit()

      // Queue of pending challenges — onChallenge may fire multiple times (approve + burn)
      const challengeQueue: string[] = []
      let stepIndex = 0
      const STEP_NAMES = ['approve', 'burn'] as const

      // onChallenge fires once per transaction the bridge needs to sign
      const onChallenge = ({ challengeId }: { challengeId: string }) => {
        const step = STEP_NAMES[stepIndex] ?? 'sign'
        stepIndex++
        challengeQueue.push(challengeId)
        send({ type: 'challenge', challengeId, step })
        console.log('[ucw-bridge-stream]', srcChain, '->', dstChain, 'challenge', step, challengeId)
      }

      // Source on another chain (EOA or SCA wallet created there): sign with that one wallet and let Circle's
      // forwarder mint to the user's Arc address, so no wallet/gas is needed on the destination.
      const useFwd = srcChain !== dstChain && /^0x[0-9a-fA-F]{40}$/.test(String(recipientAddress ?? ''))
      const isSameChain = srcChain === dstChain
      // Ask Circle what kind of wallet this is rather than trusting the page: a business wallet is a plain (EOA) account, and
      // signing it as a smart account fails.
      const acctType: 'EOA' | 'SCA' = walletAccountType === 'EOA' ? 'EOA' : await ucwAccountType(String(userToken), String(walletId))
      const adapter = acctType === 'EOA'
        ? await createCircleUserWalletAdapter({
            apiKey: key, userToken,
            wallet: { id: walletId, address: walletAddress as `0x${string}`, accountType: 'EOA', blockchain: toCircleBlockchain(srcChain as never) },
            onChallenge,
          } as never)
        : (isSameChain || useFwd)
          ? await createCircleUserWalletAdapter({
              apiKey: key, userToken, walletId,
              walletAddress: walletAddress as `0x${string}`,
              chain: srcChain, accountType: 'SCA',
              onChallenge,
            })
          : await createCircleUserWalletAdapter({
              apiKey: key, userToken,
              chains: [srcChain, dstChain] as [string, string],
              accountType: 'SCA',
              onChallenge,
            })

      // Run the bridge — this awaits the full flow (approve + burn + attestation + mint)
      // The onChallenge callback above streams each challengeId as it arrives.
      // A slow public RPC read (viem "Request exceeds defined timeout") before anything is signed is harmless
      // to retry, and the second try is normally instant — so do it here instead of making the user tap twice.
      const isTransient = (e: unknown) => /exceeds defined timeout|timed out|timeout|ETIMEDOUT|ECONNRESET|fetch failed|HTTP request failed/i.test(e instanceof Error ? e.message : String(e))
      let result!: { steps?: { name: string; state: string; txHash?: string; error?: string; message?: string }[]; state?: string }
      for (let attempt = 0; ; attempt++) {
        try {
          result = await kit.bridge({
        from: { adapter, chain: srcChain },
        to:   useFwd ? { chain: dstChain, recipientAddress: String(recipientAddress), useForwarder: true } : { adapter, chain: dstChain },
        amount,
        // Naira payouts earn their fee through the payout partner, so no second bridge fee is added on top.
        config: { ...bridgeFeeCfg(String(amount)) },
          } as never) as typeof result
          break
        } catch (e) {
          if (stepIndex === 0 && attempt < 2 && isTransient(e)) { console.warn('[ucw-bridge-stream] transient RPC error, retrying', attempt + 1); continue }
          throw e
        }
      }

      const burnStep = result.steps?.find(s => s.name === 'burn')
      const mintStep = result.steps?.find(s => s.name === 'mint')
      const txHash = mintStep?.txHash ?? burnStep?.txHash ?? ''

      if (result.state === 'success' || result.state === 'pending' ||
          (result.steps ?? []).filter(s => s.name !== 'mint').every(s => s.state === 'success')) {
        send({ type: 'done', txHash, steps: result.steps })
      } else {
        const failed = result.steps?.find(s => s.state === 'error')
        send({ type: 'error', message: String(failed?.error ?? failed?.message ?? `Bridge state: ${result.state ?? 'unknown'}`) })
      }
    } catch (e) {
      const raw = e instanceof Error ? e.message : 'Bridge failed'
      send({ type: 'error', message: /exceeds defined timeout|HTTP request failed|Raw Call Arguments|viem@/i.test(raw) ? 'The network was slow to respond. Nothing was sent — please tap Bridge again.' : raw })
    }
    return res.end()
  }

  // ── ucw-bridge-start — LEGACY: broken for CCTP V2 two-challenge flows ─────────
  // CCTP V2 requires TWO PIN challenges (approve + burn). This action only captures
  // the first one; the second fires into a dead promise and the burn step completes
  // without user confirmation or a visible step-tracker update.
  // DO NOT USE for new code — use ucw-bridge-stream instead.
  // Kept here only to avoid a 400 for any old callers that haven't migrated.
  if (action === 'ucw-bridge-start') {
    const { userToken, walletAddress, walletId, fromChain, destChain, amount, recipientAddress: _recipientAddress } = body
    if (!userToken || !walletAddress || !walletId || !destChain || !amount)
      return err(res, 400, 'userToken, walletAddress, walletId, destChain, amount required')

    const CHAIN_MAP: Record<string, string> = {
      'Arc': 'Arc', 'Ethereum': 'Ethereum', 'Base': 'Base', 'Arbitrum': 'Arbitrum',
      'Optimism': 'Optimism', 'Polygon': 'Polygon', 'Avalanche': 'Avalanche',
      'Unichain': 'Unichain', 'Linea': 'Linea', 'Sei': 'Sei', 'World_Chain': 'World_Chain',
      'Arbitrum One': 'Arbitrum', 'OP Mainnet': 'Optimism',
    }
    const srcChain  = (fromChain ? (CHAIN_MAP[String(fromChain)] ?? 'Arc') : 'Arc') as Parameters<InstanceType<typeof AppKit>['bridge']>[0]['from']['chain']
    const dstChain  = (CHAIN_MAP[String(destChain)] ?? String(destChain)) as Parameters<InstanceType<typeof AppKit>['bridge']>[0]['to']['chain']

    const key = apiKey()
    if (!key) return err(res, 503, 'CIRCLE_API_KEY not configured')

    try {
      const { createCircleUserWalletAdapter } = await import('@circle-fin/adapter-circle-wallets/ucw/server')
      const kit = new AppKit()

      let resolveChallenge!: (id: string) => void
      let rejectChallenge!: (e: Error) => void
      const challengePromise = new Promise<string>((resolve, reject) => { resolveChallenge = resolve; rejectChallenge = reject })
      challengePromise.catch(() => { /* surfaced via Promise.race below */ })

      const isSameChain = srcChain === dstChain
      const adapter = isSameChain
        ? await createCircleUserWalletAdapter({
            apiKey: key, userToken, walletId,
            walletAddress: walletAddress as `0x${string}`,
            chain: srcChain, accountType: 'SCA',
            onChallenge: ({ challengeId }: { challengeId: string }) => { resolveChallenge(challengeId) },
          })
        : await createCircleUserWalletAdapter({
            apiKey: key, userToken,
            chains: [srcChain, dstChain] as [string, string],
            accountType: 'SCA',
            onChallenge: ({ challengeId }: { challengeId: string }) => { resolveChallenge(challengeId) },
          })

      let lastStage = 'starting'
      try { (kit as unknown as { on: (a: string, h: (p: unknown) => void) => void }).on('*', (p: unknown) => {
        const m = p as { method?: string; values?: { name?: string } }
        lastStage = m?.method ?? m?.values?.name ?? lastStage
      }) } catch { /* events are best-effort */ }

      void kit.bridge({
        from: { adapter, chain: srcChain },
        to:   { adapter, chain: dstChain },
        amount,
        config: { ...bridgeFeeCfg(String(amount)) },
      }).catch((e: unknown) => {
        rejectChallenge(e instanceof Error ? e : new Error(String(e)))
      })

      const challengeId = await Promise.race([
        challengePromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timed out waiting for the bridge approval request (stuck at: ${lastStage}). Please try again.`)), 40_000)
        ),
      ])

      return res.json({ challengeId })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Bridge start failed')
    }
  }

  // ── ucw-bridge-confirm — poll bridge transaction after PIN approval ────────
  if (action === 'ucw-bridge-confirm') {
    const { userToken, transactionId } = body
    if (!userToken || !transactionId)
      return err(res, 400, 'userToken and transactionId required')
    try {
      const tx = await pollTransaction(userToken, transactionId)
      if (!tx) return res.status(202).json({ pending: true })
      if (tx.state === 'COMPLETE')
        return res.json({ success: true, txHash: tx.txHash, explorerUrl: `https://explorer.arc.io/tx/${tx.txHash}` })
      return err(res, 400, `Bridge ${tx.state ?? 'failed'}: ${tx.errorReason ?? ''}`)
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Bridge confirm failed')
    }
  }

  // ── get-challenge — fetch transactionId from a completed challenge ───────────
  // After sdk.execute() succeeds for CREATE_TRANSACTION, the SDK result has no
  // transactionId. Call this to retrieve it via getUserChallenge so we can poll.
  if (action === 'get-challenge') {
    const { userToken, challengeId } = body
    if (!userToken || !challengeId) return err(res, 400, 'userToken and challengeId required')
    try {
      const client = ucwClient()
      const response = await client.getUserChallenge({ userToken, challengeId })
      const challenge = response.data?.challenge
      // Circle challenges have no `transactionId` field: for CREATE_TRANSACTION the transaction
      // id is in `correlationIds[0]`. Normalise it so clients don't have to know.
      const transactionId = (challenge as { transactionId?: string } | undefined)?.transactionId
        ?? challenge?.correlationIds?.[0]
      return res.json({ challenge, transactionId })
    } catch (e) {
      return err(res, 500, e instanceof Error ? e.message : 'Get challenge failed')
    }
  }

  // ── sign-typed-data — EIP-712 typed data signing challenge ──────────────────
  // Creates a Circle sign-typed-data challenge. Required for Gateway BurnIntent
  // signing from UCW wallets (signMessage only does eth_sign, not eth_signTypedData).
  // The client executes the returned challengeId via sdk.execute() and reads
  // result.signature from the callback.
  if (action === 'sign-typed-data') {
    const { userToken, walletId, data } = body
    if (!userToken || !walletId || !data) return err(res, 400, 'userToken, walletId, data required')
    try {
      const client = ucwClient()
      const response = await client.signTypedData({ userToken, walletId, data })
      const challengeId = response.data?.challengeId
      if (!challengeId) return err(res, 500, 'Circle did not return a challengeId for sign-typed-data')
      return res.json({ challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      if (code === 155104) return res.status(401).json({ error: 'Please sign in again to continue. Your money is safe.', code: 155104 })
      return err(res, 500, e instanceof Error ? e.message : 'Sign typed data failed')
    }
  }

  // ── sign-message — EIP-191 / EIP-712 signing challenge ──────────────────────
  // Creates a Circle sign-message challenge on behalf of the user.
  // The client executes the returned challengeId via sdk.execute().
  if (action === 'sign-message') {
    const { userToken, walletId, message } = body
    if (!userToken || !walletId || !message) return err(res, 400, 'userToken, walletId, message required')
    try {
      const client = ucwClient()
      const response = await client.signMessage({ userToken, walletId, message })
      const challengeId = response.data?.challengeId
      if (!challengeId) return err(res, 500, 'Circle did not return a challengeId for sign-message')
      return res.json({ challengeId })
    } catch (e) {
      const code = (e as { response?: { data?: { code?: number } } })?.response?.data?.code
      if (code === 155104) return res.status(401).json({ error: 'Please sign in again to continue. Your money is safe.', code: 155104 })
      return err(res, 500, e instanceof Error ? e.message : 'Sign message failed')
    }
  }

  // ── refresh-session — restore an expired/lost session (email & social login) ─
  // Circle: POST /users/token/refresh needs the live userToken (X-User-Token) plus the
  // refreshToken from login and the SDK deviceId it is bound to. The response carries a fresh
  // userToken, a fresh encryptionKey and a ROTATED refreshToken — the client must store all three.
  if (action === 'refresh-session') {
    const { userToken, refreshToken, deviceId } = body
    if (!userToken || !refreshToken || !deviceId) return err(res, 400, 'userToken, refreshToken and deviceId required')
    try {
      const client = ucwClient()
      const response = await client.refreshUserToken({ userToken, refreshToken, deviceId })
      const data = response.data as { userToken?: string; encryptionKey?: string; refreshToken?: string } | undefined
      if (!data?.userToken) return err(res, 500, 'Circle returned no userToken on refresh')
      return res.json({ userToken: data.userToken, encryptionKey: data.encryptionKey, refreshToken: data.refreshToken })
    } catch (e) {
      // Token too old / revoked: 401 tells the client to force a full re-login.
      const status = (e as { response?: { status?: number } })?.response?.status ?? 500
      const msg = e instanceof Error ? e.message : 'Token refresh failed'
      return res.status(status === 401 || status === 403 ? 401 : 500).json({ error: msg })
    }
  }

  return err(res, 400, `Unknown action: ${action ?? '(none)'}`)
}

// Always answer with JSON, even on an unexpected crash, so the client never sees a plain-text error page.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    return await handleWallet(req, res)
  } catch (e) {
    console.error('[api/wallet] unhandled', e)
    if (!res.headersSent) return res.status(500).json({ error: e instanceof Error ? e.message : 'Wallet service error' })
  }
}
