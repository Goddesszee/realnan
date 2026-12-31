/**
 * api/_auth.ts - NAN sign-in. One route, POST /api/auth { action }, plus GET /api/auth?action=session.
 *
 * Accounts can be created only by Google or a passkey. Each account is one user id; Google sets its verified email at once,
 * and a passkey account can add one later (Settings > Account security).
 * Circle email sign-in (a code Circle emails to the person) also creates an account, tied to the wallet Circle verified. Setting
 * AUTH_ALLOW_LEGACY_SIGNIN=off closes that door (and the unlinked-wallet door) so only Google or a passkey can start an account.
 *
 * The browser gets only an HttpOnly cookie. Circle tokens stay sealed on the server and are handed to the page
 * only for the moment a PIN approval needs them.
 */
import { BUSINESS_WALLET_REF } from './_business-wallet.js'
import crypto from 'crypto'
import nodemailer from 'nodemailer'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { initiateUserControlledWalletsClient } from '@circle-fin/user-controlled-wallets'
import { getRedis } from './_redis.js'
import { requireCircleKey } from './_circle-key.js'
import { verifyOwnership } from './_proxim-device.js'
import {
  ADDR_RE, EMAIL_RE, LOCK_CHOICES, loadLockChoice, renewSession, saveLockChoice, setSessionLocked, touchSession, type Kv, attachEmailToLegacy, clientIp, createSession, createUser, destroySession, dropBizCircleCreds, dropCircleCreds, getSession, getUser,
  isKnownWallet, issueNonce, legacySigninAllowed, linkWallet, loadBizCircleCreds, loadCircleCreds, loadAgentCircleCreds, saveAgentCircleCreds, dropAgentCircleCreds, claimWallet, claimMessage, noStore, normEmail, publicUser, rateLimit, saveBizCircleCreds, saveCircleCreds, sameOrigin,
  sessionCookie, seal, sha256, signInMessage, siteHost, takeNonce, uidByEmail, uidByGoogle, uidByWallet, unseal, verifyGoogleIdToken, type UserRec,
} from './_auth-core.js'
import * as realDeviceKeys from './_device-key.js'
import { codeEmail } from './_emails.js'
import { fromAddress } from './_mailer.js'
import { saveContact } from './_contacts.js'
import { watchCircleSession } from './_account-watch.js'
import { createTrust, forgetAllPhones, forgetThisPhone, phoneIsTrusted, quickOn, signInWithPin, startFreshSession, trustCookie } from './_quick-signin.js'

const PURPOSES = new Set(['google', 'passkey', 'wallet', 'link'])

function fail(res: VercelResponse, status: number, error: string, code?: string) {
  return res.status(status).json({ error, ...(code ? { code } : {}) })
}

const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? process.env.VITE_GOOGLE_CLIENT_ID ?? '').trim().replace(/^["']|["']$/g, '')

async function sendCode(to: string, code: string): Promise<boolean> {
  const { subject, html, text } = codeEmail({ email: to, code })
  if (process.env.SMTP_HOST) {
    const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: parseInt(process.env.SMTP_PORT ?? '465'), secure: true, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
    await t.sendMail({ from: fromAddress(process.env.SMTP_USER), to, subject, html, text })
    return true
  }
  if (process.env.RESEND_API_KEY && process.env.RESEND_FROM) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAddress(process.env.RESEND_FROM), to, subject, html, text }),
    })
    return r.ok
  }
  return false
}

const safeEq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) }

type CircleClient = ReturnType<typeof initiateUserControlledWalletsClient>
let circleOverride: CircleClient | null = null
/** Tests only: stands in for Circle so the Circle sign-in paths can run without the network. */
let deviceKeys: typeof realDeviceKeys = realDeviceKeys
/** Tests only: stands in for the phone's secure hardware, so the session rules around phone unlock can be tested on their own. */
export const setDeviceKeysForTests = (d: unknown) => { deviceKeys = (d as typeof realDeviceKeys | null) ?? realDeviceKeys }
export const useCircleClientForTests = (c: unknown) => { circleOverride = (c as CircleClient | null) ?? null }
const circleClient = (): CircleClient => circleOverride ?? initiateUserControlledWalletsClient({ apiKey: requireCircleKey() })

/** Picks the Arc wallet (never the agent wallet) the way the rest of the app does. */
export async function primaryWallet(userToken: string): Promise<{ id: string; address: string } | null> {
  const client = circleClient()
  const list = (await client.listWallets({ userToken })).data?.wallets ?? []
  // Neither the agent wallet nor the business wallet is ever the person's main wallet, whatever order Circle lists them in.
  const side = (x: { refId?: string }) => Number(x.refId === 'agent' || x.refId === BUSINESS_WALLET_REF)
  const w = [...list].filter(x => x.refId !== BUSINESS_WALLET_REF).sort((a, b) =>
    (side(a) - side(b)) || Number(/^ARC(-|$)/.test(String(b.blockchain))) - Number(/^ARC(-|$)/.test(String(a.blockchain))))[0]
  return w?.address && w.id ? { id: w.id, address: w.address } : null
}

/**
 * Which other wallet of this person an address already is, if any: their main (linked) wallet, their business wallet or their Agent Wallet.
 * The business wallet, the Agent Wallet and the main wallet are always three different wallets.
 */
async function sameAsOwnWallet(kv: Kv, uid: string, address: string, kind: 'business' | 'agent'): Promise<'main' | 'business' | 'agent' | null> {
  const a = address.toLowerCase()
  const u = await getUser(kv, uid)
  if (u?.wallets.some(w => w.toLowerCase() === a)) return 'main'
  const main = await loadCircleCreds(kv, uid).catch(() => null)
  if (main && main.address.toLowerCase() === a) return 'main'
  if (kind !== 'business') { const b = await loadBizCircleCreds(kv, uid).catch(() => null); if (b && b.address.toLowerCase() === a) return 'business' }
  if (kind !== 'agent') { const g = await loadAgentCircleCreds(kv, uid).catch(() => null); if (g && g.address.toLowerCase() === a) return 'agent' }
  return null
}
const sameWalletMessage = (what: string, kind: 'business' | 'agent') => `That is already your ${what} wallet. Your main wallet, business wallet and Agent Wallet are always three different wallets. Use a different email for your ${kind === 'business' ? 'business' : 'Agent'} wallet.`

/** The Agent Wallet (the one tagged `agent`) of a Circle session. */
async function agentWalletOf(userToken: string): Promise<{ id: string; address: string } | null> {
  const list = (await circleClient().listWallets({ userToken })).data?.wallets ?? []
  const w = list.find(x => x.refId === 'agent')
  return w?.address && w.id ? { id: w.id, address: w.address } : null
}

/** When Circle issued a user token (seconds), read from the token itself. Circle has already accepted the token, so this only reads the time. */
function tokenIssuedAt(userToken: string): number | null {
  try {
    const part = userToken.split('.')[1]
    if (!part) return null
    const iat = (JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { iat?: unknown }).iat
    return typeof iat === 'number' && Number.isFinite(iat) ? iat : null
  } catch { return null }
}

/**
 * The account whose email a person just proved with a Circle email code, for an account that has no Circle wallet yet (a passkey account, or
 * a Google one that never finished its wallet). The email was recorded against this browser's device when the code was requested; it counts
 * only once, only for a short while, and only if Circle issued the token AFTER that request, so an older token cannot be paired with a
 * newer request for someone else's email.
 */
async function emailHolderForLogin(kv: Kv, body: Record<string, unknown>, userToken: string): Promise<UserRec | null> {
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
  if (!deviceId || deviceId.length > 200) return null
  const key = `auth:otpdev:${sha256(deviceId)}`
  const rec = await kv.get<{ email?: string; t?: number }>(key)
  if (!rec?.email || typeof rec.t !== 'number') return null
  await kv.del(key)
  if (Date.now() - rec.t > 15 * 60_000) return null
  const iat = tokenIssuedAt(userToken)
  if (iat === null || iat * 1000 < rec.t - 5_000) return null
  const uid = await uidByEmail(kv, rec.email)
  const holder = uid ? await getUser(kv, uid) : null
  return holder && !holder.methods.includes('circle') ? holder : null
}

/** A wallet signature that the nonce record says we asked for, for this site, this wallet and this purpose. */
async function checkSigned(kv: Kv, req: VercelRequest, body: Record<string, unknown>, purpose: string): Promise<string | null> {
  const address = typeof body.address === 'string' ? body.address : ''
  const signature = typeof body.signature === 'string' ? body.signature : ''
  if (!ADDR_RE.test(address) || !signature) return null
  const rec = await takeNonce(kv, body.nonceId)
  if (!rec || rec.purpose !== purpose || rec.address !== address.toLowerCase() || rec.host !== siteHost(req)) return null
  return (await verifyOwnership(address, rec.message, { type: 'signature', signature })) ? address.toLowerCase() : null
}

async function startSession(kv: Kv, req: VercelRequest, res: VercelResponse, user: UserRec, method: string, extra: Record<string, unknown> = {}) {
  await createSession(kv, req, res, user.uid, method)
  return res.status(200).json({ ok: true, user: publicUser(user), ...extra })
}

export async function handleAuth(req: VercelRequest, res: VercelResponse) {
  noStore(res)
  // No CORS headers on purpose: no other website may call this route with a person's cookie.
  if (req.method === 'OPTIONS') return res.status(204).end()
  const kv = getRedis()
  if (!kv) return fail(res, 503, 'Sign-in is not available right now. Please try again later.')

  const isGet = req.method === 'GET'
  if (!isGet && req.method !== 'POST') return fail(res, 405, 'Method not allowed')
  const body = (isGet ? {} : (req.body ?? {})) as Record<string, unknown>
  const action = String(isGet ? req.query.action ?? '' : body.action ?? '')
  if (isGet && action !== 'session') return fail(res, 405, 'Method not allowed')
  if (!sameOrigin(req) && !(isGet && !req.headers.origin && req.headers['sec-fetch-site'] !== 'cross-site')) return fail(res, 403, 'Request blocked.')

  const ip = clientIp(req)
  try {
    // ── who am I ──
    if (action === 'session') {
      const s = await getSession(kv, req, { allowLocked: true })
      // Locked: nothing about the account is shared, only that it is waiting for the phone's lock.
      if (s?.locked) return res.status(200).json({ authenticated: false, locked: true })
      const u = s ? await getUser(kv, s.uid) : null
      if (!s || !u) return res.status(200).json({ authenticated: false })
      // Opening the app is use: the session lasts another 30 days, so a reload or a return after a few weeks does not ask for a sign-in.
      await renewSession(kv, req, res, s).catch(() => false)
      const circle = await loadCircleCreds(kv, u.uid)
      const biz = await loadBizCircleCreds(kv, u.uid)
      const agent = await loadAgentCircleCreds(kv, u.uid)
      return res.status(200).json({ authenticated: true, user: publicUser(u), method: s.method, lock: await loadLockChoice(kv, u.uid), circle: circle ? { address: circle.address, walletId: circle.walletId } : null, circleBiz: biz ? { address: biz.address, walletId: biz.walletId } : null, circleAgent: agent ? { address: agent.address, walletId: agent.walletId } : null })
    }

    // ── one-time challenge ──
    if (action === 'nonce') {
      if (!(await rateLimit(kv, 'nonce', ip, 200, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const purpose = String(body.purpose ?? '')
      if (!PURPOSES.has(purpose)) return fail(res, 400, 'Unknown purpose.')
      const host = siteHost(req)
      if (purpose === 'google') {
        const n = await issueNonce(kv, { purpose, address: '', host }, c => c)
        return res.status(200).json({ nonceId: n.nonceId, nonce: n.nonce })
      }
      const address = String(body.address ?? '')
      if (!ADDR_RE.test(address)) return fail(res, 400, 'A wallet address is required.')
      if (purpose === 'link' && !(await getSession(kv, req))) return fail(res, 401, 'Sign in first.')
      const n = await issueNonce(kv, { purpose, address: address.toLowerCase(), host }, c => signInMessage(purpose, address, c, host))
      return res.status(200).json({ nonceId: n.nonceId, message: n.message })
    }

    // ── Google: creates the account on first use ──
    if (action === 'google') {
      if (!(await rateLimit(kv, 'google', ip, 60, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const rec = await takeNonce(kv, body.nonceId)
      if (!rec || rec.purpose !== 'google' || rec.host !== siteHost(req)) return fail(res, 401, 'Sign-in expired. Please try again.')
      const claims = await verifyGoogleIdToken(String(body.credential ?? ''), { clientId: googleClientId(), nonce: rec.nonce })
      if (!claims) return fail(res, 401, 'Google could not be verified. Please try again.')
      let uid = (await uidByGoogle(kv, claims.sub)) ?? (await uidByEmail(kv, claims.email))
      let created = false
      // Already signed in as an older, email-less user: the verified Google email is attached to that same user id.
      const current = await getSession(kv, req)
      if (current && !uid) {
        const cur = await getUser(kv, current.uid)
        if (cur && !cur.email) {
          const upgraded = await attachEmailToLegacy(kv, cur.uid, claims.email, 'google', claims.sub)
          if (upgraded) return res.status(200).json({ ok: true, user: publicUser(upgraded), created: false, hasWallet: upgraded.wallets.length > 0, upgraded: true })
        }
      }
      if (current && uid && current.uid !== uid) {
        const cur = await getUser(kv, current.uid)
        if (cur && !cur.email && cur.wallets.length > 0) return fail(res, 409, 'This Google email already belongs to another Nαn account. Use a different Google account for this passkey.', 'exists')
      }
      if (!uid) {
        const u = await createUser(kv, { email: claims.email, method: 'google', googleSub: claims.sub })
        if (!u) return fail(res, 409, 'This email already has an account. Please try again.')
        uid = u.uid; created = true
      }
      const user = await getUser(kv, uid)
      if (!user) return fail(res, 500, 'Sign-in failed. Please try again.')
      if (!created && !user.googleSub) {
        user.googleSub = claims.sub
        if (!user.methods.includes('google')) user.methods.push('google')
        await kv.set(`auth:user:${uid}`, user); await kv.set(`auth:google:${claims.sub}`, uid)
      }
      return startSession(kv, req, res, user, 'google', { created, hasWallet: user.wallets.length > 0 })
    }

    // ── email proof (so a passkey account can carry a verified email) ──
    if (action === 'email-code') {
      const email = normEmail(String(body.email ?? ''))
      if (!EMAIL_RE.test(email)) return fail(res, 400, 'Enter a valid email address.')
      if (!(await rateLimit(kv, 'ecode-e', email, 5, 600)) || !(await rateLimit(kv, 'ecode-i', ip, 20, 3600))) return fail(res, 429, 'Too many code requests. Please wait 10 minutes.')
      // An email that already belongs to an account cannot be used for another one: no code is sent. (The owner's own account may ask again.)
      const holder = await uidByEmail(kv, email)
      if (holder && (await getSession(kv, req))?.uid !== holder) return fail(res, 409, 'That email already belongs to a Nαn account. Sign in with it instead.', 'email_taken')
      const code = crypto.randomInt(100000, 1000000).toString()
      await kv.set(`auth:ecode:${sha256(email)}`, { h: sha256(`${email}|${code}`), tries: 0 }, { ex: 600 })
      const sent = await sendCode(email, code).catch(() => false)
      const dev = process.env.VERCEL_ENV !== 'production' && process.env.NODE_ENV !== 'production'
      if (!sent && !dev) return fail(res, 503, 'Email delivery is not set up yet.')
      return res.status(200).json({ ok: true, ...(!sent && dev ? { devCode: code } : {}) })
    }
    if (action === 'email-verify') {
      const email = normEmail(String(body.email ?? ''))
      const code = String(body.code ?? '').trim()
      if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) return fail(res, 400, 'Enter the 6-digit code.')
      if (!(await rateLimit(kv, 'everify-i', ip, 30, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const key = `auth:ecode:${sha256(email)}`
      const rec = await kv.get<{ h: string; tries: number }>(key)
      if (!rec) return fail(res, 400, 'That code has expired. Request a new one.')
      if (rec.tries >= 5) { await kv.del(key); return fail(res, 429, 'Too many wrong codes. Request a new one.') }
      if (!safeEq(rec.h, sha256(`${email}|${code}`))) { await kv.set(key, { ...rec, tries: rec.tries + 1 }, { ex: 600 }); return fail(res, 400, 'That code is not right.') }
      await kv.del(key)
      const proofId = crypto.randomBytes(24).toString('base64url')
      await kv.set(`auth:eproof:${proofId}`, { email }, { ex: 900 })
      return res.status(200).json({ ok: true, proofId })
    }

    // ── passkey: creates the account on first use. No email is asked; one can be added later (Settings) ──
    if (action === 'passkey') {
      if (!(await rateLimit(kv, 'passkey', ip, 60, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const address = await checkSigned(kv, req, body, 'passkey')
      if (!address) return fail(res, 401, 'The passkey could not be verified. Please try again.')
      const existing = await uidByWallet(kv, address)
      const known = existing ? await getUser(kv, existing) : null
      if (body.mode !== 'register') {
        if (!known) return fail(res, 404, 'No Nαn account uses this passkey yet. Create one first.', 'no_account')
        return startSession(kv, req, res, known, 'passkey')
      }
      if (known) return startSession(kv, req, res, known, 'passkey', { created: false })
      // An email is optional here: with a proof from the emailed code it is attached now, otherwise the account has none yet.
      let email = ''
      if (typeof body.proofId === 'string' && body.proofId) {
        const proofKey = `auth:eproof:${body.proofId}`
        const proof = await kv.get<{ email: string }>(proofKey)
        if (proof?.email) { email = proof.email; await kv.del(proofKey) }
      }
      if (email && (await uidByEmail(kv, email))) return fail(res, 409, 'This email already has an account. Sign in with Google or your passkey.', 'exists')
      const u = await createUser(kv, { ...(email ? { email } : {}), method: 'passkey', wallet: address })
      if (!u) return fail(res, 409, 'This passkey already has an account. Sign in instead.', 'exists')
      return startSession(kv, req, res, u, 'passkey', { created: true })
    }

    // ── connected wallet: signs in a wallet that is already linked ──
    if (action === 'wallet-login') {
      if (!(await rateLimit(kv, 'wallet', ip, 60, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const address = await checkSigned(kv, req, body, 'wallet')
      if (!address) return fail(res, 401, 'The wallet could not be verified. Please try again.')
      const uid = await uidByWallet(kv, address)
      let user = uid ? await getUser(kv, uid) : null
      if (!user) {
        if (!legacySigninAllowed()) return fail(res, 403, 'Create your account with Google or a passkey first, then link this wallet in Settings.', 'account_required')
        if (!(await isKnownWallet(kv, address))) return fail(res, 403, 'Create your account with Google or a passkey first, then link this wallet in Settings.', 'account_required')
        user = await createUser(kv, { method: 'wallet', wallet: address })
        if (!user) return fail(res, 409, 'Please try again.')
      }
      return startSession(kv, req, res, user, 'wallet')
    }

    // ── Circle email / Google wallet: proves the Circle session, then binds it to the account ──
    if (action === 'circle-login') {
      if (!(await rateLimit(kv, 'circle', ip, 90, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const userToken = String(body.userToken ?? '')
      if (userToken.length < 20 || userToken.length > 4000) return fail(res, 400, 'Missing session.')
      const w = await primaryWallet(userToken).catch(() => null)
      if (!w) return fail(res, 401, 'Your wallet session could not be verified. Please sign in again.')
      const addr = w.address.toLowerCase()
      const sess = await getSession(kv, req)
      const mappedUid = await uidByWallet(kv, addr)
      let user: UserRec | null = null

      if (sess) {
        const cur = await getUser(kv, sess.uid)
        if (!cur) return fail(res, 401, 'Sign in again.')
        if (!mappedUid || mappedUid === cur.uid) {
          if (await linkWallet(kv, cur.uid, addr, 'circle') === 'taken') return fail(res, 409, 'This wallet belongs to another account.')
          user = await getUser(kv, cur.uid)
        } else {
          // The wallet was used before accounts existed. If the account just made has no wallet yet, the older user takes the email.
          const old = await getUser(kv, mappedUid)
          if (!old || old.email || cur.wallets.length > 0 || !cur.email) return fail(res, 409, 'This wallet belongs to another account.')
          await kv.del(`auth:email:${cur.email}`)
          const merged = await attachEmailToLegacy(kv, old.uid, cur.email, 'google', cur.googleSub)
          if (!merged) { await kv.set(`auth:email:${cur.email}`, cur.uid); return fail(res, 409, 'This wallet belongs to another account.') }
          await kv.del(`auth:user:${cur.uid}`)
          await destroySession(kv, req, res)
          user = merged
        }
      } else {
        user = mappedUid ? await getUser(kv, mappedUid) : null
        // Someone with an account (Google or passkey) who proves their email with the Circle code signs in to THAT account: the wallet joins it.
        if (!user) {
          const holder = await emailHolderForLogin(kv, body, userToken)
          if (holder) {
            if (await linkWallet(kv, holder.uid, addr, 'circle') === 'taken') return fail(res, 409, 'This wallet belongs to another account.')
            user = await getUser(kv, holder.uid)
          }
        }
        if (!user) {
          // Circle has just proved the person owns the inbox (the code it emailed) and the check above confirmed the wallet session with Circle.
          // The account is tied to that wallet and starts with no email attached, like a passkey account; an email can be added later with a code.
          if (!legacySigninAllowed()) return fail(res, 403, 'Create your account with Google or a passkey first.', 'account_required')
          user = await createUser(kv, { method: 'circle', wallet: addr })
        }
      }
      if (!user) return fail(res, 500, 'Sign-in failed. Please try again.')
      await saveCircleCreds(kv, user.uid, {
        userToken, walletId: w.id, address: w.address,
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
      })
      return startSession(kv, req, res, user, 'circle', { wallet: { address: w.address, id: w.id } })
    }

    // ── quick sign-in: a trusted phone opens the app again with its PIN or its own lock, with no session needed ──
    if (action === 'quick-signin' || action === 'quick-device-options' || action === 'quick-device-signin') {
      if (!quickOn()) return fail(res, 404, 'Quick sign-in is switched off.', 'quick_off')
      if (!(await rateLimit(kv, 'quick', ip, 60, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      if (action === 'quick-signin') {
        const r = await signInWithPin(kv, req, res, String(body.pin ?? ''))
        if (!r.ok) return res.status(r.status).json({ error: r.error, code: r.code, ...(r.left !== undefined ? { left: r.left } : {}) })
        return res.status(200).json({ ok: true, user: publicUser(r.user) })
      }
      if (action === 'quick-device-options') {
        const options = await deviceKeys.signinOptions(kv, req, String(body.credentialId ?? ''))
        if (!options) return fail(res, 401, 'Please sign in again.', 'no_device_key')
        return res.status(200).json({ options })
      }
      const who = await deviceKeys.checkSignin(kv, req, body.response as never)
      if (!who) return fail(res, 401, 'Your phone could not be verified. Please try again.', 'unlock_failed')
      const user = await getUser(kv, who.uid)
      if (!user) return fail(res, 401, 'Please sign in again.', 'no_device_key')
      await startFreshSession(kv, req, res, user.uid, who.method ?? (user.methods.includes('circle') ? 'circle' : 'google'))
      return res.status(200).json({ ok: true, user: publicUser(user) })
    }

    // ── cookie required from here ──
    const s = await getSession(kv, req, { allowLocked: true })
    if (!s) return fail(res, 401, 'Please sign in.', 'no_session')
    // A locked session can only be unlocked or signed out.
    if (s.locked && !['dev-unlock-options', 'dev-unlock', 'logout', 'logout-all'].includes(action)) return fail(res, 401, 'The app is locked.', 'locked')

    // Fresh Circle session for a PIN approval. Handed to the page only for as long as the page needs it.
    if (action === 'circle-session') {
      if (!(await rateLimit(kv, 'csess', s.uid, 30, 600))) return fail(res, 429, 'Too many tries. Please wait a moment.')
      const c = await loadCircleCreds(kv, s.uid)
      // NAN BOT tells the owner when a session cannot be renewed, with who it is and why (api/_account-watch.ts).
      const days = (t?: number) => (t ? Math.max(0, Math.floor((Date.now() - t) / 86_400_000)) : undefined)
      const trouble = (reason: string, detail?: string) => watchCircleSession({ reason, detail, address: c?.address, email: undefined, hasRefreshToken: !!c?.refreshToken, hasDeviceId: !!c?.deviceId, savedDaysAgo: days(c?.refreshedAt), activeDaysAgo: days(c?.activeAt) })
      if (!c) {
        const u = await getUser(kv, s.uid).catch(() => null)
        await watchCircleSession({ reason: 'no_saved_session', email: u?.email, address: u?.wallets?.[0], methods: u?.methods, signedInWith: s.method, accountDaysOld: u?.createdAt ? Math.floor((Date.now() - u.createdAt) / 86_400_000) : undefined })
        return fail(res, 404, 'Sign in with your wallet again.', 'no_circle')
      }
      if (!c.refreshToken || !c.deviceId) {
        await trouble(!c.refreshToken ? 'missing_refresh_token' : 'missing_device_id')
        return res.status(200).json({ userToken: c.userToken, walletId: c.walletId, address: c.address, stale: true, ...(c.deviceId ? { deviceId: c.deviceId } : {}) })
      }
      // Circle renews a session with a refresh token that works once. Two screens asking at the same moment (a second tab, the app and a payment) must not
      // both use it, or the second is refused and the person is told to sign in again. So: a renewal done in the last 45 seconds is shared (sealed), and a
      // second request waits for the first to finish instead of failing.
      const liveKey = `auth:circlelive:${s.uid}`
      const shared = async () => unseal<{ userToken: string; encryptionKey?: string; walletId: string; address: string; deviceId?: string }>(await kv.get<string>(liveKey).catch(() => null))
      const recent = await shared()
      if (recent?.userToken && recent.encryptionKey) return res.status(200).json(recent)
      let lock = await kv.set(`auth:lock:${s.uid}`, '1', { nx: true, ex: 10 })
      for (let i = 0; !lock && i < 14; i++) {
        await new Promise(r => setTimeout(r, 300))
        const done = await shared()
        if (done?.userToken && done.encryptionKey) return res.status(200).json(done)
        lock = await kv.set(`auth:lock:${s.uid}`, '1', { nx: true, ex: 10 })
      }
      if (!lock) return fail(res, 429, 'Please try again in a moment.', 'busy')
      try {
        // Read again now that this request holds the lock: an earlier request may just have saved a newer refresh token.
        const cur = (await loadCircleCreds(kv, s.uid)) ?? c
        const client = circleClient()
        const r = (await client.refreshUserToken({ userToken: cur.userToken, refreshToken: cur.refreshToken ?? c.refreshToken, deviceId: cur.deviceId ?? c.deviceId })).data as { userToken?: string; encryptionKey?: string; refreshToken?: string } | undefined
        if (!r?.userToken) { await trouble('circle_returned_nothing'); return fail(res, 401, 'Please sign in again to continue. Your money is safe.', 'circle_expired') }
        await saveCircleCreds(kv, s.uid, { ...cur, userToken: r.userToken, refreshToken: r.refreshToken ?? cur.refreshToken })
        const live = { userToken: r.userToken, encryptionKey: r.encryptionKey, walletId: cur.walletId, address: cur.address, deviceId: cur.deviceId }
        if (r.encryptionKey) await kv.set(liveKey, seal(live), { ex: 45 }).catch(() => undefined)
        return res.status(200).json(live)
      } catch (e) {
        // Circle's own words and code say why it refused (an old session, a device that does not match, a token already used).
        const d = (e as { response?: { data?: { code?: number | string; message?: string }; status?: number } })?.response
        await trouble('circle_refused', [d?.status ? `HTTP ${d.status}` : '', d?.data?.code ? `code ${d.data.code}` : '', d?.data?.message ?? (e instanceof Error ? e.message : '')].filter(Boolean).join(' · '))
        return fail(res, 401, 'Please sign in again to continue. Your money is safe.', 'circle_expired')
      } finally { await kv.del(`auth:lock:${s.uid}`) }
    }

    // ── The business wallet's own Circle session (passkey and browser-wallet sign-ins) ──
    // A separate Circle user made with an email code and a PIN. The server checks that session with Circle, makes sure its wallet is not
    // the account's main wallet or another account's, and keeps it sealed beside the account.
    if (action === 'circle-biz-bind') {
      if (!(await rateLimit(kv, 'cbind', s.uid, 20, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const userToken = typeof body.userToken === 'string' ? body.userToken : ''
      if (userToken.length < 20 || userToken.length > 4000) return fail(res, 400, 'Missing session.')
      const w = await primaryWallet(userToken).catch(() => null)
      if (!w) return fail(res, 401, 'Your business wallet session could not be verified. Please try again.')
      const addr = w.address.toLowerCase()
      const main = await loadCircleCreds(kv, s.uid)
      if (main && main.address.toLowerCase() === addr) return fail(res, 409, 'Use a different email for your business wallet.', 'same_wallet')
      const same = await sameAsOwnWallet(kv, s.uid, addr, 'business')
      if (same) return fail(res, 409, sameWalletMessage(same, 'business'), 'same_wallet')
      const owner = await uidByWallet(kv, addr)
      if (owner && owner !== s.uid) return fail(res, 409, 'This business wallet belongs to another user.', 'wallet_taken')
      // One owner for good: the first account to set this wallet up keeps it, and nobody else can add it.
      const claim = await claimWallet(kv, 'business', s.uid, w.address)
      if (claim !== 'ok') return fail(res, 409, claimMessage(claim, 'business'), claim === 'taken' ? 'wallet_taken' : 'has_other_wallet')
      await saveBizCircleCreds(kv, s.uid, {
        userToken, walletId: w.id, address: w.address,
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
      })
      return res.status(200).json({ ok: true, address: w.address, walletId: w.id })
    }

    // Fresh session for the business wallet, for a PIN approval. Same rules as the main one.
    if (action === 'circle-biz-session') {
      if (!(await rateLimit(kv, 'cbsess', s.uid, 30, 600))) return fail(res, 429, 'Too many tries. Please wait a moment.')
      const c = await loadBizCircleCreds(kv, s.uid)
      if (!c) return fail(res, 404, 'Create your business wallet first.', 'no_circle_biz')
      // A wallet set up before owners were recorded is claimed the first time its owner opens it. If someone else already holds it, it is not served.
      const owned = await claimWallet(kv, 'business', s.uid, c.address)
      if (owned !== 'ok') { await dropBizCircleCreds(kv, s.uid); return fail(res, 409, claimMessage(owned, 'business'), owned === 'taken' ? 'wallet_taken' : 'has_other_wallet') }
      if (!c.refreshToken || !c.deviceId) return res.status(200).json({ userToken: c.userToken, walletId: c.walletId, address: c.address, stale: true })
      const lock = await kv.set(`auth:lockbiz:${s.uid}`, '1', { nx: true, ex: 10 })
      if (!lock) return fail(res, 429, 'Please try again in a moment.')
      try {
        const client = circleClient()
        const r = (await client.refreshUserToken({ userToken: c.userToken, refreshToken: c.refreshToken, deviceId: c.deviceId })).data as { userToken?: string; encryptionKey?: string; refreshToken?: string } | undefined
        if (!r?.userToken) return fail(res, 401, 'Your business wallet session expired. Please set it up again.', 'circle_expired')
        await saveBizCircleCreds(kv, s.uid, { ...c, userToken: r.userToken, refreshToken: r.refreshToken ?? c.refreshToken })
        return res.status(200).json({ userToken: r.userToken, encryptionKey: r.encryptionKey, walletId: c.walletId, address: c.address })
      } catch {
        return fail(res, 401, 'Your business wallet session expired. Please set it up again.', 'circle_expired')
      } finally { await kv.del(`auth:lockbiz:${s.uid}`) }
    }

    // ── The Agent Wallet's own Circle session ──
    // The Agent Wallet has its own Circle login. The server checks it with Circle, makes sure the wallet is not already another user's, keeps it
    // sealed beside the account, and hands back a fresh session whenever the page needs one, so the person stays signed in until they log out of it.
    if (action === 'circle-agent-bind') {
      if (!(await rateLimit(kv, 'cabind', s.uid, 20, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const userToken = typeof body.userToken === 'string' ? body.userToken : ''
      if (userToken.length < 20 || userToken.length > 4000) return fail(res, 400, 'Missing session.')
      const w = await agentWalletOf(userToken).catch(() => null)
      if (!w) return fail(res, 401, 'Your Agent Wallet session could not be verified. Please try again.')
      const same = await sameAsOwnWallet(kv, s.uid, w.address, 'agent')
      if (same) return fail(res, 409, sameWalletMessage(same, 'agent'), 'same_wallet')
      const claim = await claimWallet(kv, 'agent', s.uid, w.address)
      if (claim !== 'ok') return fail(res, 409, claimMessage(claim, 'agent'), claim === 'taken' ? 'wallet_taken' : 'has_other_wallet')
      await saveAgentCircleCreds(kv, s.uid, {
        userToken, walletId: w.id, address: w.address,
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        deviceId: typeof body.deviceId === 'string' ? body.deviceId : undefined,
      })
      return res.status(200).json({ ok: true, address: w.address, walletId: w.id })
    }

    if (action === 'circle-agent-session') {
      if (!(await rateLimit(kv, 'casess', s.uid, 60, 600))) return fail(res, 429, 'Too many tries. Please wait a moment.')
      const c = await loadAgentCircleCreds(kv, s.uid)
      if (!c) return fail(res, 404, 'Set up your Agent Wallet first.', 'no_circle_agent')
      const owned = await claimWallet(kv, 'agent', s.uid, c.address)
      if (owned !== 'ok') { await dropAgentCircleCreds(kv, s.uid); return fail(res, 409, claimMessage(owned, 'agent'), owned === 'taken' ? 'wallet_taken' : 'has_other_wallet') }
      if (!c.refreshToken || !c.deviceId) return res.status(200).json({ userToken: c.userToken, walletId: c.walletId, address: c.address, stale: true })
      const lock = await kv.set(`auth:lockagent:${s.uid}`, '1', { nx: true, ex: 10 })
      if (!lock) return fail(res, 429, 'Please try again in a moment.')
      try {
        const client = circleClient()
        const r = (await client.refreshUserToken({ userToken: c.userToken, refreshToken: c.refreshToken, deviceId: c.deviceId })).data as { userToken?: string; encryptionKey?: string; refreshToken?: string } | undefined
        if (!r?.userToken) return fail(res, 401, 'Your Agent Wallet session ended. Please sign in to it again.', 'circle_expired')
        await saveAgentCircleCreds(kv, s.uid, { ...c, userToken: r.userToken, refreshToken: r.refreshToken ?? c.refreshToken })
        return res.status(200).json({ userToken: r.userToken, encryptionKey: r.encryptionKey, walletId: c.walletId, address: c.address })
      } catch {
        return fail(res, 401, 'Your Agent Wallet session ended. Please sign in to it again.', 'circle_expired')
      } finally { await kv.del(`auth:lockagent:${s.uid}`) }
    }

    // The person's own "log out" of the Agent Wallet: only this ends its session. The wallet itself stays theirs.
    if (action === 'circle-agent-drop') {
      await dropAgentCircleCreds(kv, s.uid)
      return res.status(200).json({ ok: true })
    }

    if (action === 'link-wallet') {
      const address = await checkSigned(kv, req, body, 'link')
      if (!address) return fail(res, 401, 'The wallet could not be verified. Please try again.')
      if (await linkWallet(kv, s.uid, address, 'wallet') === 'taken') return fail(res, 409, 'This wallet belongs to another account.')
      const u = await getUser(kv, s.uid)
      return res.status(200).json({ ok: true, user: u ? publicUser(u) : null })
    }

    // ── add a verified email (and, if the person wishes, a phone number) to an account that has none, so NAN can reach them ──
    if (action === 'attach-email') {
      const proofId = String(body.proofId ?? '')
      if (!/^[A-Za-z0-9_-]{20,64}$/.test(proofId)) return fail(res, 400, 'Confirm your email with the 6-digit code first.')
      const me = await getUser(kv, s.uid)
      if (!me) return fail(res, 401, 'Please sign in again.')
      if (me.email) return fail(res, 409, 'This account already has an email.')
      const proofKey = `auth:eproof:${proofId}`
      const proof = await kv.get<{ email?: string }>(proofKey)
      if (!proof?.email) return fail(res, 400, 'That confirmation has expired. Please start again.')
      await kv.del(proofKey)
      const upgraded = await attachEmailToLegacy(kv, s.uid, proof.email, 'email')
      if (!upgraded) return fail(res, 409, 'That email already belongs to another Nαn account. Sign in with it instead.')
      const phone = String(body.phone ?? '').replace(/[\s()-]/g, '')
      const okPhone = /^\+?\d{7,15}$/.test(phone) ? phone : ''
      // The details are kept against each of the person's wallets, which is how the admin page finds them.
      await Promise.all(upgraded.wallets.map(w => saveContact(w, { email: upgraded.email, ...(okPhone ? { phone: okPhone } : {}), source: 'profile' }).catch(() => undefined)))
      return res.status(200).json({ ok: true, user: publicUser(upgraded) })
    }

    // ── device unlock: the phone's own lock (fingerprint, face, PIN or pattern) opens the app ──
    if (action === 'dev-register-options') {
      const u = await getUser(kv, s.uid)
      if (!u) return fail(res, 401, 'Please sign in.', 'no_session')
      const options = await deviceKeys.registerOptions(kv, req, { uid: u.uid, email: u.email })
      if (!options) return fail(res, 409, 'This account already has the most phone locks it can have. Remove one first.', 'too_many')
      return res.status(200).json({ options })
    }
    if (action === 'dev-register') {
      if (!(await rateLimit(kv, 'devreg', s.uid, 20, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const id = await deviceKeys.registerKey(kv, req, s.uid, body.response as never, s.method)
      if (!id) return fail(res, 400, 'Your phone could not be verified. Please try again.')
      return res.status(200).json({ ok: true, id })
    }
    if (action === 'dev-remove') {
      if (typeof body.id !== 'string' || !(await deviceKeys.removeKey(kv, s.uid, body.id))) return fail(res, 404, 'That phone lock was not found.')
      return res.status(200).json({ ok: true })
    }
    if (action === 'lock') {
      // A lock with no way back in would strand the person, so it needs at least one phone lock.
      if (!(await deviceKeys.deviceKeyIds(kv, s.uid)).length) return fail(res, 409, 'Turn on phone unlock first.', 'no_device_key')
      await setSessionLocked(kv, s, true)
      return res.status(200).json({ ok: true })
    }
    if (action === 'dev-unlock-options') {
      if (!(await rateLimit(kv, 'devunlock', s.uid, 30, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const options = await deviceKeys.unlockOptions(kv, req, s.uid)
      if (!options) return fail(res, 409, 'This account has no phone unlock.', 'no_device_key')
      return res.status(200).json({ options })
    }
    if (action === 'dev-unlock') {
      if (!(await rateLimit(kv, 'devunlock', s.uid, 30, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      if (!(await deviceKeys.checkUnlock(kv, req, s.uid, body.response as never))) return fail(res, 401, 'Your phone could not be verified. Please try again.', 'unlock_failed')
      await setSessionLocked(kv, s, false)
      return res.status(200).json({ ok: true })
    }

    // ── the app is being used: keeps a session with an idle limit alive ──
    if (action === 'ping') {
      await touchSession(kv, s)
      return res.status(200).json({ ok: true })
    }

    // ── how long the person can be away before they must sign in again ──
    if (action === 'set-lock') {
      const choice = Number(body.choice)
      if (!(LOCK_CHOICES as readonly number[]).includes(choice)) return fail(res, 400, 'Choose one of the listed times.')
      await saveLockChoice(kv, s, choice)
      return res.status(200).json({ ok: true, lock: choice })
    }

    // ── trust this phone: the person picks a PIN, and next time the PIN opens the app ──
    if (action === 'trust-create') {
      if (!quickOn()) return fail(res, 404, 'Quick sign-in is switched off.', 'quick_off')
      if (!(await rateLimit(kv, 'trustnew', s.uid, 10, 600))) return fail(res, 429, 'Too many tries. Please wait a few minutes.')
      const r = await createTrust(kv, req, s.uid, s.method, String(body.pin ?? ''))
      if (!r.ok) return fail(res, r.status, r.error, r.code)
      res.setHeader('Set-Cookie', r.cookie)
      return res.status(200).json({ ok: true })
    }
    if (action === 'trust-remove') {
      res.setHeader('Set-Cookie', await forgetThisPhone(kv, req))
      return res.status(200).json({ ok: true })
    }
    if (action === 'trust-status') {
      return res.status(200).json({ ok: true, trusted: quickOn() && (await phoneIsTrusted(kv, req, s.uid)), quick: quickOn() })
    }

    if (action === 'logout') {
      // Signing out ends this browser's session only. The sealed Circle session stays (it expires by itself), so signing back in with
      // Google or a passkey does not ask for Circle's own Google step a second time. Every payment still needs the person's PIN.
      await destroySession(kv, req, res)
      // A real log out (the person pressed Log out, not "lock") also forgets this phone: its PIN trust and its phone lock key.
      if (body.forget === true) {
        if (typeof body.deviceKeyId === 'string' && body.deviceKeyId) await deviceKeys.removeKey(kv, s.uid, body.deviceKeyId)
        const clearTrust = await forgetThisPhone(kv, req)
        res.setHeader('Set-Cookie', [sessionCookie(req, '', 0), clearTrust])
      }
      return res.status(200).json({ ok: true })
    }

    if (action === 'logout-all') {
      const hashes = (await kv.smembers(`auth:sessions:${s.uid}`)) as string[]
      for (const h of hashes) await kv.del(`auth:sess:${h}`)
      await kv.del(`auth:sessions:${s.uid}`)
      await deviceKeys.removeAllKeys(kv, s.uid)
      await forgetAllPhones(kv, s.uid)
      await dropCircleCreds(kv, s.uid)
      await dropBizCircleCreds(kv, s.uid)
      await dropAgentCircleCreds(kv, s.uid)
      await destroySession(kv, req, res)
      res.setHeader('Set-Cookie', [sessionCookie(req, '', 0), trustCookie(req, '', 0)])
      return res.status(200).json({ ok: true })
    }

    return fail(res, 400, 'Unknown action.')
  } catch (e) {
    console.error('[auth]', action, e instanceof Error ? e.message : 'error')
    return fail(res, 500, 'Sign-in failed. Please try again.')
  }
}
