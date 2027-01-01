/**
 * api/_proxim-customer.ts - each NAN user's Proxim customer wallet, dedicated naira account, global accounts
 * and virtual USD cards (reached through POST /api/proxim-customer -> /api/misc?route=proxim-customer).
 *
 * Who is who: Proxim keeps a customer wallet (a numeric userId) per NAN wallet address. The person chooses a
 * PIN once; NAN never stores it and Proxim asks for it when a card is issued, topped up or revealed.
 * Access: activating returns a random device token once. Only its hash is kept, and every later call must
 * send address + token. Card numbers are passed straight through and never stored or logged.
 */
import { businessWalletForToken } from './_business-wallet.js'
import { claimMessage, claimWallet, getUser, getSession as getAuthSession, loadAgentCircleCreds, loadBizCircleCreds, loadCircleCreds } from './_auth-core.js'
import { getCaller, owns } from './_caller.js'
import crypto from 'crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { alertError } from './_nan-bot.js'
import { FIAT_CODES, readPendingConversions, statementCurrencies, scopePockets, cardsFromHistory, findCardId, readCardSecrets, readHolderName, type CardRow, readCards, readCardTransactions, cardLoadEntries, readFiatBalances, readFiatPockets, readNairaVaTransactions, readWalletTransactions, plain } from './_proxim-balance.js'
export { readFiatBalances, readFiatPockets }
import { MAX_DEVICES, deviceFor, deviceMessage, devicesOf, sha as shaOf, verifyOwnership, type Device } from './_proxim-device.js'
import { PARTNER_RAIL_DOWN, ProximError, patchTargetFor, proximEnvironment, proximConfigured, proximRequest, readConvertReply, whyForbidden } from './_proxim.js'
import { readBalance, readGlobalAccount } from './_proxim-global.js'
import { accountWithdrawEnabled, createAccountWithdrawal, createCustodialPayout } from './_proxim-offramp.js'
import { createAccountOnramp, readAccountOnramp } from './_proxim-onramp.js'
import { FEE_UNAVAILABLE_MESSAGE, nairaFee, nairaMarkupBps, networkFeeMicro, ngnPerUsd, withMarkup } from './_nan-fees.js'
import { recordFeeOnce } from './_fee-ledger.js'
import { watchAccountFailed, watchAccountOpened, type AcctWatchCtx } from './_account-watch.js'
import { chargeFeeFirst, creditFeeBack, intlFeeMicro, quoteAmountUsd, requestFingerprint, type FeeFirstKv } from './_nan-fee-first.js'
import { cardLoadFeeMicro, claimFee, quoteFee, refundFee, spendFee, type FeeKv } from './_card-fee.js'
import { CARD_MIN_USD, CONVERT_MIN_USD } from '../src/lib/card-limits.js'
import { INBOUND_FEES, isFeeAbsorbed, parseInboundFees, type InboundFee } from '../src/lib/inbound-fees.js'
import { partnerFees } from './_proxim-fees.js'
import { readRefunds } from './_proxim-refunds.js'
import { ngnHeld } from '../src/lib/held-pockets.js'
import { checkRecipient, reportRecipient, REPORT_CATEGORIES, type ReportCategory, type RiskTarget, type RiskVerdict } from './_proxim-risk.js'
import { amountRuleError, railNotForBusiness, recipientRuleError } from '../src/lib/payout-rules.js'
import { monthlyFeeMicro, monthlyPrices } from './_acct-prices.js'
import { accountCurrencyOpen, accountIsFree, accountUnavailableText, FREE_ACCOUNT_CURRENCIES } from '../src/lib/account-currencies.js'
import { ACCT_FEE_CURRENCIES, ACCT_MONTHLY_FEE_MICRO, ACCT_OPEN_FEE_MICRO, NOTICE_DAYS, closeSub, getSub, newSub, saveSub, subsFor, type SubKv } from './_acct-fees.js'
import { collectDueFees } from './_acct-fee-collect.js'
import { collectOwedReceiveFees, recordOwedReceiveFee } from './_receive-fee.js'
import { accountFeesOff, isOpenFeeWaived } from './_acct-fee-waiver.js'
import { normStatus, saveContact } from './_contacts.js'

/** The company's registered name inside a company-check reply, wherever Proxim nests it (two levels down at most). */
function findCompanyName(v: unknown, depth = 0): string {
  if (!isObj(v) || depth > 2) return ''
  for (const k of ['legalName', 'businessName', 'companyName']) {
    const x = (v as Record<string, unknown>)[k]
    if (typeof x === 'string' && x.trim()) return x.trim().slice(0, 120)
  }
  for (const x of Object.values(v)) { const f = findCompanyName(x, depth + 1); if (f) return f }
  return ''
}

/** A NAN wallet can hold two separate Proxim customers: the person's own (personal) and their company (business). */
type Kind = 'personal' | 'business'
const ADDR = /^0x[0-9a-fA-F]{40}$/
const PIN = /^\d{4,12}$/
/** New wallets get a four-digit PIN. Older wallets may still hold a six-digit one, so the checks elsewhere stay lenient (4 to 12 digits). */
const NEW_PIN = /^\d{4}$/
const ID = /^[A-Za-z0-9_:-]{1,128}$/
const TOKEN = /^[a-f0-9]{64}$/

/** The partner's wallet id. It is a number on some replies and text on others, so both are kept as they came. */
interface Customer { /** The company's registered name, kept when the business check is submitted so the workspace switch can show it. */ businessName?: string; /** Ids of cards added by hand that sit under the owner account ("me"). */ meCardIds?: string[]; /** The field names of the last card-issue reply, to trace a card whose id was not found. */ lastIssue?: string; /** Ids of cards made here, kept so a card still shows if Proxim's list leaves it out. */ cardIds?: string[]; userId: number | string; arc: string; tokenHash: string; createdAt: number; /** Devices added after the first one: each has its own code. */ devices?: Device[]; /** The name the wallet was created under. */ externalId?: string; /** Set when this wallet is the business owner's own Proxim account (linked from the admin page). */ owner?: boolean; /** When we last tried to find the partner's numeric id for this wallet (a miss is retried after a short wait). */ idTriedAt?: number; /** Which of the person's two accounts this is. Records saved before business accounts existed have none and are personal. */ kind?: Kind; /** Salted hash of the wallet PIN, checked before card details are shown. Older wallets get one the first time the right PIN passes. */ pinHash?: string }

const sha = (v: string) => crypto.createHash('sha256').update(v).digest('hex')
/** Waits for a NAN BOT message, but never longer than a few seconds: telling the owner must not hold up a person's account. */
const tell = (p: Promise<void>): Promise<void> => Promise.race([p, new Promise<void>(r => setTimeout(r, 4000))])
/** A salted hash of the person's PIN, kept so NAN can ask for the PIN itself before it shows card details. The PIN is never stored. */
const hashPin = (pin: string): string => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${crypto.scryptSync(pin, salt, 32).toString('hex')}` }
const checkPin = (pin: string, stored: string): boolean => {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const got = crypto.scryptSync(pin, salt, 32), want = Buffer.from(hash, 'hex')
  return got.length === want.length && crypto.timingSafeEqual(got, want)
}
// A wallet made with a sandbox key does not exist for the live key (Proxim isolates them), so each mode keeps its own records.
// The personal record keeps the key it always had, so nobody is migrated. The business record sits beside it.
/** Keeps the admin Users list right: remembers where a personal identity check stands, whenever the person's screens learn it. Never throws. */
function noteStatus(address: string, kind: Kind, state: unknown): void {
  if (kind !== 'personal') return
  const o = state && typeof state === 'object' ? state as Record<string, unknown> : {}
  const v = o.verified === true ? 'verified' : normStatus(o.kycStatus ?? o.status)
  if (v !== 'none') void saveContact(address, { status: v }).catch(() => undefined)
}

const ckey = (address: string, kind: Kind = 'personal') => `proxim:cust:${proximEnvironment()}:${address.toLowerCase()}${kind === 'business' ? ':business' : ''}`
const legacyKey = (address: string) => `proxim:cust:${address.toLowerCase()}`
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

const fail = (res: VercelResponse, status: number, code: string, error: string, extra: Record<string, unknown> = {}) =>
  res.status(status).json({ success: false, code, error, ...extra })

/** Said when a customer wallet's PIN is wrong. Cards has the screen to change it. */

const PIN_LOCKED_MESSAGE = 'Too many wrong PINs. For your safety, try again in 30 minutes.'
const CUSTOMER_PIN_MESSAGE = 'That PIN is not right. You can change it under Cards, Change PIN.'

/** Said when a PIN is refused on a wallet that spends from the business owner's own Proxim account. That PIN is set on Proxim, not in NAN. */
const OWNER_PIN_MESSAGE = 'That PIN is not right. This wallet is paid from your business account, so it uses the 4-digit PIN you set there, not a Nαn PIN. To change it, open your business account app and go to Profile.'

/** Customer-safe reply for a Proxim failure. 401 / 403 about OUR key or its scopes are logged, not shown as-is. */
function proximFail(res: VercelResponse, e: unknown, pinAction = false, ownerLinked = false) {
  if (!(e instanceof ProximError)) alertError('proxim-customer', 'internal_error', e instanceof Error ? e.message : String(e))
  const err = e instanceof ProximError ? e : new ProximError(500, 'internal_error', 'Unexpected error.')
  // Proxim locks PIN checks after repeated wrong PINs (423). Same wording and status as our own lockout.
  if (err.status === 423 || err.code === 'pin_locked') return fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE)
  // The per-key daily spend cap is reached: waiting a moment will not help, so do not say "busy".
  if (err.status === 429 && err.code === 'daily_spend_cap_exceeded') {
    alertError('proxim-customer', 'daily_spend_cap_exceeded', 'The Proxim key reached its daily spend cap.')
    return fail(res, 429, 'daily_limit_reached', 'Payments are paused for today because the daily limit was reached. Please try again tomorrow.')
  }
  if (err.status === 429) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds ?? 1))
    return fail(res, 429, err.code, 'The payment partner is busy. Please try again in a moment.', { retryAfterSeconds: err.retryAfterSeconds })
  }
  // Funds are still converting (autoConvert): nothing was sent. Say so and when to try again; the app retries by itself.
  if (err.status === 202 && err.code === 'bridge_settling') {
    return fail(res, 202, 'bridge_settling', 'Converting your funds. This takes a few seconds.', { retryAfterSeconds: err.retryAfterSeconds ?? 20 })
  }
  // A 422 names the missing field (for example person.id_expiry_date). Show it as it is, and never retry by itself.
  if (err.status === 422) {
    const need = err.fields?.length ? ` Missing: ${err.fields.join(', ')}.` : ''
    // `patchWith` tells the screen which check to patch (only the missing fields are sent, the check is never posted again).
    const patchWith = patchTargetFor(err.fields)
    return fail(res, 422, err.code, `${err.message.replace(/\s*\([^)]*\)\s*$/, '')}${need}`.trim(), { validations: err.fields ?? [], retry: false, ...(patchWith ? { patchWith } : {}) })
  }
  // Proxim ties an Idempotency-Key to the exact request: the same key with a different amount or recipient is refused. Nothing moved; a new attempt starts clean.
  if (err.status === 409 && err.code === 'idempotency_key_reused') {
    return fail(res, 409, 'idempotency_key_reused', 'This attempt was already used with different details. Nothing was sent. Please start again.', { retry: false })
  }
  // A person who already has a Proxim identity can prove it with an email code instead of starting over.
  if (err.status === 409 && (err.code === 'identity_already_exists' || err.canLinkWithOtp)) {
    return fail(res, 409, 'identity_already_exists', 'This identity already exists. Link it with the code sent to your email.', { canLinkWithOtp: err.canLinkWithOtp !== false })
  }
  // Documents sent before the identity check was registered: say so, and never show the partner's wording.
  if (err.status === 404 && /No personal verification profile/i.test(err.message)) {
    return fail(res, 404, 'kyc_not_started', 'Your identity check has not been started yet. Send your details first, or link your existing account if you are already verified.')
  }
  if (err.status === 401) {
    // Proxim answers 401 for a wrong wallet PIN. On any other action it means our own key was refused.
    // A wallet linked to the business owner's own Proxim account is spent with that account's PIN (set on Proxim), not a NAN PIN.
    if (pinAction) return fail(res, 401, 'wrong_pin', ownerLinked ? OWNER_PIN_MESSAGE : CUSTOMER_PIN_MESSAGE)
    console.warn(`[proxim-customer] 401 ${err.code}: ${err.message}`)
    return fail(res, 503, err.code, 'This feature is temporarily unavailable. Please try again later.')
  }
  // Converting naira held in the naira account: the partner pays that account's money out only to a bank account in the holder's own name, and its own
  // conversion step can be refused for it. Nothing has moved, so say so plainly, and tell the owner, who has to take it up with the partner.
  if (err.status === 400 && HOLDER_NAME_RE.test(err.message)) {
    alertError('proxim-customer', 'naira_convert_refused', err.message.slice(0, 160))
    return fail(res, 400, 'naira_convert_unavailable', NAIRA_CONVERT_PAUSED_MESSAGE)
  }
  // The partner bank is busy (HTTP 503 on opening an account). Proxim rolls a failed account back by itself, so trying again is safe.
  if (err.status === 503 && (err.code === 'partner_busy' || err.code === PARTNER_RAIL_DOWN)) {
    // Proxim's Retry-After is passed on, so the screen waits that long before it offers another try.
    const wait = err.retryAfterSeconds && err.retryAfterSeconds > 0 ? Math.ceil(err.retryAfterSeconds) : err.code === PARTNER_RAIL_DOWN ? 60 : 10
    res.setHeader('Retry-After', String(wait))
    return fail(res, 503, err.code, err.code === PARTNER_RAIL_DOWN ? 'This bank is temporarily unavailable. Please try again in a few minutes.' : 'Partner bank temporarily busy, try again shortly.', { retryable: true, retryAfterSeconds: wait })
  }
  if (err.status === 403 && err.code === 'account_frozen') {
    return fail(res, 403, 'account_frozen', 'This account is paused, so nothing can be sent from it right now. Please contact support.')
  }
  if (err.status === 403) {
    console.warn(`[proxim-customer] 403 ${err.code}: ${err.message}`)
    // developer_kyc_required / developer_kyb_required mean OUR Proxim account is not approved yet, not that this person must verify.
    // Proxim's own words are added (when it gave any) so the owner can see exactly what to fix.
    const why = err.message && !/^Proxim answered with HTTP/.test(err.message) ? `: ${err.message.slice(0, 160)}` : ''
    if (/^developer_/i.test(err.code)) return fail(res, 503, err.code, `This feature is not switched on yet (${err.code}${why}). Please try again later.`)
    if (/user_naira_kyc_required|naira_kyc/i.test(err.code)) return fail(res, 403, err.code, 'Please verify your identity with your BVN or NIN first.')
    if (/kyc|kyb|compliance|verification/i.test(err.code)) return fail(res, 403, err.code, 'Identity verification is needed first.')
    // The partner's own code is added so the owner can see what to fix (a missing scope or an unapproved tier).
    return fail(res, 503, err.code, `This feature is not switched on yet (${err.code}${why}). Please try again later.`)
  }
  if (err.status === 0) return fail(res, 504, err.code, 'The payment partner took too long to answer. Please try again.')
  if (err.status >= 400 && err.status < 500) return fail(res, err.status, err.code, err.message)
  // Say which problem it was (Proxim's own short code), so it can be fixed instead of guessed at. The details go to the server log.
  console.warn(`[proxim-customer] ${err.status} ${err.code}: ${String(err.message).slice(0, 200)}`)
  const short = /^[a-z0-9_]{3,40}$/i.test(err.code) && !/^http_\d+$/i.test(err.code) ? ` (${err.code})` : ''
  return fail(res, 502, err.code, `The payment partner had a problem${short}. Please try again.`)
}

/** Remembered for an hour: Proxim answered "Card not found" for this card id on this account. */
const goneCardKey = (gid: number | string, cardId: string) => `proxim:cardgone:${proximEnvironment()}:${gid}:${cardId}`

const balCacheKey = (address: string, kind: Kind) => `proxim:balcache:${proximEnvironment()}:${address.toLowerCase()}:${kind}`
/** Forgets the saved balance of both of a person's accounts, so the next read is fresh. Called when money moves. */
async function dropBalanceCache(address: string): Promise<void> {
  const kv = getRedis(); if (!kv) return
  await Promise.all([kv.del(balCacheKey(address, 'personal')), kv.del(balCacheKey(address, 'business'))]).catch(() => undefined)
}
const changedAt = async (id: number | string): Promise<number> => { const kv = getRedis(); return kv ? Number(await kv.get(`proxim:changed:${id}`).catch(() => 0)) || 0 : 0 }

/** The fields a payout quote and a payout share: rail, currency and the amount the recipient gets. Returns a message when something is wrong. */
function payoutBase(b: Record<string, unknown>): { railKey: string; targetCurrency: string; targetAmountMajor: number } | string {
  const railKey = str(b.railKey, 60), targetCurrency = str(b.targetCurrency, 3).toUpperCase()
  const raw = typeof b.targetAmountMajor === 'number' ? String(b.targetAmountMajor) : str(b.targetAmountMajor, 20)
  if (!/^[A-Za-z0-9_]{2,60}$/.test(railKey) || !/^[A-Z]{3}$/.test(targetCurrency)) return 'Choose a currency.'
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(raw) || !(Number(raw) > 0)) return 'Enter an amount.'
  // Rules Proxim publishes for some rails (whole shillings for KES and TZS, the Zelle range, the Alipay minimum).
  const ruleError = amountRuleError(targetCurrency, railKey, Number(raw))
  if (ruleError) return ruleError
  return { railKey, targetCurrency, targetAmountMajor: Number(raw) }
}

async function load(address: string, kind: Kind = 'personal'): Promise<Customer | null> {
  const kv = getRedis(); if (!kv) return null
  let raw = await kv.get<unknown>(ckey(address, kind))
  // Records saved before the two modes were separated belong to the sandbox.
  if (!raw && kind === 'personal' && proximEnvironment() === 'test') raw = await kv.get<unknown>(legacyKey(address))
  if (!raw) return null
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as Customer
}

async function allow(bucket: string, max: number, seconds: number): Promise<boolean> {
  const kv = getRedis(); if (!kv) return true
  const k = `proxim:cust:rl:${bucket}`
  const n = await kv.incr(k)
  if (n === 1) await kv.expire(k, seconds)
  return n <= max
}

/**
 * Ties one attempt id to what it was made for (a short fingerprint of the amount and where it goes). The first use records it; a later use
 * of the same id for something else is refused, so a retried tap is safe and a changed payment can never ride on an earlier one.
 */
async function bindAttempt(key: string, fingerprint: string): Promise<boolean> {
  const kv = getRedis(); if (!kv) return true
  const k = `proxim:cust:att:${key}`
  if (await kv.set(k, fingerprint, { nx: true, ex: 60 * 60 * 24 * 7 })) return true
  return (await kv.get<string>(k)) === fingerprint
}

/** Give an attempt back when the failure was ours or the partner's (not the person's wrong input), so outages never lock anyone out. */
async function refund(bucket: string, e: unknown): Promise<void> {
  const kv = getRedis() as unknown as { decr?: (k: string) => Promise<number> } | null
  if (!kv?.decr || !(e instanceof ProximError) || !(e.status === 0 || e.status === 404 || e.status >= 500)) return
  await kv.decr(`proxim:cust:rl:${bucket}`).catch(() => 0)
}

const ip = (req: VercelRequest) => String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
const get = async <T>(path: string) => (await proximRequest<T>(path)).data
const post = async <T>(path: string, body: unknown, idempotencyKey?: string) => (await proximRequest<T>(path, { method: 'POST', body, idempotencyKey })).data
/** The main balance read. A busy, slow or briefly failing Proxim is tried once more, so one hiccup does not turn into "could not be read". */
async function readBalanceWithRetry<T>(path: string): Promise<T> {
  try { return await get<T>(path) } catch (e) {
    if (e instanceof ProximError && (e.status === 0 || e.status === 429 || e.status >= 500)) {
      await new Promise(r => setTimeout(r, Math.min(1500, Math.max(300, (e.retryAfterSeconds ?? 0.4) * 1000))))
      return get<T>(path)
    }
    throw e
  }
}
/** Said when the partner will not convert the naira account right now. Nothing moved; the naira can still be sent to the person's own bank account. */
const NAIRA_CONVERT_PAUSED_MESSAGE = "Converting your naira account to USDC isn't available right now. Your naira is safe and nothing was taken. You can still send it to your own bank account, or try again later."
const NAIRA_PAUSE_SECONDS = 15 * 60
const nairaPauseKey = (gid: string | number) => `proxim:nairapause:${proximEnvironment()}:${gid}`
const nairaConvertPaused = async (gid: string | number): Promise<boolean> => { const kv = getRedis(); return kv ? !!(await kv.get(nairaPauseKey(gid)).catch(() => null)) : false }
/**
 * POST /wallets/:id/convert. When the partner refuses a naira account conversion ("not in the account holder's name": its payout step wants the
 * holder's own bank account), that account is left alone for a short while, so the same refusal is not asked for again on every sweep or tap.
 */
let inboundCache: { at: number; table: Record<string, InboundFee> } | null = null
/** Proxim's receiving-bank fee table, read at most every six hours; the built-in copy when it cannot be read. */
async function inboundFeeTable(): Promise<Record<string, InboundFee>> {
  if (inboundCache && Date.now() - inboundCache.at < 6 * 3600_000) return inboundCache.table
  try {
    const r = await get<{ schedule?: { globalAccountInboundFees?: { byCurrency?: unknown } } }>('/fees')
    const table = parseInboundFees(r.schedule?.globalAccountInboundFees?.byCurrency)
    inboundCache = { at: Date.now(), table }
    return table
  } catch { return INBOUND_FEES }
}

async function postConvert<T>(gid: string | number, body: Record<string, unknown>, key: string): Promise<T> {
  try { return await post<T>(`/wallets/${gid}/convert`, body, key) } catch (e) {
    if (body.accountRail === 'naira_va' && e instanceof ProximError && e.status === 400 && HOLDER_NAME_RE.test(e.message)) {
      const kv = getRedis(); if (kv) await kv.set(nairaPauseKey(gid), '1', { ex: NAIRA_PAUSE_SECONDS }).catch(() => undefined)
    }
    throw e
  }
}
const HOLDER_NAME_RE = /holder'?s name|account holder|own name|your name/i

/**
 * Naira can sit in the dedicated naira account or in a global naira pocket. Proxim converts the naira account only when told to (accountRail "naira_va",
 * minimum 500 naira); asking for NGN without it looks in the global pocket, which is empty, and Proxim answers with an error. This picks the one that holds the money.
 */
async function nairaConvertRail(gid: string | number, major: number): Promise<{ accountRail?: 'naira_va' } | { error: string; code?: string }> {
  const r = await readBalanceWithRetry<{ nairaVaBalanceNgn?: number; fiatBalances?: unknown }>(`/wallets/${gid}/balance`)
  const va = Number(r.nairaVaBalanceNgn)
  const inAccount = Number.isFinite(va) && va > 0 ? va : 0
  const inPocket = readFiatBalances(r.fiatBalances).NGN ?? 0
  const fmt = (n: number) => `\u20A6${Math.floor(n).toLocaleString('en')}`
  if (inAccount >= major) {
    if (major < 500) return { error: 'The smallest naira conversion is \u20A6500.' }
    // The partner refused this account's conversion a moment ago: do not ask again until the pause ends (nothing is taken meanwhile).
    if (await nairaConvertPaused(gid)) return { error: NAIRA_CONVERT_PAUSED_MESSAGE, code: 'naira_convert_unavailable' }
    return { accountRail: 'naira_va' }
  }
  if (inPocket >= major) return {}
  const most = Math.max(inAccount, inPocket)
  return { error: most > 0 ? `You can convert up to ${fmt(most)} of naira at a time. Enter a smaller amount.` : 'There is no naira to convert.' }
}
/**
 * Turns just enough held money into USDC to cover a NAN fee, for when Proxim will not do it inside the transfer itself
 * (naira in the naira account is only converted when asked for by name). Dollars held are used first, then naira at Proxim's own rate with a small margin.
 * Returns false when nothing could be converted, so the caller keeps the original refusal. Never throws.
 */
async function convertHeldForFee(gid: number | string, kind: Kind, usd: number, pin: string | undefined, key: string): Promise<boolean> {
  try {
    if (!(usd > 0)) return false
    const r = await readBalanceWithRetry<{ fiatBalances?: unknown; usdToNgnRate?: number }>(`/wallets/${gid}/balance?accountType=${kind}`)
    const held = readFiatBalances(r.fiatBalances)
    const need = Math.ceil(usd * 100) / 100
    if ((held.USD ?? 0) >= need) {
      await post(`/wallets/${gid}/convert`, { currency: 'USD', amountMajor: need, accountType: kind, ...(pin ? { pin } : {}) }, `${key}_cv`)
      return true
    }
    const rate = Number(r.usdToNgnRate)
    if (Number.isFinite(rate) && rate > 0) {
      // The smallest naira conversion is 500, so a cent-sized fee converts that much; the rest is swept to the person's wallet like any held money.
      const major = Math.max(500, Math.ceil(usd * rate * 1.03))
      const pick = await nairaConvertRail(gid, major)
      if ('error' in pick) return false
      await postConvert(gid, { currency: 'NGN', amountMajor: major, ...pick, accountType: kind, ...(pin ? { pin } : {}) }, `${key}_cv`)
      return true
    }
    return false
  } catch (e) {
    console.warn(`[fee-convert] not converted: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'error'}`)
    return false
  }
}
/**
 * The sender for a NAN fee taken from held money. The transfer asks Proxim to convert held fiat itself (autoConvert). When Proxim says the balance is short
 * (it will not convert naira on its own), only the fee is converted, and the transfer is tried once more. A fee transfer that fails for any other reason is left as it is.
 */
function feeSender(gid: number | string, kind: Kind, pin?: string) {
  return async (body: Record<string, unknown>, key: string): Promise<unknown> => {
    try { return await post('/transfers', body, key) } catch (e) {
      if (!(e instanceof ProximError) || ![400, 402, 422].includes(e.status) || !/insufficient|balance|held|fiat|convert|not enough|fund/i.test(e.message)) throw e
      console.warn(`[fee-convert] transfer refused (${e.status} ${e.code}); converting held money for the fee`)
      if (!(await convertHeldForFee(gid, kind, Number(body.amountUsdc), pin, key))) throw e
      return post('/transfers', body, `${key}_r`)
    }
  }
}
/** Accounts outside Africa carry the opening fee and the monthly fee. African accounts (naira, Kenyan shilling, Ghana cedi, Tanzanian shilling) are free. */
const feeBearing = (currency: string) => !accountIsFree(currency)
/** The currencies that carry the account fees. */
/** How much higher than the price on the person's screen the monthly price may have become (the exchange rate moves during the day) before they are asked again: 2 cents. */
const PRICE_TOLERANCE_MICRO = 20_000
const FEE_CURRENCIES: string[] = [...ACCT_FEE_CURRENCIES]
/** Fee credit for the opening fee is its own pool, kept apart from the card fee credit (a business keeps its own). */
const acctScope = (kind: Kind) => (kind === 'business' ? 'business:acct' : 'acct')
/** What a person's account holds in one currency. Null when it could not be read: nothing is then closed or charged on a guess. */
async function heldIn(gid: number | string, kind: Kind, currency: string): Promise<number | null> {
  try {
    const r = await readBalanceWithRetry<{ fiatBalances?: unknown }>(`/wallets/${gid}/balance?accountType=${kind}`)
    const v = readFiatBalances(r.fiatBalances)[currency.toUpperCase()]
    return typeof v === 'number' && Number.isFinite(v) ? v : 0
  } catch { return null }
}
/** The fees shown beside a person's non-naira accounts: the prices, their opening-fee credit, and each account's monthly charge. */
async function acctFeeInfo(kv: NonNullable<ReturnType<typeof getRedis>>, c: Customer, uid: number | string, address: string, kind: Kind) {
  const lk = await loadLinkedFor(address, kind)
  const exempt = c.owner === true || typeof lk?.ownerUserId === 'number' || accountFeesOff()
  const subs = exempt ? [] : await subsFor(kv as unknown as SubKv, uid, kind, FEE_CURRENCIES)
  const credit = Number(await kv.get(`cardfee:credit:${address.toLowerCase()}:${acctScope(kind)}`).catch(() => 0)) || 0
  // Only the opening fee can be waived for a person. The monthly fee is still charged.
  const openWaived = !exempt && await isOpenFeeWaived(kv as never, address)
  return {
    openFeeUsd: openWaived ? 0 : ACCT_OPEN_FEE_MICRO / 1e6, openFeeWaived: openWaived, monthlyFeeUsd: ACCT_MONTHLY_FEE_MICRO / 1e6, noticeDays: NOTICE_DAYS, exempt, creditUsd: credit / 1e6,
    // Each currency's monthly price in dollars. How it is made up stays internal: people only see what they pay.
    monthly: Object.fromEntries(Object.entries(await monthlyPrices(FEE_CURRENCIES)).map(([k, v]) => [k, { usd: v.usd }])),
    subs: subs.map(s => ({ currency: s.currency, status: s.status, nextChargeAt: s.nextChargeAt, agreedAt: s.agreedAt, monthlyUsd: (s.monthlyMicro ?? ACCT_MONTHLY_FEE_MICRO) / 1e6 })),
  }
}
/**
 * One naira account per person (Proxim: "never issue both a /naira/virtual-account AND a /global/accounts NGN account to the same customer").
 * There are two routes to a naira account number: the dedicated one (BVN or NIN check, `POST /naira/virtual-account`) and the global one (full photo-ID check,
 * `POST /global/accounts` with NGN). Whichever a person gets first is the one they keep; the other is never opened for them. Both questions answer
 * true, false, or null when Proxim could not be asked: null is treated like true, so a hiccup can never open a second account.
 */
const accountNumberOf = (raw: unknown): boolean => {
  if (!isObj(raw)) return false
  const found = isObj(raw.virtualAccount) ? raw.virtualAccount : isObj(raw.account) ? raw.account : raw
  return typeof found.accountNumber === 'string' && found.accountNumber.trim().length > 0
}
/** True when the person already has a dedicated naira account. A dedicated account never goes away, so a yes is remembered for a day. */
export async function hasDedicatedNaira(uid: number | string): Promise<boolean | null> {
  const kv = getRedis()
  const key = `proxim:ngnva:${uid}`
  if (kv && await kv.get(key).catch(() => null)) return true
  try {
    const found = accountNumberOf(await get(`/naira/virtual-account/${uid}`))
    if (found && kv) await kv.set(key, '1', { ex: 60 * 60 * 24 }).catch(() => undefined)
    return found
  } catch (e) { return e instanceof ProximError && e.status === 404 ? false : null }
}
/** True when the person already has a global NGN account. */
export async function hasGlobalNgn(uid: number | string): Promise<boolean | null> {
  const kv = getRedis()
  const key = `proxim:ngngl:${uid}`
  if (kv && await kv.get(key).catch(() => null)) return true
  try {
    const r = await get<{ accounts?: Array<{ currency?: unknown }> }>(`/global/accounts/${uid}`)
    const found = (r.accounts ?? []).some(a => String(a?.currency ?? '').toUpperCase() === 'NGN')
    if (found && kv) await kv.set(key, '1', { ex: 60 * 60 * 24 }).catch(() => undefined)
    return found
  } catch (e) { return e instanceof ProximError && e.status === 404 ? false : null }
}
/**
 * Claims the naira route for a person for 90 seconds, so a BVN check and a photo-ID check finishing together cannot each open one.
 * True when this route holds the claim (now or already); false when the other route holds it.
 */
async function claimNaira(uid: number | string, route: 'dedicated' | 'global'): Promise<boolean> {
  const kv = getRedis(); if (!kv) return true
  const key = `proxim:ngntrack:${uid}`
  if (await kv.set(key, route, { nx: true, ex: 90 }).catch(() => null)) return true
  return (await kv.get(key).catch(() => null)) === route
}
async function releaseNaira(uid: number | string, route: 'dedicated' | 'global'): Promise<void> {
  const kv = getRedis(); if (!kv) return
  const key = `proxim:ngntrack:${uid}`
  if ((await kv.get(key).catch(() => null)) === route) await kv.del(key).catch(() => undefined)
}

/**
 * Issues (or fetches) the person's dedicated naira account and returns its details, or null when none could be made. Proxim issues it once per person and returns the
 * same account after, so asking again is safe; each ask has its own request key because a fixed key would replay an earlier failure forever.
 */
async function issueNairaAccount(uid: number | string): Promise<Record<string, unknown> | null> {
  if (!(await claimNaira(uid, 'dedicated'))) return null
  try {
    const raw = await post<Record<string, unknown>>('/naira/virtual-account', { userId: uid }, `va_nan_${uid}_${crypto.randomUUID()}`.replace(/[^A-Za-z0-9._:-]/g, '_'))
    const found = isObj(raw.virtualAccount) ? raw.virtualAccount : isObj(raw.account) ? raw.account : raw
    return typeof found.accountNumber === 'string' && found.accountNumber ? found : null
  } catch (e) { await releaseNaira(uid, 'dedicated'); throw e }
}
/** One open compliance request (RFI) as the screens need it. */
export interface Rfi { id: string; type: string; status: string; description: string; category: string; dueAt: string; round: number }
/**
 * The person's open compliance requests from Proxim (`GET /global/rfis?userId=&status=open`). Proxim's field spellings are read as they come; anything
 * without an id is dropped. A refusal (the account has no global check yet) is an empty list, never an error on the screen.
 */
export async function openRfis(userId: number | string, accountType?: Kind): Promise<Rfi[]> {
  let raw: unknown
  try { raw = (await proximRequest<unknown>(`/global/rfis?userId=${encodeURIComponent(String(userId))}&status=open${accountType ? `&accountType=${accountType}` : ''}`)).data } catch (e) {
    if (e instanceof ProximError && [400, 403, 404, 422].includes(e.status)) return []
    throw e
  }
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const list = Array.isArray(o.rfis) ? o.rfis : Array.isArray(o.requests) ? o.requests : Array.isArray(raw) ? raw : []
  const text = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')
  return list.flatMap((x): Rfi[] => {
    if (!x || typeof x !== 'object') return []
    const r = x as Record<string, unknown>
    const id = text(r.id ?? r.rfiId, 128)
    if (!/^[A-Za-z0-9_:-]{1,128}$/.test(id)) return []
    return [{ id, type: text(r.type, 60), status: text(r.status, 30), description: text(r.description ?? r.prompt ?? r.message, 1200), category: text(r.category, 60), dueAt: text(r.dueAt ?? r.deadline, 40), round: Number(r.round) || 1 }]
  }).slice(0, 20)
}
/**
 * Sends USDC from a Proxim wallet with held fiat as the backup. The first try asks Proxim to convert held fiat itself (autoConvert). When Proxim
 * still answers "insufficient balance ... held in local fiat (USD n)", the dollars it names are converted explicitly (the step it asks for) and the
 * send is tried once more. Nothing is sent by the first try when it fails, so the second cannot pay twice. Only dollars are converted this way:
 * another currency is left for the Convert screen, which names the currency and the amount.
 */
async function transferAutoConvert<T>(from: number | string, body: Record<string, unknown>, key: string, ctx: { amountUsdc: number; kind: Kind; pin?: string }): Promise<T> {
  try { return await post<T>('/transfers', { ...body, autoConvert: true }, key) } catch (e) {
    const m = e instanceof ProximError && e.status !== 202 && /insufficient balance/i.test(e.message) ? /held in local fiat \(USD\s+([\d,]+(?:\.\d+)?)\)/i.exec(e.message) : null
    const held = m ? Number(m[1].replace(/,/g, '')) : 0
    const need = Math.min(held, Math.ceil(ctx.amountUsdc * 100) / 100)
    if (!(need > 0)) throw e
    await post(`/wallets/${from}/convert`, { currency: 'USD', amountMajor: need, accountType: ctx.kind, ...(ctx.pin ? { pin: ctx.pin } : {}) }, `${key}_cv`)
    return post<T>('/transfers', { ...body, autoConvert: true }, `${key}_r`)
  }
}
const patch = async <T>(path: string, body: unknown) => (await proximRequest<T>(path, { method: 'PATCH', body })).data
/** A date as YYYY-MM-DD, or empty. */
const ymd = (v: unknown) => { const t = str(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '' }
/** A date that has already passed (an ID's issue date), or ''. */
const pastYmd = (v: unknown) => { const t = ymd(v); return t && t <= new Date().toISOString().slice(0, 10) && t >= '1900-01-01' ? t : '' }
/** An address object with only the parts that were given. */
const addrOf = (v: unknown) => { const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; const o: Record<string, string> = {}; for (const [k, max] of [['line1', 120], ['city', 60], ['state', 60], ['postalCode', 20]] as const) { const t = str(a[k], max); if (t) o[k] = t } return o }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** One line of a card's own history: a top-up, a withdrawal or the card being made. Kept apart from what Proxim reports as spending. */
export interface CardLogEntry { id: string; type: 'issue' | 'topup' | 'withdraw' | 'freeze' | 'unfreeze' | 'close'; amountUsd: number; at: string; /** Only set when the money has not settled: pending, or a top-up that did not go through. A top-up that has landed has none. */ status?: 'pending' | 'failed' }
type LogKv = { set: (k: string, v: unknown, o?: { nx?: boolean; ex?: number }) => Promise<unknown>; lpush: (k: string, ...v: string[]) => Promise<unknown>; ltrim: (k: string, a: number, b: number) => Promise<unknown> }
/** Writes one entry, once per attempt: a retried request that Proxim replays does not show up twice. */
export async function logCardEntry(kv: LogKv, gid: string | number, cardId: string, attemptKey: string, type: CardLogEntry['type'], amountUsd: number, status?: 'pending'): Promise<void> {
  try {
    const first = await kv.set(`cardlog:seen:${gid}:${attemptKey}`, 1, { nx: true, ex: 60 * 60 * 24 * 30 })
    if (!first) return
    const e: CardLogEntry = { id: attemptKey.slice(0, 40), type, amountUsd: Math.max(0, Math.round((Number(amountUsd) || 0) * 100) / 100), at: new Date().toISOString(), ...(status ? { status } : {}) }
    await kv.lpush(`cardlog:${gid}:${cardId}`, JSON.stringify(e))
    await kv.ltrim(`cardlog:${gid}:${cardId}`, 0, 99)
  } catch { /* history is a convenience: never block a payment on it */ }
}

/**
 * The person's global identity check as one shape: { status, onboardingProgress }. Proxim may name the status field differently, so the
 * usual names are tried. A reply that says nothing about the person (or is an error) counts as "none"; a reply with details but no
 * recognisable status counts as "submitted", so a record that already exists is never registered twice.
 */
function normaliseKyc(raw: unknown): Record<string, unknown> {
  if (!isObj(raw) || raw.success === false || typeof raw.error === 'string') return { ...(isObj(raw) ? raw : {}), status: 'none' }
  const nested = isObj(raw.kyc) ? raw.kyc : {}
  const prog = isObj(raw.onboardingProgress) ? raw.onboardingProgress : isObj(nested.onboardingProgress) ? nested.onboardingProgress : {}
  const named = [raw.status, raw.kycStatus, raw.kyc_status, raw.state, raw.verificationStatus, raw.onboardingStatus, nested.status, prog.status].find((v): v is string => typeof v === 'string' && v.trim() !== '')
  const hasDetails = Object.keys(raw).some(k => k !== 'success' && k !== 'userId')
  return { ...raw, ...(Object.keys(prog).length ? { onboardingProgress: prog } : {}), status: named ?? (hasDetails ? 'submitted' : 'none') }
}
/**
 * The money held in each currency, from a balance reply's `fiatBalances`. Proxim's own web app reads it as a list of { currency, available } in the
 * currency's own units (it shows `available` as the amount and compares the naira one with the naira the person types). A map of code to number is
 * read the same way. Anything else gives nothing, so a surprise shape never produces a made-up figure.
 */
/** The Arc address, wherever the reply keeps it. */
function readArc(r: Record<string, unknown>): string | null {
  const root = isObj(r.wallet) ? r.wallet : isObj(r.data) ? r.data : r
  const a = isObj(root.addresses) ? root.addresses : isObj(r.addresses) ? r.addresses : {}
  const v = a.arc ?? a.Arc ?? root.arcAddress ?? root.arc ?? root.address
  return typeof v === 'string' && ADDR.test(v) ? v : null
}
/**
 * A Proxim wallet id as a whole number. Proxim sometimes sends it as text with a trailing ".0" (for example "-2430174323.0"):
 * that is the same number, and asking Proxim for a wallet called "-2430174323.0" finds nothing. Plain text ids are kept as text.
 */
function asId(raw: unknown): number | string | null {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) ? raw : Number.isFinite(raw) && Number.isSafeInteger(Math.trunc(raw)) && Math.trunc(raw) === raw ? raw : null
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  if (/^-?\d+(\.0+)?$/.test(t)) { const n = Number(t); return Number.isSafeInteger(n) ? n : null }
  return /^[A-Za-z0-9_.:-]{1,80}$/.test(t) ? t : null
}

/** The wallet id and Arc address from a wallet reply. The id may arrive as a number, a numeric string or a "-123.0" string. */
function readWallet(r: Record<string, unknown>): { userId: number | string | null; arc: string | null } {
  const root = isObj(r.wallet) ? r.wallet : isObj(r.data) ? r.data : r
  return { userId: asId(root.userId ?? root.id ?? r.userId), arc: readArc(r) }
}

/**
 * Accounts Proxim reports for a person who is already verified on Proxim (OTP link, or the owner's own /accounts/me): read-only.
 * Proxim's field names are tried in their usual spellings, and anything missing is simply left out.
 */
interface LinkedAccounts { at: number; ownerUserId?: number; naira?: { bankName?: string; accountNumber?: string; accountName?: string; balanceNgn?: number }; global: Array<Record<string, unknown>> }
const pick = (o: Record<string, unknown>, ...keys: string[]): string | undefined => {
  for (const k of keys) { const v = o[k]; if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number' && Number.isFinite(v)) return String(v) }
  return undefined
}
export function normaliseLinked(raw: unknown): LinkedAccounts | null {
  if (!isObj(raw)) return null
  const root = isObj(raw.accounts) ? raw.accounts : raw
  const nRaw = isObj(root.naira) ? root.naira : isObj(raw.naira) ? raw.naira : isObj(raw.virtualAccount) ? raw.virtualAccount : null
  const nVa = nRaw && isObj(nRaw.virtualAccount) ? nRaw.virtualAccount : nRaw
  const naira = nVa && pick(nVa, 'accountNumber', 'account_number', 'number')
    ? { bankName: pick(nVa, 'bankName', 'bank', 'bank_name'), accountNumber: pick(nVa, 'accountNumber', 'account_number', 'number'), accountName: pick(nVa, 'accountName', 'account_name', 'name'), ...(readBalance(nVa) !== undefined ? { balanceNgn: readBalance(nVa) } : {}) }
    : undefined
  const list = Array.isArray(root.global) ? root.global : Array.isArray(raw.global) ? raw.global : Array.isArray(root) ? root : []
  const global = list.filter(isObj).map((a, i) => readGlobalAccount(a, i)).filter(a => /^[A-Z]{3}$/.test(a.currency)) as unknown as Array<Record<string, unknown>>
  return naira || global.length ? { at: Date.now(), ...(naira ? { naira } : {}), global } : null
}
const lkey = (address: string) => `proxim:linked:${proximEnvironment()}:${address.toLowerCase()}`
/** `asOwner`: the data is the business owner's own /accounts/me, so the owner's account id is kept and later used to open more accounts. */
export async function storeLinkedAccounts(kv: { set: (k: string, v: string) => Promise<unknown> }, address: string, raw: unknown, asOwner = false): Promise<LinkedAccounts | null> {
  let l = normaliseLinked(raw)
  const ownerId = asOwner && isObj(raw) ? asId(raw.developerUserId) : null
  // The owner's own account is kept even before it lists any account, so new currencies can be opened on it.
  if (!l && typeof ownerId === 'number') l = { at: Date.now(), global: [] }
  if (!l) return null
  if (typeof ownerId === 'number') l.ownerUserId = ownerId
  await kv.set(lkey(address), JSON.stringify(l))
  return l
}
/** Linked and owner accounts belong to the person's own (personal) wallet. A business account never uses them. */
const loadLinkedFor = (address: string, kind: Kind) => (kind === 'business' ? Promise.resolve(null) : loadLinked(address))
/** True for a bank account Proxim tags as a business one (its own field, or the "Account type" detail shown on the account). */
const isBizTag = (v: unknown) => typeof v === 'string' && /^business$/i.test(v.trim())
const acctIsBusiness = (a: unknown): boolean => {
  if (!isObj(a)) return false
  if (isBizTag(a.accountType) || isBizTag(a.account_type)) return true
  return Array.isArray(a.extra) && a.extra.some(e => Array.isArray(e) && /account type/i.test(String(e[0])) && isBizTag(e[1]))
}
/**
 * The business owner's own Proxim account id for this person, or null. It holds the personal money and the company's money side by side,
 * each tagged with its account type, so personal shows only the personal part and business only the business part.
 */
async function ownerLedgerId(address: string): Promise<number | string | null> {
  const p = await load(address, 'personal')
  if (p?.owner) return p.userId
  return (await loadLinked(address))?.ownerUserId ?? null
}
const akey = (uid: string) => `proxim:linkedu:${proximEnvironment()}:${uid}`
/**
 * Keeps one Proxim link per Nαn account. A link made on one wallet is copied to the account, and an account that is linked hands it to a wallet that has none,
 * so signing in with the same email on another wallet or device is verified at once, with no second link.
 */
async function syncLinkToAccount(kv: NonNullable<ReturnType<typeof getRedis>>, uid: string, address: string): Promise<void> {
  try {
    const [acct, wal] = await Promise.all([kv.get<unknown>(akey(uid)), kv.get<unknown>(lkey(address))])
    const text = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))
    if (acct && !wal) await kv.set(lkey(address), text(acct))
    else if (wal && !acct) await kv.set(akey(uid), text(wal))
    else if (wal && acct && text(wal) !== text(acct)) {
      // Both exist: keep the newer one on both sides.
      const t = (v: unknown) => { try { return Number((typeof v === 'string' ? JSON.parse(v) : v as { at?: number })?.at) || 0 } catch { return 0 } }
      if (t(wal) >= t(acct)) await kv.set(akey(uid), text(wal)); else await kv.set(lkey(address), text(acct))
    }
  } catch { /* the link still works on this wallet */ }
}
async function loadLinked(address: string): Promise<LinkedAccounts | null> {
  const kv = getRedis(); if (!kv) return null
  const raw = await kv.get<unknown>(lkey(address))
  if (!raw) return null
  try { return (typeof raw === 'string' ? JSON.parse(raw) : raw) as LinkedAccounts } catch { return null }
}

/** How long to wait before looking for a wallet's numeric id again after a miss. */
const ID_RETRY_MS = 60_000

/**
 * Proxim's endpoints want the wallet's numeric id (for example -104281). When a wallet came back with a text id, find the numeric one:
 * 1. Ask Proxim to resolve the wallet by the name it was created under. Proxim's create call returns the existing wallet for a name it
 *    already holds, with its numeric `userId`. This is the documented way to look a wallet up.
 * 2. Fall back to a balance read, which names the numeric id in its reply.
 * A miss is retried after a short wait, never on every request.
 */
async function upgradeId(kv: NonNullable<ReturnType<typeof getRedis>>, address: string, c: Customer): Promise<Customer> {
  const kind: Kind = c.kind ?? 'personal'
  if (typeof c.userId === 'string') {
    // A wallet saved with an id like "-2430174323.0" is fixed in place.
    const fixed = asId(c.userId)
    if (typeof fixed === 'number') { c.userId = fixed; await kv.set(ckey(address, kind), JSON.stringify(c)); return c }
  }
  if (typeof c.userId === 'number') return c
  if (c.idTriedAt && Date.now() - c.idTriedAt < ID_RETRY_MS) return c
  c.idTriedAt = Date.now()
  const base = `${kind === 'business' ? 'nanb' : 'nan'}_${sha(address.toLowerCase()).slice(0, 24)}`
  const names = [...new Set([c.externalId ?? '', base].filter(Boolean))]
  let found: number | null = null

  for (const name of names) {
    try {
      const raw = (await proximRequest<Record<string, unknown>>('/wallets', { method: 'POST', body: { externalId: name } })).data
      const w = readWallet(isObj(raw) ? raw : {})
      if (typeof w.userId === 'number') {
        found = w.userId
        if (!c.arc && w.arc) c.arc = w.arc
        if (!c.externalId) c.externalId = name
        break
      }
    } catch (e) { console.warn(`[proxim-customer] wallet lookup by name failed: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'error'}`) }
  }

  if (found === null) {
    for (const key of [...new Set([String(c.userId), ...names, `${base}_2`, `${base}_3`, `${base}_4`])]) {
      try {
        const r = await get<{ userId?: unknown }>(`/wallets/${encodeURIComponent(key)}/balance`)
        const n = asId(r.userId)
        if (typeof n === 'number') { found = n; break }
      } catch { /* try the next name */ }
    }
  }

  if (found !== null) c.userId = found
  await kv.set(ckey(address, kind), JSON.stringify(c))
  return c
}

/** Fields every action needs the person to prove before it touches their Proxim account. */
async function authenticate(address: string, token: string, kind: Kind = 'personal'): Promise<Customer | null> {
  if (!ADDR.test(address) || !TOKEN.test(token)) return null
  const c = await load(address, kind)
  if (!c) return null
  // An older "owner link" pointed this wallet at a business account. NAN keeps every person as their own customer, so such a link is dropped
  // and the person simply sets up normally.
  if (kind === 'personal' && c.externalId === 'owner') { const kv = getRedis(); if (kv) await kv.del(ckey(address)); return null }
  // The business account is opened with the same devices as the personal one, so its devices are the personal account's.
  const primary = kind === 'business' ? ((await load(address, 'personal')) ?? c) : c
  return deviceFor(primary, token) ? c : null
}

/** What Proxim says about the owner's own account: the naira check and the business check. Used only for an owner-linked wallet. */
async function ownerCompliance(): Promise<{ naira: boolean; business: boolean }> {
  try {
    const me = (await proximRequest<Record<string, unknown>>('/auth/me')).data
    const c = isObj(me.compliance) ? me.compliance : {}
    const ok = (v: unknown) => typeof v === 'string' && /^(approved|verified|active)$/i.test(v)
    return { naira: ok(c.nairaKycStatus), business: ok(c.businessKybStatus) }
  } catch { return { naira: false, business: false } }
}

/**
 * Link one NAN wallet to the business owner's own Proxim account. Only the admin page calls this (the admin session is checked first).
 * Returns the device token once. Proxim still decides what the account can do.
 */
export async function linkOwnerWallet(kv: { set: (k: string, v: string) => Promise<unknown> }, address: string, userId: number): Promise<{ token: string }> {
  const token = crypto.randomBytes(32).toString('hex')
  const c: Customer = { userId, arc: '', tokenHash: sha(token), createdAt: Date.now(), externalId: 'owner-link', owner: true }
  await kv.set(ckey(address), JSON.stringify(c))
  return { token }
}
export async function unlinkWallet(kv: { del: (k: string) => Promise<unknown> }, address: string): Promise<void> { await kv.del(ckey(address)) }
/**
 * Whether the person's business account has passed its company check (KYB) with Proxim. A business that has not can hold money and receive it,
 * but cannot send it out, pay a bank, open accounts or make cards. "unknown" means the answer could not be read, and callers treat it as "not yet".
 * Only an approved answer is kept (for an hour); anything else is asked again.
 */
export async function businessCheck(address: string): Promise<'approved' | 'not_approved' | 'unknown'> {
  try {
    const kv = getRedis(); if (!kv) return 'unknown'
    const c = await load(address, 'business')
    if (!c) return 'not_approved'
    const ck = `bizkyb:${proximEnvironment()}:${address.toLowerCase()}`
    if ((await kv.get<string>(ck)) === 'approved') return 'approved'
    // The verified owner's own business account is already approved by Proxim.
    if ((await ownerLedgerId(address)) !== null && (await ownerCompliance()).business) return 'approved'
    const uid = (await upgradeId(kv, address, c)).userId
    const st = String(normaliseKyc(await get(`/global/kyb/${uid}`)).status ?? '').toLowerCase()
    if (/^(approved|verified|active)$/.test(st)) { await kv.set(ck, 'approved', { ex: 3600 }).catch(() => undefined); return 'approved' }
    return 'not_approved'
  } catch { return 'unknown' }
}
/** Actions a business may not run before its company check is approved: anything that sends money out, opens accounts or makes cards. */
const PERSONAL_ONLY = new Set(['onramp-create', 'link-start', 'link-remove', 'global-kyc-submit', 'global-kyc-doc', 'global-kyc-patch'])
const NEEDS_KYB = new Set(['net-withdraw', 'naira-payout', 'naira-withdraw', 'payout-send', 'card-issue', 'card-topup', 'global-account-open', 'bridge'])

/**
 * Whether this wallet's owner has passed the identity check (BVN or NIN) for naira payouts. NAN asks this itself before it starts a
 * payout, instead of leaving the check to the payout partner. A business account is checked as a company by the partner, so it only
 * has to exist here. "unknown" means the answer could not be read, and the caller must treat that as "not yet".
 */
export async function nairaIdentity(address: string, kind: Kind = 'personal'): Promise<'verified' | 'not_verified' | 'unknown'> {
  try {
    const kv = getRedis(); if (!kv) return 'unknown'
    const c = await load(address, kind)
    if (!c) return 'not_verified'
    if (kind === 'business') { const s = await businessCheck(address); return s === 'approved' ? 'verified' : s === 'unknown' ? 'unknown' : 'not_verified' }
    if (c.owner) { const comp = await ownerCompliance(); return comp.naira || comp.business ? 'verified' : 'not_verified' }
    const uid = (await upgradeId(kv, address, c)).userId
    const st = await get<Record<string, unknown>>(`/naira/kyc/status/${uid}`)
    if (st.verified === true || /^(verified|approved|completed)$/i.test(String(st.kycStatus ?? ''))) return 'verified'
    // Someone already verified on Proxim and linked by email code counts too.
    const lk = await loadLinkedFor(address, kind)
    return lk?.naira ? 'verified' : 'not_verified'
  } catch { return 'unknown' }
}

/** The Proxim user id a wallet is saved against (admin diagnostics). */
export async function linkedUserId(address: string): Promise<{ userId: number | string; owner: boolean } | null> {
  const c = await load(address)
  return c ? { userId: c.userId, owner: c.owner === true } : null
}

/** Actions that move money out of an account. */
const OUTBOUND = new Set(['naira-payout', 'naira-withdraw', 'settle', 'net-withdraw', 'bridge', 'move', 'card-issue', 'card-topup', 'card-unload', 'payout-send'])
const roKey = (uid: number | string) => `proxim:ro:${uid}`
/** True while the last balance read for this account said it is a read-only email link. */
async function readOnlyAccount(uid: number | string): Promise<boolean> {
  const kv = getRedis(); if (!kv) return false
  return !!(await kv.get(roKey(uid)).catch(() => null))
}

/** True when the card partner plainly refused a request (so nothing happened). A timeout or a server error is not: that may have gone through. */
const refused = (e: unknown) => e instanceof ProximError && [400, 401, 402, 403, 404, 422].includes(e.status)
/** After a card load failed: give the NAN fee back only if the partner refused it outright, then pass the error on. */
async function refundOnRefusal(kv: FeeKv, address: string, attempt: string, e: unknown, how: 'credit' | 'held' = 'credit', gid: number | string = '', scope?: string): Promise<never> {
  if (refused(e)) {
    if (how === 'held') await creditFeeBack(kv as unknown as FeeFirstKv, gid, attempt.replace(/[^A-Za-z0-9]/g, '_')).catch(() => undefined)
    else await refundFee(kv, address, attempt, scope).catch(() => undefined)
  }
  throw e
}

/**
 * Takes NAN's card fee for one load, whatever the load is paid from.
 *  - Paid from the wallet: the fee was paid on chain to the fee wallet first, and is taken out of that credit.
 *  - Paid from held money (`fundFrom: 'held'`): the credit is used if there is some. Otherwise the fee is taken FIRST from the held balance, by a
 *    transfer to NAN's account (Proxim converts held fiat to cover it), and only then is the card loaded. If the held balance cannot cover the fee,
 *    the load does not run.
 * Either way no fee, no card load.
 */
async function takeCardFee(kv: FeeKv, a: { address: string; gid: number | string; kind: Kind; feeAttempt: string; amount: number; held: boolean; pin?: string; scope?: string; creation?: boolean; singleUse?: boolean }): Promise<{ ok: true; how: 'credit' | 'held' } | { ok: false; status: number; code: string; message: string }> {
  const fee = await spendFee(kv, a.address, a.feeAttempt, a.amount, a.scope, cardLoadFeeMicro(a.amount, a.creation === true, a.singleUse === true))
  if (fee.ok) return { ok: true, how: 'credit' }
  if (!a.held) return { ok: false, status: 402, code: 'fee_required', message: `The NAN card fee of $${(fee.requiredMicro / 1e6).toFixed(2)} has not been paid yet.` }
  try {
    await chargeFeeFirst(kv as unknown as FeeFirstKv, feeSender(a.gid, a.kind, a.pin || undefined), { gid: a.gid, attempt: a.feeAttempt.replace(/[^A-Za-z0-9]/g, '_'), feeMicro: fee.requiredMicro, pin: a.pin || undefined, kind: 'card' })
    return { ok: true, how: 'held' }
  } catch (e) {
    if (e instanceof ProximError && e.status >= 400 && e.status < 500) return { ok: false, status: 402, code: 'fee_not_covered', message: 'Your held balance could not cover the Nαn card fee. Pay the fee from your wallet instead, or add money to your held balance.' }
    throw e
  }
}
/**
 * One id per card load, used to take its fee once. It binds the screen's attempt id to the action, the card and the amount, so the same
 * attempt id cannot be reused for a different load to skip its fee. Without a good attempt id a fresh one is used (and the fee is taken each time).
 */
const feeAttemptId = (action: string, card: string, amountUsd: number, attempt: string) =>
  `${action}:${card}:${Math.round(amountUsd * 1e6)}:${/^[A-Za-z0-9]{16,64}$/.test(attempt) ? attempt : crypto.randomUUID().replace(/-/g, '')}`

/** How many earlier months of each bank account's statement are read, so older deposits stay in History. */
const STATEMENT_MONTHS_BACK = 5

// ── Automatic move to the person's own wallet ───────────────────────────────────
// Nαn wallets hold every dollar and euro coin. Whatever lands on the partner's side (a bank deposit in any currency, a refund) is turned into USDC and
// moved to the person's OWN wallet by itself, whether or not the app is open: the app asks for it while it is open, and Proxim's deposit webhook asks
// for it on the server. The destination is never taken from a request. One sweep runs at a time per account, and each step has an Idempotency-Key
// that repeats inside a five-minute window, so the app and the webhook reaching the same money can never send it twice.

/** Where each of Proxim's customer ids belongs, so a webhook (which only knows the id) can find the wallet the money goes to. */
const uidKey = (uid: number | string) => `proxim:uid:${proximEnvironment()}:${uid}`
export async function rememberUid(kv: NonNullable<ReturnType<typeof getRedis>>, uid: unknown, address: string, kind: Kind): Promise<void> {
  if (typeof uid !== 'number' || !Number.isFinite(uid)) return
  await kv.set(uidKey(uid), JSON.stringify({ address: address.toLowerCase(), kind }), { nx: true }).catch(() => undefined)
}

export interface SweepResult { status: number; body: Record<string, unknown> }


/**
 * Any account fee that is due (or unpaid from before) is taken from the person's account at the partner, right when they go to spend from it.
 * Done before the payment so the fee is never left waiting for the monthly run. Only fees whose date has come are taken, and a month is never charged
 * twice (one attempt id per month). A fee that cannot be taken never stops the payment: the account stays past due and is tried again.
 */
async function takeDueFeesFirst(kv: NonNullable<ReturnType<typeof getRedis>>, gid: number | string, kind: Kind): Promise<void> {
  try { await collectDueFees(kv as never, { gid, kind, availableMicro: Number.MAX_SAFE_INTEGER }) } catch { /* the payment goes on */ }
}

/** Turns every held currency into USDC and sends all the USDC to `dest`. `server` marks a sweep the server started itself (not counted against the person's hourly allowance). */
export async function sweepHeld(kv: NonNullable<ReturnType<typeof getRedis>>, o: { uid: number | string; kind: Kind; dest: string; server?: boolean }): Promise<SweepResult> {
  const { uid, kind, dest } = o
  const ok = (body: Record<string, unknown>, status = 200): SweepResult => ({ status, body: { success: true, ...body } })
  if (!ADDR.test(dest)) return ok({ settled: 0, reason: 'no_wallet' })
  if (await kv.get(`proxim:settlehold:${uid}`).catch(() => null)) return ok({ settled: 0, reason: 'payment_in_progress' })
  if (!o.server && !(await allow(`st:${uid}`, 30, 3600))) return ok({ settled: 0, reason: 'rate_limited' })
  // One sweep at a time per account, so two open screens (or the app and a webhook) can never send the same money twice.
  const locked = await kv.set(`proxim:settlelock:${uid}`, '1', { nx: true, ex: 90 }).catch(() => null)
  if (!locked) return ok({ settled: 0, reason: 'busy' })
  const bucket = Math.floor(Date.now() / 300_000)
  try {
    type Held = { arcUsdc?: number; onchainUsdc?: number; fiatBalances?: unknown }
    const readNow = async () => { const r = await readBalanceWithRetry<Held>(`/wallets/${uid}/balance`); const v = Number(r.arcUsdc ?? r.onchainUsdc); return { usdc: Number.isFinite(v) && v > 0 ? v : 0, fiat: readFiatBalances(r.fiatBalances) } }
    const first = await readNow()
    // Each held currency is turned into USDC first (free: NAN's fee is taken when money is sent out). One that cannot be converted is left where it is.
    // The banking partner converts only $5 or more (CONVERT_MIN_USD). A smaller balance stays held, in its own currency, until it grows to that.
    const converted: string[] = [], left: string[] = [], below: string[] = []
    let converting = false, inReview = false, actionNeeded = false
    for (const [code, held] of Object.entries(first.fiat)) {
      const major = Math.floor(held * 100) / 100
      if (!FIAT_CODES.has(code) || !(major >= 1)) continue
      const perUsd = code === 'USD' ? 1 : await unitsPerUsd(code).catch(() => null)
      // With no rate to check against, the partner is asked and decides; with one, anything under $5 is not asked for.
      if (perUsd && major / perUsd < CONVERT_MIN_USD) { below.push(code); continue }
      try {
        // Naira in the dedicated naira account is converted with its own rail; naira in a global pocket without one.
        let rail: { accountRail?: 'naira_va' } = {}
        if (code === 'NGN') { const pick = await nairaConvertRail(uid, major); if ('error' in pick) { left.push(code); continue }; rail = pick }
        const reply = await postConvert<unknown>(uid, { currency: code, amountMajor: major, ...rail, accountType: kind }, `settle_cv_${uid}_${code}_${Math.round(major * 100)}_${bucket}`)
        converted.push(code)
        // A naira account conversion settles in about a minute: the USDC is not there yet, so it is moved on the next sweep.
        const cr = readConvertReply(reply)
        if (cr.converting) converting = true
        if (cr.inReview) inReview = true
        if (cr.actionNeeded) actionNeeded = true
      } catch (e) {
        if (e instanceof ProximError && e.status === 202) return ok({ settled: 0, pending: true, retryAfterSeconds: e.retryAfterSeconds ?? 20 }, 202)
        left.push(code)
      }
    }
    const now = converted.length ? await readNow() : first
    let amt = Math.floor(now.usdc * 100) / 100
    if (amt < 0.25) return ok({ settled: 0, converted, left, ...(below.length ? { belowMinimum: below } : {}), ...(converting ? { converting: true } : {}), ...(inReview ? { inReview: true } : {}), ...(actionNeeded ? { actionNeeded: true } : {}), reason: converted.length ? 'converting' : below.length ? 'below_minimum' : 'nothing_to_move' })
    // Money normally sits in the wallet, not here, so this is the moment an account's monthly fee that is due or unpaid can be taken: out of this money, before the rest goes on.
    // A fee that cannot be taken (or any failure) never stops the money from moving.
    if (amt >= 1) {
      let spendable = now.usdc
      // Nαn's 3% on money received in another currency comes first, out of this USDC, before anything goes to the wallet.
      const owed = await collectOwedReceiveFees(kv as never, (body, key) => post('/transfers', body, key), { gid: uid, availableMicro: Math.round(spendable * 1e6), rateOf: unitsPerUsd })
      spendable -= owed.takenMicro / 1e6
      const dues = await collectDueFees(kv as never, { gid: uid, kind, availableMicro: Math.round(spendable * 1e6) }).catch(() => ({ takenMicro: 0, paid: [] as string[] }))
      spendable -= dues.takenMicro / 1e6
      const taken = owed.takenMicro + dues.takenMicro
      if (taken > 0) {
        amt = Math.floor(spendable * 100) / 100
        if (amt < 0.25) return ok({ settled: 0, converted, left, reason: 'fees_taken', feesTakenUsd: taken / 1e6 })
      }
    }
    try {
      await post('/transfers', { fromUserId: uid, toAddress: dest, amountUsdc: amt, narration: 'NAN to wallet' }, `settle_nan_${uid}_${Math.round(amt * 100)}_${bucket}`)
    } catch (e) {
      if (e instanceof ProximError && e.status === 202) return ok({ settled: 0, pending: true, converted, retryAfterSeconds: e.retryAfterSeconds ?? 20 }, 202)
      throw e
    }
    return ok({ settled: amt, converted, left, ...(below.length ? { belowMinimum: below } : {}), ...(converting ? { converting: true } : {}) })
  } finally { await kv.del(`proxim:settlelock:${uid}`).catch(() => undefined) }
}

/**
 * The same sweep, started by the server for a Proxim customer id (from a deposit webhook or the queue). Finds the person's wallet from the saved id,
 * and never moves an account that needs a PIN (the owner's own account) or a business with no wallet saved yet.
 * `done` is true when there is nothing left to retry later; false means try again (a conversion still settling, a busy account, a failure).
 */
export async function sweepForProximUser(userId: unknown): Promise<{ done: boolean; reason: string; settled?: number }> {
  const kv = getRedis()
  if (!kv || !proximConfigured() || (typeof userId !== 'number' && !/^-?\d{1,20}$/.test(String(userId)))) return { done: true, reason: 'not_applicable' }
  const id = Number(userId)
  const raw = await kv.get<unknown>(uidKey(id)).catch(() => null)
  if (!raw) return { done: true, reason: 'unknown_user' }
  let at: { address?: string; kind?: Kind }
  try { at = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { address?: string; kind?: Kind } } catch { return { done: true, reason: 'unknown_user' } }
  const address = String(at.address ?? ''), kind: Kind = at.kind === 'business' ? 'business' : 'personal'
  if (!ADDR.test(address)) return { done: true, reason: 'unknown_user' }
  const c = await load(address, kind)
  if (!c || c.owner === true || c.externalId === 'owner' || String(c.userId) !== String(id)) return { done: true, reason: 'not_swept' }
  // A wallet linked to the owner's own Proxim account is spent with that account's PIN.
  const linkedOwner = (await loadLinkedFor(address, kind).catch(() => null))?.ownerUserId
  if (linkedOwner !== undefined && String(linkedOwner) !== String(id)) return { done: true, reason: 'needs_pin' }
  let dest = address
  if (kind === 'business') {
    const saved = await kv.get<string>(`bizwallet:${address.toLowerCase()}`).catch(() => null)
    if (!(typeof saved === 'string' && ADDR.test(saved))) return { done: true, reason: 'no_business_wallet' }
    dest = saved
  }
  try {
    const out = await sweepHeld(kv, { uid: id, kind, dest, server: true })
    const r = String(out.body.reason ?? ''), settled = Number(out.body.settled) || 0
    // Only these mean "nothing more to do". A busy account, a payment in progress, a conversion still settling or a pending bridge is tried again.
    const done = settled > 0 || r === 'nothing_to_move' || r === 'below_minimum' || r === 'no_wallet'
    return { done: done && !out.body.converting && out.status !== 202, reason: r || (settled > 0 ? 'settled' : 'pending'), settled }
  } catch (e) {
    console.warn(`[proxim-sweep] ${e instanceof ProximError ? `${e.status} ${e.code}` : 'failed'}`)
    return { done: false, reason: 'failed' }
  }
}

/** Units of each currency per US dollar, kept for an hour. Null when it cannot be read: a fee is then never guessed. */
let fxAt = 0
let fxRates: Record<string, number> | null = null
async function unitsPerUsd(code: string): Promise<number | null> {
  if (code === 'USD' || code === 'USDC') return 1
  if (!fxRates || Date.now() - fxAt > 3_600_000) {
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000) })
      const j = await r.json() as { rates?: Record<string, number> }
      if (j.rates) { fxRates = j.rates; fxAt = Date.now() }
    } catch { /* the old rates, if any, are used */ }
  }
  const n = fxRates?.[code]
  return typeof n === 'number' && n > 0 ? n : null
}
/** Words in a deposit event that say the money arrived from a network (a wallet, USDC or EURC sent to the account's Arc address), not from a bank. */
const ONCHAIN_WORDS = /chain|crypto|usdc|eurc|arc\b|wallet|stablecoin|network|blockchain/i
/**
 * True when a deposit event is money sent on a network (for example a person moving USDC from their own wallet to fund a card), not a bank deposit in another currency.
 * That money is the person's own and is not "received": taking 3% from it left the card account short of what the card needed.
 */
export function isOnchainDeposit(data: Record<string, unknown>): boolean {
  if (['txHash', 'transactionHash', 'txId', 'blockchainTxHash', 'hash', 'network', 'chain', 'blockchain', 'fromAddress', 'sourceAddress', 'walletAddress'].some(k => data[k] !== undefined && data[k] !== null && data[k] !== '')) return true
  return ['rail', 'method', 'channel', 'source', 'type', 'kind', 'asset', 'token', 'depositType'].some(k => typeof data[k] === 'string' && ONCHAIN_WORDS.test(String(data[k])))
}

/** True when a deposit event names a bank sender (a name, a bank or an account), which is what a real bank deposit carries. */
export function hasBankSender(data: Record<string, unknown>): boolean {
  return ['senderName', 'senderBank', 'senderAccount', 'senderAccountNumber', 'originatorName', 'payerName', 'counterparty'].some(k => {
    const v = data[k]
    return typeof v === 'string' ? v.trim() !== '' : !!v && typeof v === 'object'
  })
}

/**
 * Nαn's 3% on money received in another currency. When a bank deposit in any currency but naira completes, 3% of its dollar value is taken from the person's
 * own account (held money is converted to cover it) before the rest is moved on to their wallet. One deposit is one fee: the deposit's reference is the attempt id.
 * The owner's own accounts pay none. Never throws: a deposit is never held back by its fee.
 * Money the person sent themselves from their own wallet (funding a card, a payout or a network send) is never charged: it is recognised by the deposit's own
 * network details, and by the short hold the app sets on that account while it funds something (the same hold that stops the money being swept back).
 */
export async function takeReceiveFee(event: string, payload: unknown, deliveryId: string): Promise<void> {
  try {
    if (event !== 'deposit.completed') return
    const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
    const kv = getRedis()
    if (!data || !kv) return
    const code = String(data.currency ?? '').toUpperCase(), amount = Number(data.amount ?? data.grossAmount)
    // Naira is charged its own way (0.6%). Anything that is not a plain currency code is left alone.
    if (!/^[A-Z]{3}$/.test(code) || code === 'NGN' || !(amount > 0)) return
    // The bank's receiving fee swallowed it: nothing was credited, so there is nothing to charge on.
    if (isFeeAbsorbed(data)) return
    if (isOnchainDeposit(data)) return
    // Proxim names the rail of every deposit event. Only a bank deposit into a global account ("global_fiat") is money received from someone else:
    // a sweep into the account ("global_fiat_sweep", for example USDC sent over from the person's own wallet to fund a card), the naira account and a naira on-ramp are not.
    // Live notices have named a bank deposit `global_fiat` (the guide) and, on a fee-absorbed one, `global_bank`: both are a bank deposit into a global account.
    if (typeof data.rail === 'string' && data.rail.trim() && !['global_fiat', 'global_bank'].includes(data.rail.trim().toLowerCase())) return
    // Dollars and euros also come back to the account as the person's own money (money sent over to fund a card, money taken off a card, a refund). Those carry no
    // sender. Only a deposit that names who sent it from a bank is "received", so nothing the person moved themselves is ever charged.
    if ((code === 'USD' || code === 'EUR') && !hasBankSender(data)) return
    const id = data.userId
    const who = await walletOfProximUser(id)
    if (!who) return
    const c = await load(who.address, who.kind)
    if (!c || c.owner === true || String(c.userId) !== String(id)) return
    if (typeof (await loadLinkedFor(who.address, who.kind).catch(() => null))?.ownerUserId === 'number') return
    // The app is funding a card, payout or network send from this person's wallet right now: dollars and euros arriving in that window are their own money.
    if ((code === 'USD' || code === 'EUR') && await kv.get(`proxim:settlehold:${c.userId}`).catch(() => null)) return
    const ref = String(data.reference ?? data.id ?? deliveryId ?? '').replace(/[^A-Za-z0-9]/g, '_').slice(0, 80)
    if (!ref) return
    // Nothing is taken now. The deposit is written down as owing 3%, and the fee is taken from the USDC when the held money is converted and moved on
    // (see sweepHeld). The partner converts only $5 and over, so a fee taken at this moment from a small balance could not be paid at all.
    await recordOwedReceiveFee(kv as never, c.userId, ref, { code, amount })
  } catch (e) { console.warn(`[receive-fee] not taken: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'error'}`) }
}

/**
 * When Proxim says a person's naira check passed (`kyc.naira.verified`), their dedicated naira account is made at once, so it is waiting in the app even when
 * the app is closed. Only people this server knows, and never the owner's own accounts. Never throws.
 */
export async function issueNairaAccountFor(event: string, payload: unknown): Promise<void> {
  try {
    if (event !== 'kyc.naira.verified') return
    const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
    const kv = getRedis()
    if (!data || !kv) return
    const who = await walletOfProximUser(data.userId)
    if (!who || who.kind !== 'personal') return
    const c = await load(who.address, who.kind)
    if (!c || c.owner === true || String(c.userId) !== String(data.userId)) return
    if (await provState('va', c.userId)) return
    // One naira account per person: a person who already has the global NGN account keeps it.
    if ((await hasGlobalNgn(c.userId)) !== false) return
    if (!(await allow(`vaauto:${c.userId}`, 4, 3600))) return
    const made = await issueNairaAccount(c.userId).catch(() => null)
    if (made) await clearProv('va', c.userId); else await setProv('va', c.userId, ['NGN'])
    await kv.set(`proxim:changed:${c.userId}`, String(Date.now()), { ex: 60 * 60 * 24 * 7 }).catch(() => undefined)
  } catch (e) { console.warn(`[naira-account] not made on verification: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'error'}`) }
}

// ── A bank that has not issued an account yet is asked once, then left alone ────────────────────────────────
// When the bank cannot issue an account number right now, the account is asked for ONCE. The refusal is remembered and nothing asks again by itself: the person is told, and
// a "Check again" button (allowed after PROV_WAIT_MS) asks once more. This keeps a slow bank from being called on every screen open.
export const PROV_WAIT_MS = 30 * 60_000
export interface ProvState { nextAt: number; currencies: string[] }
const provKey = (what: 'afr' | 'va', uid: number | string) => `proxim:prov:${what}:${uid}`
export async function provState(what: 'afr' | 'va', uid: number | string): Promise<ProvState | null> {
  const kv = getRedis(); if (!kv) return null
  const raw = await kv.get<unknown>(provKey(what, uid)).catch(() => null)
  if (!raw) return null
  try { const v = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<ProvState>; return typeof v.nextAt === 'number' ? { nextAt: v.nextAt, currencies: Array.isArray(v.currencies) ? v.currencies.map(String) : [] } : null } catch { return null }
}
async function setProv(what: 'afr' | 'va', uid: number | string, currencies: string[]): Promise<ProvState> {
  const st: ProvState = { nextAt: Date.now() + PROV_WAIT_MS, currencies }
  await getRedis()?.set(provKey(what, uid), JSON.stringify(st), { ex: 60 * 60 * 24 * 14 }).catch(() => undefined)
  return st
}
async function clearProv(what: 'afr' | 'va', uid: number | string): Promise<void> { await getRedis()?.del(provKey(what, uid)).catch(() => undefined) }

/**
 * A person whose identity check is approved gets every African bank account (naira, Kenyan shilling, Ghana cedi, Tanzanian shilling) without asking for each.
 * They are free, so nothing is charged. A currency they closed, or that already exists, is left alone. Each missing one is asked for once: if the bank cannot
 * issue it, that is remembered (`provState`), nothing asks again by itself, and only a manual check (`manual`, allowed after 30 minutes) asks once more.
 */
export async function openAfricanAccounts(uid: number | string, have: Set<string>, kind: Kind = 'personal', manual = false): Promise<{ opened: string[]; pending: ProvState | null }> {
  const kv = getRedis()
  if (!kv || kind !== 'personal') return { opened: [], pending: null }
  const waiting = await provState('afr', uid)
  if (waiting && !manual) return { opened: [], pending: waiting }
  const closed = new Set((await subsFor(kv as unknown as SubKv, uid, kind, [...FREE_ACCOUNT_CURRENCIES]).catch(() => [])).filter(x => x.status === 'closed').map(x => x.currency))
  // A currency that is paused (src/lib/account-currencies.ts) is not asked for, so nobody is shown a failure for it.
  let missing = FREE_ACCOUNT_CURRENCIES.filter(cur => !have.has(cur) && !closed.has(cur) && accountCurrencyOpen(cur))
  // One naira account per person: someone who already has the dedicated naira account (or whose answer could not be read) is not given a global NGN one too.
  if (missing.includes('NGN') && (await hasDedicatedNaira(uid)) !== false) missing = missing.filter(cur => cur !== 'NGN')
  if (!missing.length) { if (waiting) await clearProv('afr', uid); return { opened: [], pending: null } }
  // A backstop, whatever calls this: never more than a few rounds an hour.
  if (!(await allow(`afr:${uid}`, 6, 3600))) return { opened: [], pending: waiting }
  const opened: string[] = [], failed: string[] = []
  for (const currency of missing) {
    if (currency === 'NGN' && !(await claimNaira(uid, 'global'))) continue
    try {
      await post('/global/accounts', { userId: uid, currency }, `afr_${uid}_${currency}_${crypto.randomUUID()}`.replace(/[^A-Za-z0-9._:-]/g, '_'))
      opened.push(currency)
    } catch (e) { failed.push(currency); if (currency === 'NGN') await releaseNaira(uid, 'global'); console.warn(`[african-accounts] ${currency} not opened: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'error'}`) }
  }
  if (opened.length) await kv.set(`proxim:changed:${uid}`, String(Date.now()), { ex: 60 * 60 * 24 * 7 }).catch(() => undefined)
  if (!failed.length) { await clearProv('afr', uid); return { opened, pending: null } }
  return { opened, pending: await setProv('afr', uid, failed) }
}

/** The identity check was approved (webhook): open the person's African accounts at once, with the app closed. Never throws. */
export async function openAfricanAccountsFor(event: string, payload: unknown): Promise<void> {
  try {
    if (event !== 'kyc.approved') return
    const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
    if (!data || !getRedis()) return
    const who = await walletOfProximUser(data.userId)
    if (!who || who.kind !== 'personal') return
    const c = await load(who.address, who.kind)
    if (!c || c.owner === true || String(c.userId) !== String(data.userId)) return
    if ((await loadLinkedFor(who.address, who.kind).catch(() => null))?.ownerUserId !== undefined) return
    const have = new Set(((await get<{ accounts?: unknown[] }>(`/global/accounts/${c.userId}`).catch(() => ({ accounts: [] }))).accounts ?? []).map(a => String((isObj(a) ? a.currency : '') ?? '').toUpperCase()))
    await openAfricanAccounts(c.userId, have)
  } catch { /* nothing to do: it is asked for again only when the person checks */ }
}

/** Which wallet and workspace a Proxim customer id belongs to (null when this server has not seen that person yet). */
export async function walletOfProximUser(userId: unknown): Promise<{ address: string; kind: Kind } | null> {
  const kv = getRedis()
  if (!kv || (typeof userId !== 'number' && !/^-?\d{1,20}$/.test(String(userId)))) return null
  const raw = await kv.get<unknown>(uidKey(Number(userId))).catch(() => null)
  if (!raw) return null
  try {
    const at = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { address?: string; kind?: Kind }
    return ADDR.test(String(at.address)) ? { address: String(at.address), kind: at.kind === 'business' ? 'business' : 'personal' } : null
  } catch { return null }
}

const SWEEP_QUEUE = 'proxim:sweepq'
/** Accounts whose sweep did not finish (a conversion still settling, a busy account, a failure). The scheduled run and the next deposit try them again. */
export async function queueSweep(userId: unknown, on: boolean): Promise<void> {
  const kv = getRedis() as unknown as { sadd?: (k: string, ...m: string[]) => Promise<unknown>; srem?: (k: string, ...m: string[]) => Promise<unknown> } | null
  const id = String(userId)
  if (!kv?.sadd || !kv.srem || !/^-?\d{1,20}$/.test(id)) return
  await (on ? kv.sadd(SWEEP_QUEUE, id) : kv.srem(SWEEP_QUEUE, id)).catch(() => undefined)
}
/** The deposit events after which the server moves money to the wallet: a deposit in any currency, and a refund of a failed payout. */
export const SWEEP_EVENTS = /^(deposit\.completed|deposit\.conversion_updated|payout\.failed)$/

/** Runs the sweep for one webhook event, and keeps the account in the queue until it is done. Never throws. */
export async function autoSweepForEvent(event: string, payload: unknown): Promise<{ done: boolean; reason: string } | null> {
  if (!SWEEP_EVENTS.test(event)) return null
  const data = payload && typeof payload === 'object' ? (payload as { data?: { userId?: unknown } }).data : undefined
  const id = data?.userId
  if (id === undefined || id === null) return null
  await queueSweep(id, true)
  const r = await sweepForProximUser(id).catch(() => ({ done: false, reason: 'failed' }))
  if (r.done) await queueSweep(id, false)
  return { done: r.done, reason: r.reason }
}

/** The scheduled run: tries every account in the queue once (about 20, within the time the platform allows). */
export async function drainSweepQueue(max = 20): Promise<{ tried: number; done: number }> {
  const kv = getRedis() as unknown as { smembers?: (k: string) => Promise<string[]> } | null
  if (!kv?.smembers) return { tried: 0, done: 0 }
  const ids = (await kv.smembers(SWEEP_QUEUE).catch(() => [] as string[])).slice(0, max)
  let done = 0
  for (const id of ids) {
    const r = await sweepForProximUser(id).catch(() => ({ done: false, reason: 'failed' }))
    if (r.done) { await queueSweep(id, false); done += 1 }
  }
  return { tried: ids.length, done }
}

export async function handleProximCustomer(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed', 'POST only')
  const b = (req.body ?? {}) as Record<string, unknown>
  const action = str(b.action, 40)
  const address = str(b.address, 42)
  // Which of the person's two accounts this call is for. Anything but "business" is personal, so older clients keep working.
  const kind: Kind = b.accountKind === 'business' ? 'business' : 'personal'

  if (action === 'status') {
    // Says why when it is off, so a missing key or missing storage on the server is named instead of looking like a broken app.
    const reason = !proximConfigured() ? 'no_key' : !getRedis() ? 'no_storage' : undefined
    return res.status(200).json({ success: true, configured: !reason, reason, environment: proximEnvironment() })
  }
  if (!proximConfigured()) return fail(res, 503, 'not_configured', 'This feature is not available right now. Please try again later.')
  const kv = getRedis()
  if (!kv) return fail(res, 503, 'storage_not_configured', 'This feature is temporarily unavailable. Please try again later.')
  if (!ADDR.test(address)) return fail(res, 400, 'bad_address', 'We could not find your wallet address. Please sign in again.')
  // The cheap "did anything change?" check has its own, larger allowance so the app's own polling can never use up the room other actions need.
  if (action === 'changes') {
    if (!(await allow(`ipc:${ip(req)}`, 900, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
  } else if (!(await allow(`ip:${ip(req)}`, 400, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')

  // Whether this signed-in person's Nαn account is linked to a verified Proxim profile. Needs only the sign-in (no device code), so a wallet that is
  // not set up yet, on another sign-in method with the same email, shows the same verified status straight away.
  if (action === 'linked-status') {
    const who = await getCaller(kv as never, req as never).catch(() => null)
    if (!who || !owns(who, address)) return fail(res, 401, 'not_signed_in', 'Please sign in again.')
    await syncLinkToAccount(kv, who.uid, address)
    const lk = await loadLinked(address)
    return res.status(200).json({ success: true, linked: !!lk, verified: !!lk && (lk.global.length > 0 || !!lk.naira || typeof lk.ownerUserId === 'number'), currencies: (lk?.global ?? []).map(a => a.currency) })
  }

  // ── first-time setup: create the Proxim wallet and hand back the device token once ──
  if (action === 'activate') {
    const pin = str(b.pin, 12)
    if (!NEW_PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Choose a 4-digit PIN.')
    // Only the person whose wallet it is can set it up. A wallet address is public, so without this anyone could set up
    // someone else's wallet first and become its owner on their own device.
    const who = await getCaller(kv, req)
    if (!who) return fail(res, 401, 'not_signed_in', 'Please sign in first.')
    if (!owns(who, address)) return fail(res, 403, 'not_your_wallet', 'This wallet is not linked to your account yet. Open Settings, then Account security, and link this wallet. Then try again.')
    if (!(await allow(`activate:${address.toLowerCase()}`, 20, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
    // A business account is added on top of a personal one that is already set up, by someone who holds this device's token.
    const owner = kind === 'business' ? await authenticate(address, str(b.token, 64), 'personal') : null
    if (kind === 'business' && !owner) return fail(res, 401, 'not_signed_in', 'Set up your personal account on this device first.')
    if (await load(address, kind)) return fail(res, 409, 'already_activated', kind === 'business' ? 'Your business account is already set up.' : 'This wallet is already set up on another device. Open this page there, or contact support to move it.')
    try {
      // A wallet name a different key already used (for example a key that was replaced) is refused: try the next free name.
      const baseId = `${kind === 'business' ? 'nanb' : 'nan'}_${sha(address.toLowerCase()).slice(0, 24)}`
      let raw: Record<string, unknown> | null = null
      let usedId = baseId
      for (const suffix of ['', '_2', '_3', '_4']) {
        try { raw = await post<Record<string, unknown>>('/wallets', { externalId: baseId + suffix, pin }); usedId = baseId + suffix; break } catch (e) {
          const taken = e instanceof ProximError && e.status >= 400 && e.status < 500 && /already|belongs|taken|exists|identifier/i.test(`${e.code} ${e.message}`)
          if (!taken || suffix === '_4') throw e
        }
      }
      if (!raw) return fail(res, 502, 'bad_partner_reply', 'The payment partner sent an unexpected answer. Please try again.')
      let w = readWallet(raw)
      // The create reply may not list deposit addresses (the wallet is a Proxim ledger account first), so ask for them. They are optional.
      if (w.userId !== null && !w.arc) w = { userId: w.userId, arc: readArc(await get<Record<string, unknown>>(`/wallets/${w.userId}/addresses`).catch(() => ({}))) }
      if (w.userId === null) {
        // Only field names and types are reported, never values, so the owner can see what the partner actually sent.
        const shape = (v: unknown, depth = 0): string => isObj(v) && depth < 2
          ? '{' + Object.entries(v).map(([k, x]) => `${k}:${shape(x, depth + 1)}`).join(',') + '}'
          : Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v
        const seen = shape(raw)
        console.warn(`[proxim-customer] wallet reply not understood: ${seen}`)
        return fail(res, 502, 'bad_partner_reply', `The payment partner sent an unexpected answer. Please try again. (reply: ${seen.slice(0, 220)})`)
      }
      // The business account shares the personal account's device token, so one unlock opens both. Only a new personal account gets a new token.
      const token = owner ? '' : crypto.randomBytes(32).toString('hex')
      const c: Customer = { userId: w.userId, arc: w.arc ?? '', tokenHash: owner ? owner.tokenHash : sha(token), createdAt: Date.now(), externalId: usedId, pinHash: hashPin(pin), ...(kind === 'business' ? { kind } : {}) }
      // NX: two tabs activating at once cannot both win.
      const won = await kv.set(ckey(address, kind), JSON.stringify(c), { nx: true })
      if (!won) return fail(res, 409, 'already_activated', 'This wallet is already set up on another device.')
      return res.status(200).json({ success: true, token, arcAddress: c.arc })
    } catch (e) { return proximFail(res, e) }
  }

  // ── a new device: prove the wallet is yours, get this device's own code ──
  if (action === 'device-challenge' || action === 'device-unlock') {
    if (!(await allow(`${action}:${address.toLowerCase()}`, 12, 600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again in a few minutes.')
    const pc = await load(address)
    if (!pc) return fail(res, 404, 'not_set_up', 'Set up your wallet to continue.')
    const chKey = `proxim:cust:dch:${proximEnvironment()}:${address.toLowerCase()}`
    if (action === 'device-challenge') {
      const nonce = crypto.randomBytes(16).toString('hex')
      await kv.set(chKey, nonce, { ex: 300 })
      return res.status(200).json({ success: true, message: deviceMessage(address, nonce) })
    }
    const nonce = await kv.get<unknown>(chKey)
    if (typeof nonce !== 'string' || !nonce) return fail(res, 400, 'challenge_expired', 'That took too long. Please try again.')
    const proof = isObj(b.proof) ? b.proof : {}
    if (!(await verifyOwnership(address, deviceMessage(address, nonce), proof))) return fail(res, 401, 'proof_failed', 'We could not confirm this wallet is yours. Sign in with the same account and try again.')
    await kv.del(chKey)
    const token = crypto.randomBytes(32).toString('hex')
    const label = str(b.label, 40).replace(/[^\w .'()-]/g, '') || 'New device'
    const device: Device = { id: crypto.randomBytes(6).toString('hex'), hash: shaOf(token), label, at: Date.now() }
    pc.devices = [...(pc.devices ?? []), device].slice(-(MAX_DEVICES - 1))
    await kv.set(ckey(address), JSON.stringify(pc))
    return res.status(200).json({ success: true, token })
  }

  // ── everything below needs address + device token ──
  const c = await authenticate(address, str(b.token, 64), kind)
  if (!c) {
    // No business account yet: say so with its own code, so the app offers to open one and never treats the person as signed out.
    if (kind === 'business' && (await load(address, 'personal'))) {
      if (!(await load(address, 'business'))) return fail(res, 404, 'business_not_set_up', 'Open your business account to continue.')
    }
    // No record in this mode at all (for example only a sandbox wallet exists): the person simply needs to set up.
    if (!(await load(address))) return fail(res, 401, 'not_set_up', 'Set up your wallet to continue.')
    return fail(res, 401, 'not_signed_in', 'Please set up or unlock this on the device you first used.')
  }
  // The device token alone is not enough: the person must also be signed in and own this wallet. A token copied off a phone, without the
  // signed-in session, opens nothing (and the business account, which shares the personal token, is covered the same way).
  const who = await getCaller(kv as never, req as never).catch(() => null)
  if (!who || !owns(who, address)) return fail(res, 401, 'not_signed_in', 'Please sign in again.')
  // A Proxim link belongs to the person's Nαn account (their verified email), not to one wallet: it follows them to every wallet and sign-in method.
  if (kind === 'personal') await syncLinkToAccount(kv, who.uid, address)
  const uid = (await upgradeId(kv, address, c)).userId
  // So a deposit webhook, which only knows the id, can find this person's wallet.
  void rememberUid(kv, uid, address, kind)
  // The business owner's wallet sends, pays out and issues cards from the owner's own approved Proxim account (no second verification).
  const gid = (await loadLinkedFor(address, kind))?.ownerUserId ?? uid
  /** The card fee credit of a business is kept apart from the person's. */
  const feeScope = kind === 'business' ? 'business' : undefined
  // Cards on the business owner's own Proxim account need that account's 4-digit PIN. A customer wallet made through POST /wallets is authorised by
  // NAN's own key on the server, so card calls for it carry no PIN at all.
  const ownerPin = c.owner === true || String(gid) !== String(uid)
    /** The person's cards: Proxim's list, then the same list asked another way, then the card ids in the history and the ones made here. `note` says what was tried. */
    const findCardsRaw = async (): Promise<{ cards: CardRow[]; note: string }> => {
      const notes: string[] = []
      // A customer wallet is asked for its own list only. The other ways of asking (the business and personal sides, and `/global/cards?userId=`, which answers with the
      // developer's own cards when it cannot read the id) belong to the owner's account: for a customer they could list cards that are not theirs.
      const listPaths = ownerPin
        ? [`/global/cards/${gid}`, `/global/cards/${gid}?accountType=business`, `/global/cards/${gid}?accountType=personal`, ...(String(uid) !== String(gid) ? [`/global/cards/${uid}`] : []), `/global/cards?userId=${gid}`]
        : [`/global/cards/${gid}`]
      for (const path of listPaths) {
        try {
          const raw = await get<unknown>(path)
          const cards = readCards(raw)
          notes.push(`${path.split('?')[0].replace(String(gid), ':id')} ok ${cards.length}${isObj(raw) && !cards.length ? ` [${Object.keys(raw).join(',').slice(0, 60)}]` : ''}`)
          if (cards.length) return { cards, note: '' }
        } catch (e) {
          if (path.startsWith('/global/cards/') && e instanceof ProximError && e.status === 403) throw e
          notes.push(`${path.split('?')[0].replace(String(gid), ':id')} ${e instanceof ProximError ? e.status : 'error'}`)
        }
      }
      // A business owner's cards (made on the Proxim site, or on the business account) are listed under the owner account itself.
      if (ownerPin) {
        for (const path of ['/global/cards/me', '/global/cards/me?accountType=business']) {
          try {
            const cards = readCards(await get<unknown>(path)).map(x => ({ ...x, owner: 'me' }))
            notes.push(`${path.split('?')[0]} ok ${cards.length}`)
            if (cards.length) return { cards, note: '' }
          } catch (e) { notes.push(`${path.split('?')[0]} ${e instanceof ProximError ? e.status : 'error'}`) }
        }
        try {
          const found = cardsFromHistory(await get<unknown>('/wallets/me/transactions?limit=100')).map(x => ({ ...x, owner: 'me' }))
          notes.push(`me history ${found.length}`)
          if (found.length) return { cards: found, note: '' }
        } catch { notes.push('me history error') }
      }
      try {
        const fromHistory = cardsFromHistory(await get<unknown>(`/wallets/${gid}/transactions?limit=100`))
        notes.push(`history ${fromHistory.length}`)
        if (fromHistory.length) return { cards: fromHistory, note: '' }
      } catch { notes.push('history error') }
      const mine = [...(c.cardIds ?? []).map(cardId => ({ cardId, status: 'active' }) as CardRow), ...(ownerPin ? (c.meCardIds ?? []).map(cardId => ({ cardId, status: 'active', owner: 'me' }) as CardRow) : [])]
      if (mine.length) return { cards: mine, note: '' }
      return { cards: [], note: [...notes, ...(c.lastIssue ? [`issued: ${c.lastIssue}`] : [])].join('; ').slice(0, 260) }
    }
    /** The same list, without any card Proxim has already said it cannot find (closed, or an old id), so those are not asked about again and again. */
    const findCards = async (): Promise<{ cards: CardRow[]; note: string }> => {
      const r = await findCardsRaw()
      if (!r.cards.length) return r
      const gone = await Promise.all(r.cards.map(x => kv.get(goneCardKey(gid, x.cardId)).catch(() => null)))
      return { ...r, cards: r.cards.filter((_, i) => !gone[i]) }
    }

  /**
   * The PIN check for anything that spends. The business owner's account sends its 4-digit Proxim PIN. A customer wallet (made through POST /wallets) is
   * authorised by NAN's own key, so NAN checks the PIN against its own record and sends none to Proxim. A wallet made before NAN kept a record has
   * nothing to check against (the PIN it was made with may be long forgotten, and Proxim does not need it), so the PIN typed first becomes its PIN once the
   * payment goes through (`done`). That is safe because this request already carries the device's own token.
   */
  // Wrong PINs are counted together for the whole account (not per action): five wrong ones lock spending for 30 minutes, even with the device's own token.
  let pinLocked = false
  const pinKey = `proxim:cust:pinfail:${address.toLowerCase()}:${kind}`
  const pinGate = async (pin: string): Promise<{ ok: true; send: string; done: () => Promise<void> } | { ok: false }> => {
    const nothing = async () => undefined
    if (ownerPin) return { ok: true, send: pin, done: nothing }
    if (c.pinHash) {
      // Every try is counted BEFORE the PIN is checked, so many guesses sent at the same moment cannot all slip under the limit.
      const n = Number(await kv.incr(pinKey).catch(() => 0)); if (n === 1) await kv.expire(pinKey, 1800).catch(() => undefined)
      if (n > 5) { pinLocked = true; return { ok: false } }
      if (checkPin(pin, c.pinHash)) { await kv.del(pinKey).catch(() => undefined); return { ok: true, send: '', done: nothing } }
      return { ok: false }
    }
    return { ok: true, send: '', done: async () => { c.pinHash = hashPin(pin); await kv.set(ckey(address, kind), JSON.stringify(c)).catch(() => undefined) } }
  }
  // BVN / NIN checks and the naira account are for a person. A company gets its NGN account through its business check instead.
  if (kind === 'business' && /^naira-(kyc|account)/.test(action)) return fail(res, 400, 'personal_only', 'A business account opens its naira account after the business check.')
  // These belong to the person's own wallet and identity: the money lands in the personal wallet, or they edit the personal check and links.
  if (kind === 'business' && PERSONAL_ONLY.has(action)) return fail(res, 400, 'personal_only', 'This is only for your personal account.')
  // A wallet that was only linked by email (`linkedIdentity`, scope accounts_read) shows balances but can never be debited: stop before asking Proxim.
  if (OUTBOUND.has(action)) {
    // Money is about to move: forget the saved balance now, and again once the answer is sent (a read in between could have saved the old one).
    await dropBalanceCache(address)
    ;(res as unknown as { once?: (e: string, f: () => void) => void }).once?.('finish', () => { void dropBalanceCache(address) })
  }
  if (kind === 'business' && NEEDS_KYB.has(action)) {
    const check = await businessCheck(address)
    if (check === 'unknown') return fail(res, 503, 'check_unavailable', 'We could not check your business status just now. Please try again in a moment.')
    if (check !== 'approved') return fail(res, 403, 'kyb_required', 'Finish your business check first. Then you can send money from the business account.')
  }
  if (OUTBOUND.has(action) && (await readOnlyAccount(uid))) return fail(res, 403, 'linked_read_only', 'This account is linked for viewing only, so nothing can be sent from it.')


  try {
    switch (action) {
      // Proxim tells us (by webhook) when something changed for this account. The screens ask this cheap question instead of re-reading Proxim on a timer.
      case 'changes': {
        const seen = async (id: number | string) => Number(await kv.get(`proxim:changed:${id}`).catch(() => 0)) || 0
        // The company's bank accounts can sit on the owner's own Proxim account, so a deposit there also tells the business workspace to read again.
        const ownerId = kind === 'business' ? await ownerLedgerId(address) : null
        return res.status(200).json({ success: true, at: Math.max(await seen(uid), await seen(gid), ownerId !== null ? await seen(ownerId) : 0) })
      }
      case 'device-list': {
        const pc = (await load(address)) ?? c
        const mine = deviceFor(kind === 'business' ? pc : c, str(b.token, 64))
        return res.status(200).json({ success: true, devices: devicesOf(pc).map(d => ({ id: d.id, label: d.label, at: d.at, current: d.id === mine?.id })) })
      }
      case 'device-remove': {
        const pc = await load(address)
        if (!pc) return fail(res, 404, 'not_set_up', 'Set up your wallet to continue.')
        const id = str(b.deviceId, 24)
        const all = devicesOf(pc)
        if (!all.some(d => d.id === id)) return fail(res, 404, 'not_found', 'We could not find that device.')
        if (all.length <= 1) return fail(res, 400, 'last_device', 'This is your only device. Add another before removing it.')
        if (id === 'first') pc.tokenHash = ''
        else pc.devices = (pc.devices ?? []).filter(d => d.id !== id)
        await kv.set(ckey(address), JSON.stringify(pc))
        return res.status(200).json({ success: true })
      }
      case 'me': {
        // A wallet made without a listed deposit address gets it the first time it is needed.
        if (!c.arc) {
          const found = readArc(await get<Record<string, unknown>>(`/wallets/${uid}/addresses`).catch(() => ({})))
          if (found) { c.arc = found; await kv.set(ckey(address, kind), JSON.stringify(c)) }
        }
        return res.status(200).json({ success: true, arcAddress: c.arc, environment: proximEnvironment() })
      }
      case 'balance': {
        // Read the account the deposits actually land in: for a wallet using the owner's business account (accounts pulled from it), that is the
        // business account, the same one cards and payouts already use. Reading the wallet's own empty account here showed zero.
        // A balance read a moment ago is served as it was, so reopening or reloading a screen is instant. It is dropped the moment money moves or
        // Proxim says something changed (the same marker the screens poll), and a read with `fresh` skips it.
        const ownerId0 = kind === 'business' ? await ownerLedgerId(address) : null
        const mark = Math.max(await changedAt(uid), await changedAt(gid), ownerId0 !== null ? await changedAt(ownerId0) : 0)
        const cacheKey = balCacheKey(address, kind)
        // `quick`: just the money (the balance, the pockets and the account list), without the slow history and statement reads. The screen asks for this first so the
        // balance shows at once, then asks for the full answer to fill in History. A quick answer is never saved as the full one.
        const quick = b.quick === true
        // Proxim keeps its own short-lived copy of a balance. It is asked to read the money again (`?refresh=true`, in its docs) whenever the person asked for the
        // latest figure, or Proxim said something changed since the last read, so a new deposit or a payment shows now and not a few minutes later.
        let refresh = b.fresh === true && !quick
        if (b.fresh !== true) {
          const saved = await kv.get<unknown>(cacheKey).catch(() => null)
          try {
            const hit = (typeof saved === 'string' ? JSON.parse(saved) : saved) as { at?: number; mark?: number; body?: unknown } | null
            if (hit && typeof hit.at === 'number' && Number(hit.mark ?? 0) >= mark && Date.now() - hit.at < 60_000 && hit.body) return res.status(200).json(hit.body)
            if (hit && typeof hit.at === 'number' && Number(hit.mark ?? 0) < mark && !quick) refresh = true
          } catch { /* an unreadable saved balance is simply read again */ }
        }
        const balPath = (id: string | number) => `/wallets/${id}/balance${refresh ? '?refresh=true' : ''}`
        type Bal = { totalUsdc?: number; arcUsdc?: number; arcEurc?: number; solanaSplUsdc?: number; pendingBridgeUsdc?: number; nairaVaBalanceNgn?: number; onchainUsdc?: number; fiatBalances?: unknown; totalUsd?: number; totalNgn?: number; usdToNgnRate?: number; baseUsdc?: number; gatewayUsdc?: number; fiatHoldingUsd?: number; byAccount?: unknown; linkedIdentity?: boolean }
        // The independent reads go out together, not one after the other: this balance is read often, and each Proxim call takes a moment.
        const linkedWallet = String(uid) !== String(gid)
        const accountsRead = (async () => {
          const lkb = await loadLinkedFor(address, kind)
          // Each account can also hold its own balance (for example the naira account): read those too, from the owner's accounts or this wallet's own.
          if (lkb?.ownerUserId) return normaliseLinked(await get<Record<string, unknown>>('/accounts/me').catch(() => null))
          const [naira, global] = await Promise.all([
            get<Record<string, unknown>>(`/naira/virtual-account/${uid}`).catch(() => null),
            get<{ accounts?: unknown[] }>(`/global/accounts/${uid}`).catch(() => null),
          ])
          return normaliseLinked({ naira, global: global?.accounts ?? [] })
        })()
        // The owner's own account lists personal and company rows together: each row names its account, and the read asks for this account's rows only.
        const ownerShared = kind === 'personal' && (c.owner === true || linkedWallet)
        const historyRead = quick ? Promise.resolve(null) : get<unknown>(`/wallets/${gid}/transactions?limit=100${ownerShared ? '&accountType=personal' : ''}`).catch(() => null)
        // The dedicated naira account's own history: its deposits are not always in the unified one.
        const vaHistoryRead = quick || kind === 'business' ? Promise.resolve(null) : get<unknown>(`/naira/virtual-account/${uid}/transactions?limit=100&size=100`).catch(() => null)
        // The company's accounts on the owner's own account are asked for together with everything else, not after it.
        const ownerBizRead = ownerId0 !== null
          ? Promise.all([get<Bal>(`/wallets/${ownerId0}/balance?accountType=business`).catch(() => null), get<Record<string, unknown>>('/accounts/me').then(normaliseLinked).catch(() => null)])
          : Promise.resolve(null)
        const [r, own, accRead, ownerBiz] = await Promise.all([
          readBalanceWithRetry(balPath(gid)),
          // A wallet that also has its own Proxim account (set up before it was linked to the business account) can hold money there too, for example
          // a deposit sent to the naira account number it was given. Those are two separate balances, so both count.
          linkedWallet ? get<Bal>(balPath(uid)).catch(() => null) : Promise.resolve(null),
          accountsRead,
          ownerBizRead,
        ])
        // Proxim's newer balance reply names the on-chain dollars `onchainUsdc` (older replies say `arcUsdc` and `totalUsdc`). Read either, so a
        // change of spelling never turns a real balance into $0.
        const known = (v: unknown) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))
        if (!known(r.arcUsdc) && known(r.onchainUsdc)) r.arcUsdc = Number(r.onchainUsdc)
        if (!known(r.totalUsdc) && known(r.onchainUsdc)) r.totalUsdc = Number(r.onchainUsdc)
        // A reply with no dollar figure at all is not a balance of zero. Say it could not be read, and show Proxim's field names (never values) in the log.
        if (!known(r.arcUsdc) && !known(r.totalUsdc)) {
          console.warn(`[proxim-customer] balance reply has no dollar figure; fields: ${Object.keys(r).join(',').slice(0, 200)}`)
          return fail(res, 502, 'bad_partner_reply', 'Your balance could not be read right now. Please try again.')
        }
        if (own && !known(own.arcUsdc) && known(own.onchainUsdc)) own.arcUsdc = Number(own.onchainUsdc)
        if (own && !known(own.totalUsdc) && known(own.onchainUsdc)) own.totalUsdc = Number(own.onchainUsdc)
        let acc = accRead
        // The owner's own Proxim account holds the person's personal money and the company's side by side. Personal shows only what is tagged
        // personal; the company's part is shown in the business workspace instead, so one account's money never appears under the other's name.
        const ownerLinkedPersonal = kind === 'personal' && (c.owner === true || linkedWallet)
        const bizTagged = new Set<string>()
        if (ownerLinkedPersonal) {
          r.fiatBalances = scopePockets(r.fiatBalances, 'personal')
          const mine = isObj(r.byAccount) && isObj(r.byAccount.personal) ? r.byAccount.personal : null
          if (mine && known(mine.arcUsdc)) { r.arcUsdc = Number(mine.arcUsdc); r.totalUsdc = known(mine.onchainUsdc) ? Number(mine.onchainUsdc) : Number(mine.arcUsdc) }
          if (acc) { for (const a of acc.global) if (acctIsBusiness(a)) bizTagged.add(String(a.currency)); acc.global = acc.global.filter(a => !acctIsBusiness(a)) }
        }
        if (own) for (const k of ['totalUsdc', 'arcUsdc', 'arcEurc', 'solanaSplUsdc', 'pendingBridgeUsdc'] as const) r[k] = Number(r[k] ?? 0) + Number(own[k] ?? 0)
        // The company's bank accounts sit on the owner's own Proxim account. The business workspace reads them from there, business-tagged only.
        const ownerBizId = ownerId0
        const ownerCodes = new Set<string>()
        if (ownerBizId !== null) {
          const [ob, oa] = ownerBiz ?? [null, null]
          const ownCodes = new Set((acc?.global ?? []).map(a => String(a.currency)))
          const bizAccts = (oa?.global ?? []).filter(a => acctIsBusiness(a) && !ownCodes.has(String(a.currency)))
          for (const a of bizAccts) ownerCodes.add(String(a.currency))
          if (bizAccts.length) acc = { at: Date.now(), ...(acc?.naira ? { naira: acc.naira } : {}), global: [...(acc?.global ?? []), ...bizAccts] }
          if (ob) {
            const bizPockets = scopePockets(ob.fiatBalances, 'business')
            r.fiatBalances = [...(Array.isArray(r.fiatBalances) ? r.fiatBalances : []), ...(Array.isArray(bizPockets) ? bizPockets : [])]
            // The company's on-chain dollars. Proxim's reply for this account may name them in its `byAccount.business` block, or (when asked for the business part only)
            // in its own top-level figures, in either spelling. If neither is there, the whole account is read once for its business block. A reply that names no
            // dollars is never read as zero.
            const num = (v: unknown) => (known(v) ? Number(v) : null)
            const obAny = ob as unknown as Record<string, unknown>
            const bizBlock = (x: Record<string, unknown>) => (isObj(x.byAccount) && isObj(x.byAccount.business) ? x.byAccount.business : null)
            const usdcOf = (x: Record<string, unknown> | null) => (x ? num(x.arcUsdc) ?? num(x.onchainUsdc) : null)
            let bizUsdc = usdcOf(bizBlock(obAny))
            if (bizUsdc === null && String(obAny.accountType ?? '').toLowerCase() === 'business') bizUsdc = usdcOf(obAny)
            if (bizUsdc === null) { const whole = await get<Record<string, unknown>>(`/wallets/${ownerBizId}/balance`).catch(() => null); bizUsdc = usdcOf(whole ? bizBlock(whole) : null) }
            if (bizUsdc !== null && bizUsdc > 0) { r.arcUsdc = Number(r.arcUsdc ?? 0) + bizUsdc; r.totalUsdc = Number(r.totalUsdc ?? 0) + bizUsdc }
          }
        }
        const byCurrency: Record<string, number> = {}
        for (const a of acc?.global ?? []) { const code = String(a.currency); if (typeof a.balance === 'number' && byCurrency[code] === undefined) byCurrency[code] = a.balance }
        // What each active account really holds comes from its statement for this month (Proxim lists amounts in the smallest unit, so 490000
        // is 4,900.00). The statement carries any earlier balance forward, so its closing figure is the balance now.
        // Only accounts Proxim lists as active right now are asked for a statement (never a closed, pending or never-opened currency).
        const codes = quick ? [] : statementCurrencies(acc?.global).slice(0, 10)
        const today = new Date()
        type StTx = { transaction_id?: string; date?: string; type?: string; description?: string; counterparty?: Record<string, unknown>; amount?: number; fee?: number; status?: string }
        const transactions: Array<{ id: string; code: string; at: string; kind: 'credit' | 'debit'; amount: number; fee: number; status: string; note: string; from: string }> = []
        await Promise.all(codes.map(async code => {
          // A company account that lives on the owner's own Proxim account is read from there.
          const sid = ownerBizId !== null && ownerCodes.has(code) ? ownerBizId : gid
          const st = await get<{ statement?: { balances?: { closing_balance?: number }; transactions?: StTx[] } }>(`/global/accounts/${sid}/statements?currency=${code}&year=${today.getUTCFullYear()}&month=${today.getUTCMonth() + 1}`).catch(() => null)
          const v = Number(st?.statement?.balances?.closing_balance)
          if (st && Number.isFinite(v)) byCurrency[code] = v / 100
          // The same statement lists every deposit and payment, shown in History and the Financial overview.
          const rowsOf = (list: StTx[]) => {
            for (const t of list) {
              const at = typeof t.date === 'string' ? t.date : ''
              const cp = isObj(t.counterparty) ? t.counterparty : {}
              const from = ['name', 'account_name', 'account_holder', 'sender_name', 'full_name', 'holder_name', 'bank_name'].map(k => cp[k]).find((x): x is string => typeof x === 'string' && x.trim().length > 0) ?? ''
              if (!at || !Number.isFinite(Number(t.amount))) continue
              transactions.push({ id: String(t.transaction_id ?? `${code}_${at}`), code, at, kind: String(t.type).toLowerCase() === 'debit' ? 'debit' : 'credit', amount: Number(t.amount) / 100, fee: Number(t.fee ?? 0) / 100, status: String(t.status ?? 'completed').toLowerCase(), note: typeof t.description === 'string' ? t.description.slice(0, 80) : '', from: from.slice(0, 60) })
            }
          }
          rowsOf(st?.statement?.transactions ?? [])
          // Earlier months: older deposits stay in History. A finished month never changes, so it is kept for a month and Proxim is asked only once.
          for (let back = 1; back <= STATEMENT_MONTHS_BACK; back++) {
            const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1))
            const ck = `proxim:stmt:${proximEnvironment()}:${sid}:${code}:${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`
            let past: StTx[] | null = null
            const kept = await kv.get<unknown>(ck).catch(() => null)
            if (kept) { try { past = (typeof kept === 'string' ? JSON.parse(kept) : kept) as StTx[] } catch { past = null } }
            if (!past) {
              const old = await get<{ statement?: { transactions?: StTx[] } }>(`/global/accounts/${sid}/statements?currency=${code}&year=${d.getUTCFullYear()}&month=${d.getUTCMonth() + 1}`).catch(() => null)
              // Only a real answer is kept; a failed read is asked again next time.
              if (old?.statement) { past = old.statement.transactions ?? []; await kv.set(ck, JSON.stringify(past), { ex: 60 * 60 * 24 * 30 }).catch(() => undefined) }
            }
            rowsOf(past ?? [])
          }
        }))
        // Proxim's own history covers what statements do not (the dedicated naira account's deposits, payouts, card spend). Rows already read from a statement are not repeated.
        const unified = readWalletTransactions(await historyRead)
        const have = new Set(transactions.map(t => t.id))
        // Personal leaves out rows of a currency only the company's accounts use; business adds the company's own rows from the owner's account.
        for (const t of unified) if (!have.has(t.id) && t.scope !== (kind === 'personal' ? 'business' : 'personal') && !(bizTagged.has(t.code) && !codes.includes(t.code))) transactions.push(t)
        if (!quick && ownerBizId !== null && ownerCodes.size) {
          // Only rows Proxim tags as the company's. Naira rows are the person's own naira account, so an untagged one never lands in business.
          for (const t of readWalletTransactions(await get<unknown>(`/wallets/${ownerBizId}/transactions?limit=100&accountType=business`).catch(() => null))) if ((t.scope === 'business' || (!t.scope && ownerCodes.has(t.code) && t.code !== 'NGN')) && !have.has(t.id)) { transactions.push(t); have.add(t.id) }
        }
        // The same deposit can arrive under two ids, so a row with the same currency, direction, amount and minute is not added twice.
        const sig = (t: { code: string; kind: string; amount: number; at: string }) => `${t.code}|${t.kind}|${t.amount.toFixed(2)}|${new Date(t.at).toISOString().slice(0, 16)}`
        const seenSig = new Set(transactions.map(sig)), seenId = new Set(transactions.map(t => t.id))
        for (const t of readNairaVaTransactions(await vaHistoryRead)) { if (seenId.has(t.id) || seenSig.has(sig(t))) continue; transactions.push(t); seenId.add(t.id); seenSig.add(sig(t)) }
        transactions.sort((a, b) => b.at.localeCompare(a.at))
        // The dedicated naira account's own figure is used only when no statement gave one, so one account is never counted twice.
        // The Naira screen shows the dedicated naira account's number, so its balance is that account's own figure. A global NGN account (a different
        // account) is only used when there is no dedicated naira account.
        if (acc?.naira?.accountNumber && typeof acc.naira.balanceNgn === 'number') byCurrency.NGN = acc.naira.balanceNgn
        else if (byCurrency.NGN === undefined && typeof acc?.naira?.balanceNgn === 'number') byCurrency.NGN = acc.naira.balanceNgn
        // What each currency holds comes first from Proxim's own balance reply (`fiatBalances`), the same figure Proxim's own app shows for held money.
        // It is the authoritative held balance, so it wins over the account reads and statements above, which only fill what it does not list.
        // The two can disagree if an account read is stale: that is logged by currency name only, never by amount.
        const fiatPockets = readFiatPockets(r.fiatBalances)
        const fiatHeld = readFiatBalances(r.fiatBalances)
        for (const [code, v] of Object.entries(fiatHeld)) {
          if (byCurrency[code] !== undefined && Math.abs(byCurrency[code] - v) > 0.01) console.warn(`[proxim-customer] held ${code} differs between Proxim's balance and the account read; using Proxim's balance`)
          byCurrency[code] = v
        }
        // The naira held in the dedicated naira account is `nairaVaBalanceNgn`. Proxim's pockets can list a naira pocket of zero (for example a global naira account)
        // beside it, and a zero must never hide naira that is held: the larger of the two is the figure shown, and it counts in the held total.
        const vaNgn = known(r.nairaVaBalanceNgn) && Number(r.nairaVaBalanceNgn) >= 0 ? Number(r.nairaVaBalanceNgn) : undefined
        // The dedicated naira account (a naira-rail pocket, also reported as `nairaVaBalanceNgn`) counts once; a global naira account is a different account and adds to it.
        const hasNgnPocket = fiatPockets.some(p => p.currency === 'NGN')
        if (hasNgnPocket || vaNgn !== undefined) {
          const ngn = ngnHeld(fiatPockets, vaNgn)
          if (hasNgnPocket || ngn > (byCurrency.NGN ?? -1)) byCurrency.NGN = ngn
          if (ngn > (fiatHeld.NGN ?? 0)) fiatHeld.NGN = ngn
        }
        // Money held in the wallet's OWN Proxim account (when it is linked to the business account) is added: its held currencies and its naira account.
        if (own) {
          const ownHeld = readFiatBalances(own.fiatBalances)
          const ownVa = known(own.nairaVaBalanceNgn) && Number(own.nairaVaBalanceNgn) >= 0 ? Number(own.nairaVaBalanceNgn) : 0
          ownHeld.NGN = Math.max(ownHeld.NGN ?? 0, ownVa)
          for (const [code, v] of Object.entries(ownHeld)) {
            if (!(v > 0)) continue
            byCurrency[code] = Math.round(((byCurrency[code] ?? 0) + v) * 1e8) / 1e8
            fiatHeld[code] = Math.round(((fiatHeld[code] ?? 0) + v) * 1e8) / 1e8
          }
        }
        // arcUsdc is the USDC that is on Arc now, which is what a payout, a card or a withdrawal can spend. Money still on Solana or on its way over
        // is reported apart so it is shown as arriving and never counted as spendable. If Proxim sent no Arc figure it is the total minus those two.
        const solana = Number(r.solanaSplUsdc ?? 0); const pending = Number(r.pendingBridgeUsdc ?? 0)
        const usdc = Number.isFinite(Number(r.arcUsdc)) && r.arcUsdc !== undefined ? Number(r.arcUsdc) : Math.max(0, Number(r.totalUsdc ?? 0) - solana - pending)
        // One unified portfolio, as Proxim reports it: totals, the on-chain coins, held fiat and every pocket. Fields Proxim does not send are left out, never made up.
        const n = (v: unknown) => (known(v) ? Number(v) : undefined)
        const portfolio = {
          totalUsd: n(r.totalUsd), totalNgn: n(r.totalNgn), usdToNgnRate: n(r.usdToNgnRate),
          onchain: { total: n(r.onchainUsdc) ?? n(r.totalUsdc), arcUsdc: usdc, baseUsdc: n(r.baseUsdc), gatewayUsdc: n(r.gatewayUsdc), solanaSplUsdc: n(r.solanaSplUsdc) },
          fiatHoldingUsd: n(r.fiatHoldingUsd), nairaVaBalanceNgn: n(r.nairaVaBalanceNgn), fiatBalances: fiatPockets, byAccount: plain(r.byAccount),
          // Held money Proxim is converting to USDC right now (and any that waits for the person's answer to a compliance request).
          pendingFiatToOnchainUsd: n(r.pendingFiatToOnchainUsd), pendingConversions: readPendingConversions(r.pendingConversions),
        }
        // An account read only through an email link (`scope: accounts_read`) can show balances but never be debited.
        const readOnly = r.linkedIdentity === true
        if (readOnly) await kv.set(roKey(uid), '1', { ex: 60 * 60 }).catch(() => undefined); else await kv.del(roKey(uid)).catch(() => undefined)
        const body = { success: true, portfolio, readOnly, arcUsdc: usdc, totalUsdc: Math.max(Number(r.totalUsdc ?? 0), usdc + solana + pending), eurc: Number(r.arcEurc ?? 0), solanaUsdc: Number(r.solanaSplUsdc ?? 0), pendingBridgeUsdc: Number(r.pendingBridgeUsdc ?? 0), byCurrency, fiatHeld, canWithdrawNgn: accountWithdrawEnabled(), transactions: transactions.slice(0, 100) }
        if (!quick) await kv.set(cacheKey, JSON.stringify({ at: Date.now(), mark, body }), { ex: 120 }).catch(() => undefined)
        return res.status(200).json(body)
      }

      // A read-only report of where this person's naira is, for their own screen: each place naira can be held, and what it says. It moves nothing.
      case 'naira-check': {
        if (!(await allow(`nck:${gid}`, 20, 600))) return fail(res, 429, 'rate_limited', 'Please wait a moment and try again.')
        const linkedWallet = String(uid) !== String(gid)
        const mask = (v: unknown) => (typeof v === 'string' && v.length > 4 ? `••••${v.slice(-4)}` : '')
        const pocketsOf = (raw: unknown) => (Array.isArray(raw) ? raw : []).filter(e => isObj(e) && String(e.currency ?? '').toUpperCase() === 'NGN').map(e => plain(e))
        const [bal, ownBal, va, glob, hist] = await Promise.all([
          get<Record<string, unknown>>(`/wallets/${gid}/balance`).then(r => ({ ok: true as const, r }), e => ({ ok: false as const, e: e instanceof ProximError ? `${e.status} ${e.code ?? ''}`.trim() : 'failed' })),
          linkedWallet ? get<Record<string, unknown>>(`/wallets/${uid}/balance`).catch(() => null) : Promise.resolve(null),
          get<Record<string, unknown>>(`/naira/virtual-account/${uid}`).catch(() => null),
          get<{ accounts?: unknown[] }>(`/global/accounts/${uid}`).catch(() => null),
          get<unknown>(`/naira/virtual-account/${uid}/transactions?limit=5`).catch(() => null),
        ])
        const num = (v: unknown) => (known2(v) ? Number(v) : null)
        const known2 = (v: unknown) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))
        const acct = va && (isObj(va.virtualAccount) ? va.virtualAccount : isObj(va.account) ? va.account : va)
        const glist = (glob?.accounts ?? []).filter(isObj).filter(a => String(a.currency ?? '').toUpperCase() === 'NGN')
        const rows = readWalletTransactions(hist).filter(t => t.code === 'NGN').slice(0, 5)
        return res.status(200).json({
          success: true,
          report: {
            sameAccount: !linkedWallet,
            balanceRead: bal.ok ? 'ok' : `failed (${bal.e})`,
            balance: bal.ok ? {
              nairaVaBalanceNgn: num(bal.r.nairaVaBalanceNgn), totalNgn: num(bal.r.totalNgn), totalUsd: num(bal.r.totalUsd), onchainUsdc: num(bal.r.onchainUsdc ?? bal.r.arcUsdc),
              ngnPockets: pocketsOf(bal.r.fiatBalances), pocketCount: Array.isArray(bal.r.fiatBalances) ? bal.r.fiatBalances.length : null, fields: Object.keys(bal.r).slice(0, 30),
              byAccount: plain(bal.r.byAccount),
            } : null,
            ownAccount: ownBal ? { nairaVaBalanceNgn: num(ownBal.nairaVaBalanceNgn), ngnPockets: pocketsOf(ownBal.fiatBalances) } : null,
            nairaAccount: acct && isObj(acct) ? { exists: typeof acct.accountNumber === 'string', number: mask(acct.accountNumber), bank: typeof acct.bankName === 'string' ? acct.bankName.slice(0, 40) : '', balanceNgn: num(acct.balanceNgn ?? acct.balance), status: typeof acct.status === 'string' ? acct.status.slice(0, 30) : '' } : null,
            globalNgnAccounts: glist.map(a => ({ number: mask(a.accountNumber ?? a.account_number), status: typeof a.status === 'string' ? a.status.slice(0, 30) : '', balance: num(a.balance) })),
            recentNairaHistory: rows.map(t => ({ at: t.at.slice(0, 16), kind: t.kind, amount: t.amount, status: t.status })),
          },
        })
      }

      // naira: identity (BVN / NIN) and the dedicated account
      case 'naira-status': {
        // A company has no BVN or NIN: its naira account comes from the global route once its business check is approved.
        if (kind === 'business') return res.status(200).json({ success: true, verified: false, kycStatus: 'none', hasVirtualAccount: false })
        let st: Record<string, unknown>
        if (c.owner) {
          // The owner's own account: Proxim's record of the business (naira check or approved business verification) decides.
          const [fromStatus, comp] = await Promise.all([get<Record<string, unknown>>(`/naira/kyc/status/${uid}`).catch(() => ({} as Record<string, unknown>)), ownerCompliance()])
          st = comp.naira || comp.business ? { ...fromStatus, verified: true, kycStatus: 'verified' } : fromStatus
        } else st = await get<Record<string, unknown>>(`/naira/kyc/status/${uid}`)
        const va = isObj(st.virtualAccount) ? st.virtualAccount : null
        // The status says an account exists but not its number: read it from the account endpoint.
        if ((st.hasVirtualAccount === true || va) && !(va && typeof va.accountNumber === 'string')) {
          const full = await get<Record<string, unknown>>(`/naira/virtual-account/${uid}`).catch(() => null)
          const found = full && (isObj(full.virtualAccount) ? full.virtualAccount : isObj(full.account) ? full.account : full)
          if (found && typeof (found as Record<string, unknown>).accountNumber === 'string') { noteStatus(address, kind, { ...st, verified: true }); return res.status(200).json({ ...st, virtualAccount: { ...(va ?? {}), ...found } }) }
        }
        // Someone already verified on Proxim and linked by email code: show their account number, read-only.
        const lk = await loadLinkedFor(address, kind)
        if (lk?.naira && !(va && typeof va.accountNumber === 'string')) { noteStatus(address, kind, { verified: true }); return res.status(200).json({ ...st, verified: true, kycStatus: 'verified', hasVirtualAccount: true, virtualAccount: lk.naira }) }
        const hasNumber = !!(va && typeof va.accountNumber === 'string')
        const nairaVerified = st.verified === true || /^(verified|approved|completed)$/i.test(String(st.kycStatus ?? ''))
        // A person whose BVN or NIN check passed and who has no account number yet gets the dedicated naira account made right now (Proxim issues it once and returns
        // the same one after), so it is there without a further tap. Tried a few times an hour at most; a failure leaves the "Get my account number" button as before.
        // The other naira account (the global NGN one, opened with the full photo-ID check) is a separate account from a separate provider and is opened on its own.
        // Asked once: if the bank cannot issue it, that is remembered and nothing asks again by itself. The person sees a note and a "Check again" button (after 30 minutes).
        // A person who already has the global NGN account keeps it: one naira account per person.
        const ownNaira = !hasNumber && kind === 'personal' && !c.owner && String(uid) === String(gid)
        const globalNgn = ownNaira ? await hasGlobalNgn(uid) : null
        const canIssue = ownNaira && nairaVerified && globalNgn === false
        if (canIssue && !(await provState('va', uid)) && (await allow(`vaauto:${uid}`, 4, 3600))) {
          const made = await issueNairaAccount(uid).catch(() => null)
          if (made) { await clearProv('va', uid); noteStatus(address, kind, { verified: true }); return res.status(200).json({ ...st, verified: true, kycStatus: 'verified', hasVirtualAccount: true, virtualAccount: { ...(va ?? {}), ...made } }) }
          await setProv('va', uid, ['NGN'])
        }
        noteStatus(address, kind, st)
        const vaPending = canIssue ? await provState('va', uid) : null
        // `globalNgn` tells the screens the person already has a naira account number from the full identity check, so they hide the offer of a second one.
        return res.status(200).json({ ...st, ...(globalNgn === true ? { globalNgn: true } : {}), ...(vaPending ? { provisioning: { currencies: ['NGN'], nextAt: vaPending.nextAt } } : {}) })
      }
      case 'naira-kyc-start': {
        const idType = str(b.idType, 3).toUpperCase(), idNumber = str(b.idNumber, 11)
        if (!['BVN', 'NIN'].includes(idType) || !/^\d{11}$/.test(idNumber)) return fail(res, 400, 'bad_request', 'Enter your 11-digit BVN or NIN.')
        // A fresh bucket name (nk2): attempts that failed because of a wallet problem on our side no longer count against the person.
        if (!(await allow(`nk2:${uid}`, 30, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again in a few minutes.')
        try { const started = await post('/naira/kyc/start', { userId: uid, idType, idNumber }); noteStatus(address, kind, { status: 'pending' }); return res.status(200).json(started) } catch (e) { await refund(`nk2:${uid}`, e); throw e }
      }
      case 'naira-kyc-otp': {
        const otp = str(b.otp, 8), sessionId = str(b.sessionId, 128)
        if (!/^\d{4,8}$/.test(otp)) return fail(res, 400, 'bad_request', 'Enter the code you received.')
        if (!(await allow(`no:${uid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const checked = await post<Record<string, unknown>>('/naira/kyc/verify-otp', { userId: uid, otp, ...(ID.test(sessionId) ? { sessionId } : {}) }); noteStatus(address, kind, checked.verified === true || checked.success === true ? { verified: true } : { status: 'pending' }); return res.status(200).json(checked)
      }
      case 'naira-kyc-resend': return res.status(200).json(await post('/naira/kyc/resend-otp', { userId: uid }))
      case 'naira-account': {
        // Issuing the account is idempotent per person on Proxim's side, so each try gets its own request key: a fixed key would replay
        // an earlier failure forever. Right after the BVN check Proxim's bank partner can need a moment to know the customer, so retry briefly.
        // The bank was asked a moment ago and could not issue it: it is not asked again until the wait is over ("Check again" after 30 minutes).
        const vaWait = await provState('va', uid)
        if (vaWait && Date.now() < vaWait.nextAt) return res.status(429).json({ success: false, code: 'too_soon', error: 'The bank was asked a moment ago. Please check again later.', nextAt: vaWait.nextAt, waitSeconds: Math.ceil((vaWait.nextAt - Date.now()) / 1000) })
        // One naira account per person: someone who already has the global NGN account keeps it (it is listed under Accounts).
        const globalNgn = await hasGlobalNgn(uid)
        if (globalNgn === true) return res.status(409).json({ success: false, code: 'naira_account_exists', error: 'You already have a naira account number from your full identity check. Open Accounts to see it.' })
        if (globalNgn === null) return fail(res, 503, 'naira_check_failed', 'We could not check your accounts just now. Please try again in a moment.')
        const nairaWatch: AcctWatchCtx = { address, kind, currency: 'NGN', userId: uid, businessName: c.businessName, route: 'naira', ownerAccount: c.owner === true }
        let last: unknown
        for (let i = 0; i < 2; i++) {
          try { const made = await post('/naira/virtual-account', { userId: uid }, `va_nan_${uid}_${crypto.randomUUID()}`.replace(/[^A-Za-z0-9._:-]/g, '_')); await clearProv('va', uid); await tell(watchAccountOpened(nairaWatch, made)); return res.status(200).json(made) } catch (e) {
            last = e
            if (!(e instanceof ProximError) || e.status !== 404 || !/customer not found/i.test(e.message) || i === 1) break
            await new Promise(r => setTimeout(r, 1000))
          }
        }
        // The naira partner does not know this customer. A person with an approved global identity check can get their NGN account through
        // the global route instead (Proxim lists NGN there). It is only tried when no naira account could be made, so nobody gets two.
        if (last instanceof ProximError && last.status === 404 && /customer not found/i.test(last.message)) {
          try {
            const kyc = await get<{ status?: string }>(`/global/kyc/${uid}`)
            if (/approved|verified|active/i.test(String(kyc.status ?? ''))) {
              // Proxim says never to give one person two NGN accounts: if one already exists, return it instead of opening another.
              const have = await get<{ accounts?: Array<{ currency?: unknown }> }>(`/global/accounts/${uid}`).catch(() => ({ accounts: [] as Array<{ currency?: unknown }> }))
              if ((have.accounts ?? []).some(a => String(a.currency).toUpperCase() === 'NGN')) return res.status(200).json({ success: true, accounts: have.accounts })
              const viaGlobal = await post('/global/accounts', { userId: uid, currency: 'NGN' })
              await tell(watchAccountOpened({ ...nairaWatch, route: 'global' }, viaGlobal))
              return res.status(200).json(viaGlobal)
            }
          } catch { /* fall through to the original message */ }
          // Still no account: say so plainly. The other currencies do not depend on this.
          console.warn(`[proxim-customer] naira account not created: ${(last as ProximError).message.slice(0, 200)}`)
          await tell(watchAccountFailed(nairaWatch, last))
          const waitFor = await setProv('va', uid, ['NGN'])
          return res.status(503).json({ success: false, code: 'naira_account_pending', nextAt: waitFor.nextAt, error: 'Your naira account number is not ready yet. Our bank partner is still setting it up. Your other currency accounts are not affected. Please try again later.' })
        }
        await tell(watchAccountFailed(nairaWatch, last))
        throw last
      }

      // global accounts (USD, GBP, EUR, CAD, AED): need the person's own Global KYC
      case 'global-status': {
        const [kyc, accounts] = await Promise.all([
          // A business is checked as a company (KYB), a person as an individual (KYC). Both are read into the same shape.
          get(kind === 'business' ? `/global/kyb/${uid}` : `/global/kyc/${uid}`).catch((e: unknown) => ({ success: false, status: 'none', unavailable: true, error: e instanceof ProximError ? e.code : 'error' })),
          get<{ accounts?: unknown[] }>(`/global/accounts/${uid}`).catch(() => ({ accounts: [] })),
        ])
        // A lookup that failed is not the same as "never verified": the screen is told so it does not say "Not verified" about someone who is.
        const kycDown = isObj(kyc) && (kyc as { unavailable?: unknown }).unavailable === true
        let norm = normaliseKyc(kyc)
        if (c.owner && (await ownerCompliance()).business) norm = { ...norm, status: 'approved' }
        // Proxim's own list is read the same tolerant way, so deposit details under another name or nested are still shown.
        let list = ((accounts as { accounts?: unknown[] }).accounts ?? []).map((a, i) => {
          if (!isObj(a)) return a
          const n = readGlobalAccount(a, i)
          const found = Object.fromEntries(Object.entries(n).filter(([k, v]) => v !== undefined && v !== '' && !(k === 'currency' && !v) && !(k === 'id' && String(v).startsWith('linked_'))))
          return { ...a, ...found }
        })
        const lk = await loadLinkedFor(address, kind)
        // The owner's own account holds personal and company accounts together. Personal lists only the personal ones.
        const ownerShared = kind === 'personal' && (c.owner === true || !!lk?.ownerUserId)
        if (ownerShared) list = list.filter(a => !acctIsBusiness(a))
        if (lk && (lk.global.length || typeof lk.ownerUserId === 'number')) {
          // Linked accounts count as verified and are added to the list, without repeating a currency Proxim already gave.
          const have = new Set(list.map(a => String((a as { currency?: unknown }).currency ?? '').toUpperCase()))
          list = [...list, ...lk.global.filter(a => !have.has(String(a.currency)) && !(ownerShared && acctIsBusiness(a)))]
          // A linked, verified Proxim profile with accounts (or the owner's own account) counts as verified, whatever a half-sent check on this wallet says. Only a refusal stays.
          if (!/^(approved|verified|active|reject|declin|fail)/i.test(String(norm.status)) && (lk.global.length > 0 || typeof lk.ownerUserId === 'number')) norm = { ...norm, status: 'approved' }
        }
        // The verified owner's business workspace needs no second company check: Proxim already approved the owner's own business account.
        // It lists the company's accounts from that account.
        if (kind === 'business' && (await ownerLedgerId(address)) !== null) {
          const [oa, comp] = await Promise.all([get<Record<string, unknown>>('/accounts/me').then(normaliseLinked).catch(() => null), ownerCompliance()])
          const have = new Set(list.map(a => String((a as { currency?: unknown }).currency ?? '').toUpperCase()))
          const biz = (oa?.global ?? []).filter(a => acctIsBusiness(a) && !have.has(String(a.currency)))
          if (biz.length) list = [...list, ...biz]
          if ((biz.length || comp.business) && !/^(approved|verified|active)$/i.test(String(norm.status))) norm = { ...norm, status: 'approved' }
        }
        // An approved person gets every African account without tapping for each one (they are free). Their own account only: never a linked or owner account.
        // Each is asked for once; one the bank could not issue is reported as pending, with when the person may check again.
        let provisioning: { currencies: string[]; nextAt: number } | undefined
        if (kind === 'personal' && !ownerShared && !c.owner && !kycDown && /^(approved|verified|active)$/i.test(String(norm.status)) && !(await readOnlyAccount(uid))) {
          const have = new Set(list.map(a => String((a as { currency?: unknown }).currency ?? '').toUpperCase()))
          const out = await openAfricanAccounts(uid, have, kind)
          if (out.opened.length) {
            const again = await get<{ accounts?: unknown[] }>(`/global/accounts/${uid}`).catch(() => null)
            if (again?.accounts) list = again.accounts.map((a, i) => { if (!isObj(a)) return a; const n = readGlobalAccount(a, i); const found = Object.fromEntries(Object.entries(n).filter(([k, v]) => v !== undefined && v !== '' && !(k === 'currency' && !v) && !(k === 'id' && String(v).startsWith('linked_')))); return { ...a, ...found } })
          }
          const stillMissing = out.pending?.currencies.filter(cur => accountCurrencyOpen(cur, kind) && !list.some(a => String((a as { currency?: unknown }).currency ?? '').toUpperCase() === cur)) ?? []
          if (out.pending && stillMissing.length) provisioning = { currencies: stillMissing, nextAt: out.pending.nextAt }
        }
        // Keep the admin's list of who is verified up to date whenever a person opens their identity status.
        if (kind === 'personal') { const st = normStatus(norm.status); if (st !== 'none') await saveContact(address, { status: st }).catch(() => undefined) }
        // Accounts the person closed are not listed. The partner keeps them, but Nαn no longer shows or charges them.
        const closedNow = new Set((await subsFor(kv as unknown as SubKv, uid, kind, ['USD', 'GBP', 'EUR', 'CAD', 'AED', 'KES', 'GHS', 'TZS', 'MXN', 'NGN'])).filter(x => x.status === 'closed').map(x => x.currency))
        if (closedNow.size) list = list.filter(a => !closedNow.has(String((a as { currency?: unknown }).currency ?? '').toUpperCase()))
        const acctFees = await acctFeeInfo(kv, c, uid, address, kind).catch(() => null)
        return res.status(200).json({ success: true, kyc: norm, accounts: list, ...(provisioning ? { provisioning } : {}), ...(acctFees ? { acctFees } : {}), ...(kycDown && /^(none|)$/.test(String(norm.status)) && list.length === 0 ? { kycUnavailable: true } : {}) })
      }
      case 'african-accounts-retry': {
        // The "Check again" button: asks the bank once more for the African accounts it could not issue, no sooner than 30 minutes after the last ask.
        if (kind !== 'personal' || c.owner || String(uid) !== String(gid) || (await readOnlyAccount(uid))) return fail(res, 400, 'bad_request', 'This account cannot open these accounts.')
        const waiting = await provState('afr', uid)
        if (waiting && Date.now() < waiting.nextAt) return res.status(429).json({ success: false, code: 'too_soon', error: 'The bank was asked a moment ago. Please check again later.', nextAt: waiting.nextAt, waitSeconds: Math.ceil((waiting.nextAt - Date.now()) / 1000) })
        const kyc = normaliseKyc(await get(`/global/kyc/${uid}`).catch(() => ({})))
        if (!/^(approved|verified|active)$/i.test(String(kyc.status))) return fail(res, 400, 'not_verified', 'Your identity check must be approved first.')
        const have = new Set((((await get<{ accounts?: unknown[] }>(`/global/accounts/${uid}`).catch(() => ({ accounts: [] }))).accounts ?? []) as unknown[]).map(a => String((isObj(a) ? a.currency : '') ?? '').toUpperCase()))
        const out = await openAfricanAccounts(uid, have, kind, true)
        await kv.set(`proxim:changed:${uid}`, String(Date.now()), { ex: 60 * 60 * 24 * 7 }).catch(() => undefined)
        return res.status(200).json({ success: true, opened: out.opened, pending: out.pending ? { currencies: out.pending.currencies, nextAt: out.pending.nextAt } : null })
      }
      case 'global-kyc-submit': {
        const a = (b.address2 && typeof b.address2 === 'object' ? b.address2 : {}) as Record<string, unknown>
        const d = (b.idDocument && typeof b.idDocument === 'object' ? b.idDocument : {}) as Record<string, unknown>
        const countryCode = str(b.countryCode, 2).toUpperCase()
        const bvn = str(b.bvn, 11), nin = str(b.nin, 11), gender = str(b.gender, 1).toLowerCase()
        // Proxim calls a passport "international_passport" for Nigerians.
        const docType = countryCode === 'NG' && str(d.type, 30) === 'passport' ? 'international_passport' : str(d.type, 30)
        const body = {
          userId: uid, countryCode, firstName: str(b.firstName, 60), lastName: str(b.lastName, 60),
          email: str(b.email, 120), phoneNumber: str(b.phoneNumber, 20), dateOfBirth: str(b.dateOfBirth, 10),
          // Empty optional fields are left out: Proxim rejects blank strings as an invalid request body.
          ...(gender === 'm' || gender === 'f' ? { gender } : {}),
          ...(bvn ? { bvn } : {}),
          ...(nin ? { nin } : {}),
          address: { line1: str(a.line1, 120), city: str(a.city, 60), state: str(a.state, 60), ...(str(a.postalCode, 20) ? { postalCode: str(a.postalCode, 20) } : {}) },
          // The ID's expiry date is always sent: some currencies (AED, for one) are refused without it.
          // The issue date is optional (Proxim's example sends it); it is sent only when it is a real date that is not in the future.
          idDocument: { type: docType, number: str(d.number, 40), expiryDate: ymd(d.expiryDate), ...(pastYmd(d.issueDate) ? { issueDate: pastYmd(d.issueDate) } : {}) },
        }
        if (!body.idDocument.expiryDate) return fail(res, 400, 'bad_expiry', 'Enter your ID expiry date (YYYY-MM-DD).')
        if (/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth)) { const cut = new Date(); cut.setUTCFullYear(cut.getUTCFullYear() - 18); if (new Date(`${body.dateOfBirth}T00:00:00Z`) > cut) return fail(res, 400, 'under_age', 'You must be 18 or older to open a bank account.') }
        if (!/^[A-Z]{2}$/.test(body.countryCode) || !body.firstName || !body.lastName || !/^\S+@\S+\.\S+$/.test(body.email) || !body.phoneNumber
          || !/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth) || !body.address.line1 || !body.address.city || !body.address.state || !body.idDocument.type || !body.idDocument.number) {
          return fail(res, 400, 'bad_request', 'Please fill in every field.')
        }
        // Nigerian residents must give both their BVN and their NIN (11 digits each); Proxim refuses the check without them.
        if (body.countryCode === 'NG' && !/^\d{11}$/.test(bvn)) return fail(res, 400, 'bad_bvn', 'Enter your 11-digit BVN.')
        if (body.countryCode === 'NG' && !/^\d{11}$/.test(nin)) return fail(res, 400, 'bad_nin', 'Enter your 11-digit NIN.')
        if (bvn && !/^\d{11}$/.test(bvn)) return fail(res, 400, 'bad_bvn', 'Your BVN must be 11 digits.')
        if (nin && !/^\d{11}$/.test(nin)) return fail(res, 400, 'bad_nin', 'Your NIN must be 11 digits.')
        if (!(await allow(`gk:${uid}`, 5, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const sent = await post('/global/kyc', body)
        // NAN keeps how to reach the person (email, phone, name) and that a check is waiting. Never an ID number, BVN, NIN or date of birth.
        await saveContact(address, { email: body.email, phone: body.phoneNumber, fullName: `${body.firstName} ${body.lastName}`, country: body.countryCode, status: 'pending', source: 'identity', submittedAt: Date.now() }).catch(() => undefined)
        return res.status(200).json(sent)
      }
      // Proxim opens each currency account only when asked, once the person's Global KYC is approved (POST /global/accounts).
      case 'global-account-open': {
        const currency = str(b.currency, 3).toUpperCase()
        // A currency that cannot be opened for now is refused before anything is charged.
        if (!accountCurrencyOpen(currency, kind)) return fail(res, 400, 'currency_unavailable', accountUnavailableText(currency, kind))
        // There are two naira accounts from two different providers: the dedicated one (BVN or NIN only, its own flow on the Nigerian account screen) and the
        // global NGN one a fully verified person (photo ID) gets here with the other currencies. A person gets only one of them (the first route wins), see below.
        if (!['USD', 'GBP', 'EUR', 'CAD', 'AED', 'KES', 'GHS', 'TZS', 'MXN', 'NGN'].includes(currency)) return fail(res, 400, 'bad_request', 'Choose a currency.')
        if (!(await allow(`ga:${uid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        let ngnClaimed = false
        if (currency === 'NGN') {
          const have = await get<{ accounts?: Array<{ currency?: unknown }> }>(`/global/accounts/${uid}`).catch(() => null)
          if ((have?.accounts ?? []).some(a => String(a.currency).toUpperCase() === 'NGN')) return res.status(200).json({ success: true, existing: 'global', accounts: have?.accounts })
          // One naira account per person: someone with the dedicated naira account keeps it, and is not given a second one here.
          if (kind === 'personal') {
            const dedicated = await hasDedicatedNaira(uid)
            if (dedicated === true) return res.status(200).json({ success: true, existing: 'naira' })
            if (dedicated === null) return fail(res, 503, 'naira_check_failed', 'We could not check your accounts just now. Please try again in a moment.')
            if (!(await claimNaira(uid, 'global'))) return fail(res, 409, 'naira_account_pending', 'Your naira account is being made. Please check again in a minute.')
            ngnClaimed = true
          }
        }
        // Opening an account can answer 503 (the partner bank is busy). Proxim rolls a failed account back, so each try is a fresh, safe one.
        const openAccount = async (body: Record<string, unknown>) => {
          try { return await post('/global/accounts', body) } catch (e) {
            if (ngnClaimed) await releaseNaira(uid, 'global')
            if (e instanceof ProximError && e.status === 503) throw new ProximError(503, e.code === PARTNER_RAIL_DOWN ? PARTNER_RAIL_DOWN : 'partner_busy', 'Partner bank temporarily busy, try again shortly.', e.retryAfterSeconds)
            throw e
          }
        }
        // The business owner's wallet opens accounts on the owner's own approved Proxim account, so no second verification is asked.
        // The same goes for the verified owner's business workspace: its accounts are opened on the owner's own business account.
        const ownerBiz = kind === 'business' ? await ownerLedgerId(address) : null
        const ownerBizOk = ownerBiz !== null && (await ownerCompliance()).business
        const linked = await loadLinkedFor(address, kind)
        // A non-naira account costs $2 to open (paid first, in USDC) and $3 a month (agreed now). The naira account and the owner's own accounts pay none.
        // While account fees are off (api/_acct-fee-waiver.ts) nobody pays or agrees to anything to open an account.
        const feesOff = accountFeesOff()
        const exempt = !feeBearing(currency) || c.owner === true || ownerBizOk || typeof linked?.ownerUserId === 'number' || feesOff
        // A person on the waiver list pays no opening fee, but still agrees to and pays the monthly fee.
        const openWaived = !exempt && await isOpenFeeWaived(kv as never, address)
        const feeLabel = (monthlyMicro: number) => `${openWaived ? 'opening fee waived + ' : `$${ACCT_OPEN_FEE_MICRO / 1e6} opening + `}$${(monthlyMicro / 1e6).toFixed(2)}/month`
        let undoFee: () => Promise<void> = async () => undefined
        let agreedMonthlyMicro = 0
        // NAN BOT tells the owner when an account is opened, or when it could not be, with who it is and why (api/_account-watch.ts).
        const watchCtx: AcctWatchCtx = { address, kind, currency, userId: uid, businessName: c.businessName, route: 'global', ownerAccount: exempt && feeBearing(currency) && !feesOff }
        const readOnlyLinked = !!(linked && !linked.ownerUserId && !c.owner)
        if (!exempt) {
          const current = (await monthlyFeeMicro(currency)).micro
          if (b.agree !== true) return fail(res, 400, 'agreement_needed', `Please agree to the account fees first: $${ACCT_OPEN_FEE_MICRO / 1e6} to open and $${(current / 1e6).toFixed(2)} a month.`)
          // The monthly price the person agreed to is the one on their screen. The rate it is worked out from moves during the day, so a small rise is absorbed
          // (never charged above what they saw); a bigger one stops here, before the fee credit is touched, and asks them to agree again.
          const shown = Math.round(Number(b.monthlyUsd) * 1e6)
          if (Number.isFinite(shown) && shown > 0) {
            if (current > shown + PRICE_TOLERANCE_MICRO) return fail(res, 409, 'price_changed', `The monthly price of a ${currency} account is now $${(current / 1e6).toFixed(2)}. Please check it and agree again.`, { monthlyUsd: current / 1e6 })
            agreedMonthlyMicro = Math.min(current, shown)
          } else agreedMonthlyMicro = current
          const attemptId = /^[A-Za-z0-9]{16,64}$/.test(str(b.attemptId, 64)) ? str(b.attemptId, 64) : crypto.randomUUID().replace(/-/g, '')
          const feeAttempt = `open_${currency}_${attemptId}`
          const scope = acctScope(kind)
          const spent = openWaived ? { ok: true as const, repeat: false } : await spendFee(kv as unknown as FeeKv, address, feeAttempt, 0, scope, ACCT_OPEN_FEE_MICRO)
          if (openWaived) { /* no opening fee for this person */ } else if (spent.ok) undoFee = () => refundFee(kv as unknown as FeeKv, address, feeAttempt, scope)
          else if (b.fundFrom === 'held') {
            // Paid from the money held at the bank side: taken first by a transfer to Nαn's account (held money is converted to cover it).
            const pin = str(b.pin, 12)
            if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Enter your PIN.')
            const gate = await pinGate(pin)
            if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
            try {
              await chargeFeeFirst(kv as unknown as FeeFirstKv, feeSender(gid, kind, gate.send || undefined), { gid, attempt: feeAttempt, feeMicro: ACCT_OPEN_FEE_MICRO, pin: gate.send || undefined, kind: 'acct_open' })
              await gate.done()
            } catch (e) {
              if (e instanceof ProximError && e.status >= 400 && e.status < 500) { await tell(watchAccountFailed({ ...watchCtx, feeText: `$${ACCT_OPEN_FEE_MICRO / 1e6} opening` }, Object.assign(new Error('fee_not_covered: the held balance could not cover the opening fee'), { code: 'fee_not_covered' }))); return fail(res, 402, 'fee_not_covered', `Your held balance could not cover the $${ACCT_OPEN_FEE_MICRO / 1e6} opening fee. Pay it from your wallet instead, or add money first.`) }
              throw e
            }
            undoFee = () => creditFeeBack(kv as unknown as FeeFirstKv, gid, feeAttempt)
          } else {
            return fail(res, 402, 'fee_required', `The $${ACCT_OPEN_FEE_MICRO / 1e6} opening fee has not been paid yet.`, { payUsd: (spent.requiredMicro - spent.creditMicro) / 1e6 })
          }
        }
        // The fee is given back when the partner plainly refuses (or is busy and rolls the account back). It is never given back for an unclear failure.
        // An unclear failure (a timeout or a server error) may or may not have opened the account, so Proxim is asked: if the account is not there, the fee goes back too.
        const settle = async <T,>(target: number | string, open: () => Promise<T>): Promise<T> => {
          let out: T
          try { out = await open() } catch (e) {
            if (e instanceof ProximError && ((e.status >= 400 && e.status < 500) || e.code === 'partner_busy' || e.code === PARTNER_RAIL_DOWN)) await undoFee().catch(() => undefined)
            else if (!exempt) {
              const have = await get<{ accounts?: Array<{ currency?: unknown }> }>(`/global/accounts/${target}`).catch(() => null)
              if (have && Array.isArray(have.accounts) && !have.accounts.some(x => String(x?.currency ?? '').toUpperCase() === currency)) await undoFee().catch(() => undefined)
            }
            // A linked account that can only be read cannot open new ones: say that, not the partner's own words.
            const readOnly = readOnlyLinked && e instanceof ProximError && e.status >= 400 && e.status < 500 && e.status !== 429
            await tell(watchAccountFailed(
              { ...watchCtx, feeText: exempt ? undefined : feeLabel(agreedMonthlyMicro || ACCT_MONTHLY_FEE_MICRO) },
              readOnly ? new Error(`linked_read_only: ${e instanceof Error ? e.message : ''}`) : e,
            ))
            throw e
          }
          if (!exempt) {
            const have = await getSub(kv as unknown as SubKv, uid, currency, kind)
            if (!have || have.status === 'closed') { const m = await monthlyFeeMicro(currency); await saveSub(kv as unknown as SubKv, newSub({ gid: uid, address, kind, currency, monthlyMicro: agreedMonthlyMicro || m.micro, proximMicro: m.proximMicro })) }
          }
          await tell(watchAccountOpened({ ...watchCtx, feeText: exempt ? undefined : feeLabel(agreedMonthlyMicro || ACCT_MONTHLY_FEE_MICRO) }, out))
          return out
        }
        if (ownerBizOk) return res.status(200).json(await settle(ownerBiz, () => openAccount({ userId: ownerBiz, currency, accountType: 'business' })))
        if (linked?.ownerUserId) {
          // The owner's account holds personal and company accounts. Say which one this is, or Proxim opens it as the company's.
          const out = await settle(linked.ownerUserId, () => openAccount({ userId: linked.ownerUserId, currency, accountType: kind }))
          try { await storeLinkedAccounts(kv, address, (await proximRequest<Record<string, unknown>>('/accounts/me')).data, true) } catch { /* the list refreshes next time */ }
          return res.status(200).json(out)
        }
        try { return res.status(200).json(await settle(uid, () => openAccount({ userId: uid, currency, ...(c.owner ? { accountType: kind } : {}) }))) } catch (e) {
          // Linking with an emailed code is read-only (Proxim): it shows the accounts that already exist but cannot open new ones. Say so, instead of a vague "verify first".
          if (linked && !linked.ownerUserId && !c.owner && e instanceof ProximError && e.status >= 400 && e.status < 500 && e.status !== 429) {
            return fail(res, 403, 'linked_read_only', `Your linked Proxim account only shows the accounts it already has here. To open a ${currency} account, an admin can connect your own Proxim account (Admin, Proxim), or you can finish the full identity check in Verify identity.`)
          }
          throw e
        }
      }

      // What a non-naira account costs, what the person has paid toward it, and when the next monthly charge is.
      case 'acct-fee-info': {
        return res.status(200).json({ success: true, ...(await acctFeeInfo(kv, c, uid, address, kind)) })
      }
      // The $2 opening fee, paid in USDC from the wallet (read from the chain, like the card fee) before the account is made.
      case 'acct-fee-quote': {
        if (!(await allow(`afq:${gid}`, 30, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        // `purpose: 'monthly'` is a payment made ahead from the wallet toward the monthly fee; otherwise it is the opening fee.
        const monthlyFor = async () => {
          const cur = str(b.currency, 3).toUpperCase()
          const have = cur ? await getSub(kv as unknown as SubKv, uid, cur, kind) : null
          return have?.monthlyMicro ?? (cur ? (await monthlyFeeMicro(cur)).micro : ACCT_MONTHLY_FEE_MICRO)
        }
        const monthly = str(b.purpose, 8) === 'monthly'
        // Nothing to pay to open for a person whose opening fee is waived: a zero amount tells the app to go ahead.
        if (accountFeesOff() || (!monthly && await isOpenFeeWaived(kv as never, address))) return res.status(200).json({ success: true, quoteId: '', to: '', payMicro: 0, requiredMicro: 0, creditMicro: 0, bps: 0, payUsd: 0, requiredUsd: 0, creditUsd: 0 })
        const q = await quoteFee(kv as unknown as FeeKv, address, 0, undefined, acctScope(kind), monthly ? await monthlyFor() : ACCT_OPEN_FEE_MICRO, monthly ? 'monthly' : 'open')
        return res.status(200).json({ success: true, ...q, payUsd: q.payMicro / 1e6, requiredUsd: q.requiredMicro / 1e6, creditUsd: q.creditMicro / 1e6 })
      }
      case 'acct-fee-claim': {
        if (!(await allow(`afc:${gid}`, 60, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        const biz = await kv.get<string>(`bizwallet:${address.toLowerCase()}`).catch(() => null)
        const r = await claimFee(kv as unknown as FeeKv, address, str(b.quoteId, 64), str(b.txHash, 80), undefined, biz ? [biz] : [], acctScope(kind))
        if (!r.ok) return fail(res, r.status, r.code, r.message)
        return res.status(200).json({ success: true, creditUsd: r.creditMicro / 1e6, addedUsd: r.addedMicro / 1e6 })
      }
      // An account that was open before these fees: the person agrees to the $3 a month, and the first charge is on the next 1st.
      case 'acct-fee-agree': {
        const currency = str(b.currency, 3).toUpperCase()
        if (!feeBearing(currency) || b.agree !== true) return fail(res, 400, 'bad_request', 'Agree to the monthly fee to continue.')
        if (c.owner === true || accountFeesOff() || typeof (await loadLinkedFor(address, kind))?.ownerUserId === 'number') return res.status(200).json({ success: true, exempt: true })
        const have = await getSub(kv as unknown as SubKv, uid, currency, kind)
        if (!have || have.status === 'closed') { const m = await monthlyFeeMicro(currency); await saveSub(kv as unknown as SubKv, newSub({ gid: uid, address, kind, currency, monthlyMicro: m.micro, proximMicro: m.proximMicro })) }
        return res.status(200).json({ success: true, ...(await acctFeeInfo(kv, c, uid, address, kind)) })
      }
      // Closing an account stops its monthly fee. It must hold no money: the person moves it out first.
      case 'acct-close': {
        const currency = str(b.currency, 3).toUpperCase()
        if (!/^[A-Z]{3}$/.test(currency)) return fail(res, 400, 'bad_request', 'Choose the account to close.')
        if (!(await allow(`acl:${gid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        // The balance is read where the money is: the person's own Proxim account, or the owner's account when this wallet is linked to it.
        const held = await heldIn(gid, kind, currency)
        if (held === null) return fail(res, 503, 'balance_unavailable', 'We could not read the account balance. Please try again.')
        if (held > 0) return fail(res, 409, 'account_not_empty', `Your ${currency} account still holds money. Send or convert it first, then close the account.`)
        const have = await getSub(kv as unknown as SubKv, uid, currency, kind)
        await closeSub(kv as unknown as SubKv, have ?? newSub({ gid: uid, address, kind, currency }), 'user')
        return res.status(200).json({ success: true, closed: true })
      }
      // Compliance requests (RFIs): Proxim's compliance team can ask the person for more information about a global account. They are listed here and answered with
      // PATCH /global/rfis/:rfiId (text, or "cannot respond"). Only requests that belong to this person are listed or answered.
      case 'rfi-list': {
        if (!(await allow(`rfl:${gid}`, 60, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        return res.status(200).json({ success: true, rfis: await openRfis(gid, ownerPin ? kind : undefined) })
      }
      case 'rfi-reply': {
        const rfiId = str(b.rfiId, 128), info = str(b.information, 2000)
        if (!/^[A-Za-z0-9_:-]{1,128}$/.test(rfiId)) return fail(res, 400, 'bad_request', 'Choose the request to answer.')
        const cannot = b.cannotRespond === true
        if (!cannot && info.length < 3) return fail(res, 400, 'bad_request', 'Write your answer first.')
        if (!(await allow(`rfr:${gid}`, 20, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        // The request must be one of this person's own open requests: a request id alone never lets someone answer another person's.
        if (!(await openRfis(gid, ownerPin ? kind : undefined)).some(r => r.id === rfiId)) return fail(res, 404, 'not_found', 'We could not find that request. It may already be answered.')
        await patch(`/global/rfis/${encodeURIComponent(rfiId)}`, cannot ? { cannotRespond: true, ...(info ? { information: info } : {}) } : { information: info })
        return res.status(200).json({ success: true, rfis: await openRfis(gid, ownerPin ? kind : undefined).catch(() => []) })
      }
      // Already verified on Proxim: prove it with an emailed code, then show the account numbers (read-only, no spending).
      case 'link-start': {
        if (kind === 'business') return fail(res, 400, 'bad_request', 'This is only for your personal account.')
        const email = str(b.email, 120)
        if (!/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'bad_request', 'Enter the email on your other account.')
        if (!(await allow(`lk:${uid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const r = await post<Record<string, unknown>>('/kyc/link/start', { email, customerUserId: uid })
        // The email can belong to the owner's own Proxim account (the one that holds Nαn's key): Proxim then answers at once, with no code.
        // That is only accepted for the person whose own verified Nαn email is that same email. Anyone else is refused, so nobody can
        // read or use the owner's accounts just by typing the owner's email. The owner's account is then used for this wallet (like the admin link),
        // so it counts as verified and new currency accounts are opened on it.
        if (r.alreadyOwned === true) {
          const sess = await getAuthSession(kv as never, req as never).catch(() => null)
          const user = sess ? await getUser(kv as never, sess.uid).catch(() => null) : null
          if (!user?.email || user.email.trim().toLowerCase() !== email.toLowerCase()) {
            return fail(res, 403, 'owner_email_mismatch', 'That email belongs to the account that runs Nαn. Sign in to Nαn with that same email to link it, or ask an admin to connect your wallet (Admin, Proxim).')
          }
          let stored: LinkedAccounts | null = null
          try { stored = await storeLinkedAccounts(kv, address, (await proximRequest<Record<string, unknown>>('/accounts/me')).data, true) } catch { /* fall back to what link-start returned */ }
          if (!stored) stored = await storeLinkedAccounts(kv, address, r)
          if (stored) noteStatus(address, kind, { verified: true })
          return res.status(200).json({ success: true, alreadyOwned: true, linked: !!stored, owner: typeof stored?.ownerUserId === 'number' })
        }
        return res.status(200).json({ success: true, alreadyOwned: false, linked: false, linkSessionId: typeof r.linkSessionId === 'string' ? r.linkSessionId : undefined })
      }
      case 'link-verify': {
        const otp = str(b.otp, 8), linkSessionId = str(b.linkSessionId, 128)
        if (!/^\d{4,8}$/.test(otp) || !ID.test(linkSessionId)) return fail(res, 400, 'bad_request', 'Enter the code from your email.')
        if (!(await allow(`lv:${uid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const r = await post<Record<string, unknown>>('/kyc/link/verify', { linkSessionId, otp })
        const stored = await storeLinkedAccounts(kv, address, r)
        if (stored) noteStatus(address, kind, { verified: true })
        return res.status(200).json({ success: true, linked: !!stored, naira: stored?.naira ? true : false, currencies: (stored?.global ?? []).map(a => a.currency) })
      }
      case 'link-remove': {
        await proximRequest(`/kyc/link/${uid}`, { method: 'DELETE' }).catch(() => null)
        await kv.del(lkey(address))
        await kv.del(akey(who.uid)).catch(() => undefined)
        return res.status(200).json({ success: true })
      }
      case 'global-kyc-doc': {
        const key = str(b.key, 30), fileType = str(b.fileType, 80), fileBase64 = typeof b.fileBase64 === 'string' ? b.fileBase64 : ''
        if (!['identity', 'proof_of_address'].includes(key) || !/^(image\/(jpeg|png)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document))$/.test(fileType)) return fail(res, 400, 'bad_request', 'Upload a JPG, PNG, PDF or Word file.')
        if (!fileBase64 || fileBase64.length > 4_000_000 || !/^[A-Za-z0-9+/=]+$/.test(fileBase64)) return fail(res, 400, 'file_too_large', 'That file is too large. Use one under 3 MB.')
        // Cards such as a national ID or driving licence have a back side. Proxim takes it as fileBackBase64.
        const back = typeof b.fileBackBase64 === 'string' ? b.fileBackBase64 : ''
        if (back && (back.length > 4_000_000 || !/^[A-Za-z0-9+/=]+$/.test(back))) return fail(res, 400, 'file_too_large', 'That file is too large. Use one under 3 MB.')
        // The host refuses a request body over about 4.5 MB, so the front and back together must fit in it.
        if (fileBase64.length + back.length > 4_200_000) return fail(res, 400, 'file_too_large', 'The front and back of the ID are too large together. Use smaller photos.')
        return res.status(200).json(await post('/global/kyc/documents', { userId: uid, key, fileType, fileBase64, ...(back ? { fileBackBase64: back } : {}), submit: b.submit === true }))
      }

      // Fix one missing or rejected detail of the identity check (for example an ID expiry date for AED) without starting over.
      case 'global-kyc-patch': {
        const d = (b.idDocument && typeof b.idDocument === 'object' ? b.idDocument : {}) as Record<string, unknown>
        const bvn = str(b.bvn, 11), nin = str(b.nin, 11), phoneNumber = str(b.phoneNumber, 20)
        const expiry = ymd(d.expiryDate), idType = str(d.type, 30), idNumber = str(d.number, 40), issued = pastYmd(d.issueDate)
        const address = addrOf(b.address2)
        if ((bvn && !/^\d{11}$/.test(bvn)) || (nin && !/^\d{11}$/.test(nin))) return fail(res, 400, 'bad_request', 'A BVN or NIN must be 11 digits.')
        if (str(d.expiryDate, 10) && !expiry) return fail(res, 400, 'bad_request', 'Enter the expiry date as YYYY-MM-DD.')
        if (str(d.issueDate, 10) && !issued) return fail(res, 400, 'bad_request', 'Enter the issue date as YYYY-MM-DD, a day that has passed.')
        const idDocument = { ...(idType ? { type: idType } : {}), ...(idNumber ? { number: idNumber } : {}), ...(expiry ? { expiryDate: expiry } : {}), ...(issued ? { issueDate: issued } : {}) }
        const body = { userId: uid, ...(Object.keys(idDocument).length ? { idDocument } : {}), ...(Object.keys(address).length ? { address } : {}), ...(phoneNumber ? { phoneNumber } : {}), ...(bvn ? { bvn } : {}), ...(nin ? { nin } : {}), ...(b.resubmit === true ? { resubmit: true } : {}) }
        if (Object.keys(body).length <= 1 + (b.resubmit === true ? 1 : 0)) return fail(res, 400, 'bad_request', 'Enter the detail to fix.')
        if (!(await allow(`gp:${uid}`, 5, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        return res.status(200).json(await patch('/global/kyc', body))
      }

      // which of the person's accounts exist (asked from the personal account, which always exists first)
      case 'kinds': {
        const biz = await load(address, 'business')
        let name = biz?.businessName
        // A business account opened before the name was kept: read it once from the company check and keep it.
        if (biz && !name) {
          const k = await get<unknown>(`/global/kyb/${biz.userId}`).catch(() => null)
          const found = findCompanyName(k)
          if (found) { name = found; biz.businessName = found; await kv.set(ckey(address, 'business'), JSON.stringify(biz)).catch(() => undefined) }
        }
        return res.status(200).json({ success: true, personal: true, business: !!biz, ...(name ? { businessName: name } : {}) })
      }

      // business check (KYB): the company's details, its documents, then a final submit
      case 'business-kyb-submit': {
        if (kind !== 'business') return fail(res, 400, 'bad_request', 'Open your business account first.')
        const a = (b.address2 && typeof b.address2 === 'object' ? b.address2 : {}) as Record<string, unknown>
        const o = (b.officer && typeof b.officer === 'object' ? b.officer : {}) as Record<string, unknown>
        const year = Number(b.incorporationYear), month = Number(b.incorporationMonth), own = Number(o.ownershipPercentage)
        const body = {
          userId: uid, incorporationCountry: str(b.incorporationCountry, 2).toUpperCase(), legalName: str(b.legalName, 120), registrationNumber: str(b.registrationNumber, 40),
          email: str(b.email, 120), phoneNumber: str(b.phoneNumber, 20), incorporationYear: year, incorporationMonth: month,
          address: { line1: str(a.line1, 120), city: str(a.city, 60), state: str(a.state, 60), ...(str(a.postalCode, 20) ? { postalCode: str(a.postalCode, 20) } : {}) },
          officer: {
            firstName: str(o.firstName, 60), lastName: str(o.lastName, 60), email: str(o.email, 120), phoneNumber: str(o.phoneNumber, 20),
            dateOfBirth: str(o.dateOfBirth, 10), jobTitle: str(o.jobTitle, 60), ownershipPercentage: own,
          },
        }
        if (!/^[A-Z]{2}$/.test(body.incorporationCountry) || !body.legalName || !body.registrationNumber || !/^\S+@\S+\.\S+$/.test(body.email) || !body.phoneNumber
          || !Number.isInteger(year) || year < 1800 || year > new Date().getUTCFullYear() || !Number.isInteger(month) || month < 1 || month > 12
          || !body.address.line1 || !body.address.city || !body.address.state
          || !body.officer.firstName || !body.officer.lastName || !/^\S+@\S+\.\S+$/.test(body.officer.email) || !body.officer.phoneNumber
          || !/^\d{4}-\d{2}-\d{2}$/.test(body.officer.dateOfBirth) || !body.officer.jobTitle || !(own > 0 && own <= 100)) {
          return fail(res, 400, 'bad_request', 'Please fill in every field.')
        }
        if (!(await allow(`kb:${uid}`, 5, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const submitted = await post('/global/kyb', body)
        // Kept so the workspace switch can name the company. A failure to save it never undoes the submit.
        c.businessName = body.legalName
        await kv.set(ckey(address, 'business'), JSON.stringify(c)).catch(() => undefined)
        return res.status(200).json(submitted)
      }
      case 'business-kyb-doc': {
        if (kind !== 'business') return fail(res, 400, 'bad_request', 'Open your business account first.')
        const key = str(b.key, 40), fileType = str(b.fileType, 80), fileBase64 = typeof b.fileBase64 === 'string' ? b.fileBase64 : ''
        if (!['certificate_of_incorporation', 'memorandum_of_association', 'proof_of_address', 'identity', 'other'].includes(key)
          || !/^(image\/(jpeg|png)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document))$/.test(fileType)) return fail(res, 400, 'bad_request', 'Upload a JPG, PNG, PDF or Word file.')
        if (!fileBase64 || fileBase64.length > 4_000_000 || !/^[A-Za-z0-9+/=]+$/.test(fileBase64)) return fail(res, 400, 'file_too_large', 'That file is too large. Use one under 3 MB.')
        const back = typeof b.fileBackBase64 === 'string' ? b.fileBackBase64 : ''
        if (back && (back.length > 4_000_000 || !/^[A-Za-z0-9+/=]+$/.test(back))) return fail(res, 400, 'file_too_large', 'That file is too large. Use one under 3 MB.')
        // The host refuses a request body over about 4.5 MB, so the front and back together must fit in it.
        if (fileBase64.length + back.length > 4_200_000) return fail(res, 400, 'file_too_large', 'The front and back of the ID are too large together. Use smaller photos.')
        if (!(await allow(`kd:${uid}`, 20, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        return res.status(200).json(await post('/global/kyb/documents', { userId: uid, key, fileType, fileBase64, ...(back ? { fileBackBase64: back } : {}), submit: b.submit === true }))
      }
      case 'business-kyb-finalize': {
        if (kind !== 'business') return fail(res, 400, 'bad_request', 'Open your business account first.')
        if (!(await allow(`kf:${uid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        return res.status(200).json(await post('/global/kyb/submit', { userId: uid }))
      }

      // Fix one missing or rejected detail of the business check without starting over.
      case 'business-kyb-patch': {
        if (kind !== 'business') return fail(res, 400, 'bad_request', 'Open your business account first.')
        const o = (b.officer && typeof b.officer === 'object' ? b.officer : {}) as Record<string, unknown>
        const address = addrOf(b.address2)
        const officer: Record<string, unknown> = {}
        for (const [k, max] of [['firstName', 60], ['lastName', 60], ['email', 120], ['phoneNumber', 20], ['jobTitle', 60]] as const) { const t = str(o[k], max); if (t) officer[k] = t }
        if (ymd(o.dateOfBirth)) officer.dateOfBirth = ymd(o.dateOfBirth)
        if (Number(o.ownershipPercentage) > 0 && Number(o.ownershipPercentage) <= 100) officer.ownershipPercentage = Number(o.ownershipPercentage)
        const fields: Record<string, unknown> = {}
        for (const [k, max] of [['legalName', 120], ['registrationNumber', 40], ['email', 120], ['phoneNumber', 20]] as const) { const t = str(b[k], max); if (t) fields[k] = t }
        if (Object.keys(address).length) fields.address = address
        if (Object.keys(officer).length) fields.officer = officer
        if (!Object.keys(fields).length) return fail(res, 400, 'bad_request', 'Enter the detail to fix.')
        if (!(await allow(`kp:${uid}`, 5, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        return res.status(200).json(await patch('/global/kyb', { userId: uid, ...fields, ...(b.resubmit === true ? { resubmit: true } : {}) }))
      }

      // move USDC between the person's own personal and business accounts (an internal transfer, source PIN)
      case 'move': {
        const pin = str(b.pin, 12), attempt = str(b.attemptId, 64)
        const rawAmt = typeof b.amountUsdc === 'number' ? String(b.amountUsdc) : str(b.amountUsdc, 20)
        if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Enter your PIN.')
        if (!/^[A-Za-z0-9]{16,64}$/.test(attempt)) return fail(res, 400, 'bad_request', 'Please try again.')
        if (!/^\d{1,7}(\.\d{1,6})?$/.test(rawAmt) || Number(rawAmt) < 0.5 || Number(rawAmt) > 100_000) return fail(res, 400, 'bad_request', 'The smallest amount is 0.50 USDC.')
        const other = await load(address, kind === 'business' ? 'personal' : 'business')
        if (!other) return fail(res, 404, 'other_not_set_up', 'Open your other account first.')
        const target = await upgradeId(kv, address, other)
        if (!(await allow(`mv:${uid}`, 20, 3600))) return fail(res, 429, 'rate_limited', 'Too many transfers. Please try again later.')
        const gate = await pinGate(pin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        // One attempt id is for one amount: the same id with another amount is refused, never answered with the first transfer's result.
        if (!(await bindAttempt(`move:${uid}:${attempt}`, requestFingerprint('move', kind, rawAmt)))) return fail(res, 409, 'attempt_reused', 'This transfer changed. Please start it again.')
        await takeDueFeesFirst(kv, uid, kind)
        // Between two of the person's own accounts no address is needed: Proxim moves it internally by `toUserId`. With autoConvert, held fiat covers
        // what the on-chain balance cannot (Proxim may answer 202 bridge_settling while it converts; the app tries again shortly).
        // One attempt id is one Idempotency-Key, so a retried tap can never move the money twice.
        const moved = await transferAutoConvert(uid, { fromUserId: uid, toUserId: target.userId, amountUsdc: Number(rawAmt), ...(gate.send ? { pin: gate.send } : {}), narration: 'NAN own accounts' }, `move_nan_${uid}_${attempt}`, { amountUsdc: Number(rawAmt), kind, pin: gate.send })
        await gate.done()
        return res.status(200).json(moved)
      }

      // There is no manual convert: held money is turned into USDC and moved to the person's own wallet by itself (see `settle` and the deposit webhook).

      // Nαn wallets hold every dollar and euro coin; the payment partner only runs the bank accounts and the cards. So whatever lands on the partner's side
      // (a bank deposit, a card refund, money from another network) is moved on to the person's OWN Nαn wallet, by itself, with no PIN: the destination is
      // fixed here (never taken from the request), so the money can only ever reach the wallet the person already owns. Business: their business wallet.
      // A card, payout or network send funds itself from the wallet just before it runs, and `settle-hold` keeps this from sweeping that money back first.
      case 'settle-hold': {
        await kv.set(`proxim:settlehold:${uid}`, '1', { ex: 600 }).catch(() => undefined)
        return res.status(200).json({ success: true })
      }
      case 'settle': {
        // The owner's own account (and a wallet linked to it) is spent with a PIN set on Proxim, so it is never moved without one.
        if (ownerPin) return res.status(200).json({ success: true, settled: 0, reason: 'needs_pin' })
        let dest = address
        if (kind === 'business') {
          const saved = await kv.get<string>(`bizwallet:${address.toLowerCase()}`).catch(() => null)
          let biz = typeof saved === 'string' ? saved : ''
          if (!ADDR.test(biz)) {
            const sess = await getAuthSession(kv as never, req as never).catch(() => null)
            const creds = sess ? await loadBizCircleCreds(kv as never, sess.uid).catch(() => null) : null
            biz = creds?.address ?? ''
            if (ADDR.test(biz)) await kv.set(`bizwallet:${address.toLowerCase()}`, biz.toLowerCase()).catch(() => undefined)
          }
          if (!ADDR.test(biz)) return res.status(200).json({ success: true, settled: 0, reason: 'no_business_wallet' })
          dest = biz
        }
        const out = await sweepHeld(kv, { uid, kind, dest })
        return res.status(out.status).json(out.body)
      }

      case 'net-deposit-info': {
        const [addresses, evm, chains] = await Promise.all([
          get(`/wallets/${uid}/addresses`).catch(() => null),
          get(`/deposits/crypto/address/${uid}`).catch(() => null),
          get('/deposits/crypto/chains').catch(() => null),
        ])
        return res.status(200).json({ success: true, addresses, evm, chains, arc: c.arc })
      }
      case 'net-sweep': {
        if (!(await allow(`sw:${uid}`, 12, 3600))) return fail(res, 429, 'rate_limited', 'Please wait a little before checking again.')
        return res.status(200).json(await post('/deposits/crypto/sweep', { userId: uid }))
      }
      // What the receiving bank takes from a transfer into each global account (Proxim's own table, else the built-in copy), so the app warns before a deposit.
      case 'inbound-fees': return res.status(200).json({ success: true, fees: await inboundFeeTable() })
      // Proxim's own prices for each rail (naira payout, other-currency payout, cards, checkout, bridge, savings), read live; the built-in copy when Proxim cannot be read.
      case 'partner-fees': { const p = await partnerFees(); return res.status(200).json({ success: true, live: p.live, fees: p.fees }) }
      // Fraud check on a recipient before sending (advisory: a shield that cannot answer never blocks the payment).
      case 'risk-check': {
        const type = str(b.type, 12)
        let target: RiskTarget | null = null
        if (type === 'bank' && /^\d{10}$/.test(str(b.accountNumber, 10)) && str(b.bankCode, 12)) target = { type, bankCode: str(b.bankCode, 12), accountNumber: str(b.accountNumber, 10), ...(str(b.accountName, 120) ? { accountName: str(b.accountName, 120) } : {}) }
        else if (type === 'crypto' && str(b.address, 100).length >= 20) target = { type, address: str(b.address, 100), ...(str(b.chain, 24) ? { chain: str(b.chain, 24) } : {}) }
        else if (type === 'email' && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(str(b.email, 254))) target = { type, email: str(b.email, 254) }
        if (!target) return fail(res, 400, 'bad_request', 'Enter the recipient details to check.')
        if (!(await allow(`rk:${uid}`, 60, 3600))) return res.status(200).json({ success: true, ...({ checked: false, flagged: false } satisfies RiskVerdict) })
        return res.status(200).json({ success: true, ...(await checkRecipient(target)) })
      }
      // A person reports a recipient they believe is fraudulent to Proxim's shared fraud registry. It moves no money, and it is made as this person.
      case 'risk-report': {
        const type = str(b.type, 12), category = str(b.category, 20) as ReportCategory
        let target: RiskTarget | null = null
        if (type === 'bank' && /^\d{10}$/.test(str(b.accountNumber, 10)) && str(b.bankCode, 12)) target = { type, bankCode: str(b.bankCode, 12), accountNumber: str(b.accountNumber, 10), ...(str(b.accountName, 120) ? { accountName: str(b.accountName, 120) } : {}) }
        else if (type === 'crypto' && str(b.address, 100).length >= 20) target = { type, address: str(b.address, 100) }
        else if (type === 'email' && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(str(b.email, 254))) target = { type, email: str(b.email, 254) }
        if (!target || !(REPORT_CATEGORIES as readonly string[]).includes(category)) return fail(res, 400, 'bad_request', 'Choose what happened and enter the account you are reporting.')
        if (!(await allow(`rr:${uid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many reports. Please try again later.')
        const ok = await reportRecipient(target, { category, description: str(b.description, 500), reporterUserId: gid, reference: str(b.reference, 80) })
        return ok ? res.status(200).json({ success: true }) : fail(res, 502, 'report_not_sent', 'The report could not be sent right now. Please try again later.')
      }
      // The list of business category codes a sole trader picks from when verifying as a business. Read-only.
      case 'business-categories': return res.status(200).json(await get('/global/business-categories'))
      // Which verified Proxim accounts this person has linked with an email code, and their check status. Only ever this person's own link.
      case 'kyc-link-status': return res.status(200).json(await get(`/kyc/link/status/${encodeURIComponent(String(uid))}`))
      // Deposits the receiving bank's fee swallowed (nothing was credited), and whether Nαn's own fee is waiting, so the app can say why money is not here.
      case 'credit-notes': {
        const kv = getRedis()
        const absorbed = kv ? ((await kv.get<unknown[]>(`proxim:nocredit:${gid}`).catch(() => null)) ?? []) : []
        const owed = kv && (await kv.smembers?.(`nanfee:owedset:${gid}`).catch(() => [] as string[]))
        // Money Proxim gave back (a failed payout, a reversed withdrawal, a card refund), so the Balance page can say which account it went back to.
        const refunds = await readRefunds(gid)
        return res.status(200).json({ success: true, absorbed: Array.isArray(absorbed) ? absorbed.slice(0, 10) : [], owedFeeCount: Array.isArray(owed) ? owed.length : 0, refunds })
      }
      case 'net-supported': return res.status(200).json(await get('/bridge/supported').catch(() => ({})))
      case 'net-withdraw': {
        const chain = str(b.chain, 24), to = str(b.destinationAddress, 100), pin = str(b.pin, 12), attempt = str(b.attemptId, 64)
        const rawAmt = typeof b.amountUsdc === 'number' ? String(b.amountUsdc) : str(b.amountUsdc, 20)
        if (!/^[A-Za-z][A-Za-z ]{1,23}$/.test(chain)) return fail(res, 400, 'bad_request', 'Choose a network.')
        const isSolana = /^solana$/i.test(chain)
        if (isSolana ? !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to) : !ADDR.test(to)) return fail(res, 400, 'bad_address', isSolana ? 'That is not a valid Solana address.' : 'That is not a valid address for this network.')
        if (!/^\d{1,7}(\.\d{1,6})?$/.test(rawAmt) || Number(rawAmt) < 0.5 || Number(rawAmt) > 100_000) return fail(res, 400, 'bad_request', 'The smallest amount is 0.50 USDC.')
        if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Enter your PIN.')
        if (!/^[A-Za-z0-9]{16,64}$/.test(attempt)) return fail(res, 400, 'bad_request', 'Please try again.')
        // Business and personal money never mix: the business account cannot send to the person's own personal wallet.
        if (kind === 'business' && to.toLowerCase() === address.toLowerCase()) return fail(res, 400, 'business_personal_separate', 'Business money cannot be sent to your personal wallet. Use your business wallet.')
        // A business pays staff in batches, so its hourly allowance is larger. Every send still needs the PIN.
        if (!(await allow(`nw:${uid}`, kind === 'business' ? 100 : 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many withdrawals. Please try again later.')
        const gate = await pinGate(pin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const amountUsdc = Number(rawAmt)
        if (!(await bindAttempt(`nw:${uid}:${attempt}`, requestFingerprint('withdraw', kind, chain.toLowerCase(), to.toLowerCase(), rawAmt)))) return fail(res, 409, 'attempt_reused', 'This payment changed. Please start it again.')
        await takeDueFeesFirst(kv, uid, kind)
        // The same attempt id always maps to the same Idempotency-Key, so a retried tap can never pay twice.
        if (/^arc$/i.test(chain)) {
          // Money taken off a card goes back to the account the card is charged against: the person's own, or the owner account a card on it sits under.
          // That is where it is sent from, so it is never left in an account the wallet does not send from.
          let from: number | string = uid
          const fromCard = str(b.cardId, 128)
          if (fromCard && ID.test(fromCard)) {
            from = gid
            if (proximEnvironment() === 'live') {
              const mine = (await findCards()).cards.find(x => x.cardId === fromCard)
              if (!mine) return fail(res, 404, 'not_found', 'We could not find that card.')
              if (mine.owner) from = mine.owner
            }
          }
          // Held fiat covers what the on-chain balance cannot, so moving the whole bank-side balance to a wallet works.
          const out = await transferAutoConvert(from, { fromUserId: from, toAddress: to, amountUsdc, ...(gate.send ? { pin: gate.send } : {}) }, `xfer_nan_${from === uid ? uid : `${from}_${uid}`}_${attempt}`, { amountUsdc, kind, pin: gate.send })
          await gate.done()
          return res.status(200).json(out)
        }
        // Proxim charges $0.35 + 0.15% for this. NAN's own 0.5% is taken FIRST by a transfer to NAN's account (the owner's own account pays none), then the rest is bridged,
        // so the person pays the amount they typed in all. A bridge Proxim refuses outright gives the fee back as credit.
        const feeMicro = c.owner === true ? 0 : networkFeeMicro(amountUsdc)
        if (c.owner !== true && !(feeMicro > 0)) return fail(res, 502, 'nan_fee_unavailable', FEE_UNAVAILABLE_MESSAGE)
        if (feeMicro > 0) await chargeFeeFirst(kv as unknown as FeeFirstKv, feeSender(uid, kind, gate.send || undefined), { gid: uid, attempt: `net_${attempt}`, feeMicro, pin: gate.send || undefined, kind: 'network', fingerprint: requestFingerprint('bridge', chain.toLowerCase(), to.toLowerCase(), rawAmt) })
        const bridgeAmount = Math.round(amountUsdc * 1e6 - feeMicro) / 1e6
        let bridged: unknown
        try { bridged = await post('/bridge/transfer', { userId: uid, ...(gate.send ? { pin: gate.send } : {}), destinationChain: chain, destinationAddress: to, amountUsdc: bridgeAmount }, `bridge_nan_${uid}_${attempt}`) } catch (e) {
          if (feeMicro > 0 && refused(e)) await creditFeeBack(kv as unknown as FeeFirstKv, uid, `net_${attempt}`).catch(() => undefined)
          throw e
        }
        await gate.done()
        return res.status(200).json(bridged)
      }

      // international payouts in every currency Proxim supports (paid from the person's Proxim wallet)
      // Naira to any Nigerian bank, paid from the person's NAN balance with their PIN.
      case 'naira-payout': {
        const pin = str(b.pin, 12), attempt = str(b.attemptId, 64)
        if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Enter your PIN.')
        if (!/^[A-Za-z0-9]{16,64}$/.test(attempt)) return fail(res, 400, 'bad_request', 'Please try again.')
        if (!(await allow(`np:${gid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many payouts. Please try again later.')
        const gate = await pinGate(pin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const out = await createCustodialPayout({
          address, kind, userId: gid, pin: gate.send, attempt, ownerAccount: c.owner === true,
          institution: str(b.institution, 16), account: str(b.accountIdentifier, 10), bankName: str(b.bankName, 60),
          typedName: str(b.accountName, 60), memo: str(b.memo, 40),
          amountUsdc: typeof b.amountUsdc === 'number' ? b.amountUsdc : undefined,
          amountNgn: typeof b.amountNgn === 'number' ? b.amountNgn : undefined,
          autoConvert: b.autoConvert === true,
        })
        if (!out.ok) return fail(res, out.status, out.code ?? 'payout_failed', out.code === 'bad_pin' ? (ownerPin ? OWNER_PIN_MESSAGE : CUSTOMER_PIN_MESSAGE) : out.error, out.code === 'bridge_settling' ? { retryAfterSeconds: 20 } : {})
        await gate.done()
        return res.status(200).json({ success: true, order: out.order })
      }
      // Naira held in the person's own naira account, paid to any Nigerian bank (needs PROXIM_VA_WITHDRAW=on, see docs/proxim-held-balances.md).
      case 'naira-withdraw': {
        const pin = str(b.pin, 12), attempt = str(b.attemptId, 64)
        if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Enter your PIN.')
        if (!/^[A-Za-z0-9]{16,64}$/.test(attempt)) return fail(res, 400, 'bad_request', 'Please try again.')
        if (!(await allow(`nw2:${gid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many payouts. Please try again later.')
        const gate = await pinGate(pin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const out = await createAccountWithdrawal({
          address, kind, userId: gid, pin: gate.send, attempt, ownerAccount: c.owner === true,
          institution: str(b.institution, 16), account: str(b.accountIdentifier, 10), bankName: str(b.bankName, 60),
          typedName: str(b.accountName, 60), memo: str(b.memo, 40), amountNgn: typeof b.amountNgn === 'number' ? b.amountNgn : NaN,
        })
        if (!out.ok) return fail(res, out.status, out.code ?? 'payout_failed', out.code === 'bad_pin' ? (ownerPin ? OWNER_PIN_MESSAGE : CUSTOMER_PIN_MESSAGE) : out.error, out.code === 'bridge_settling' ? { retryAfterSeconds: 20 } : {})
        await gate.done()
        return res.status(200).json({ success: true, order: out.order })
      }
      case 'payout-corridors': {
        try { return res.status(200).json(await get('/global/corridors')) } catch (e) {
          // The list names no customer, so a refusal is about our own key or account. The cause goes to the server log, never to the person.
          if (e instanceof ProximError && e.status === 403) console.warn(`[proxim-customer] corridors refused (403 ${e.code}): ${await proximRequest<unknown>('/auth/me').then(r => whyForbidden(r.data)).catch(() => 'could not read /auth/me')}`)
          throw e
        }
      }
      // Whether the banking partner can take payouts in each currency right now, and how long to wait when it cannot. Read-only.
      case 'payout-corridor-status': return res.status(200).json(await get('/global/corridors/status'))
      case 'payout-quote': {
        const p = payoutBase(b)
        if (typeof p === 'string') return fail(res, 400, 'bad_request', p)
        const quoted = await post<Record<string, unknown>>('/global/payouts/quote', { userId: gid, ...p })
        // NAN's 3% on a payout in another currency is taken before the payout is sent, so the quote says what it will be (the owner's own account pays none).
        const quoteFeeMicro = p.targetCurrency !== 'NGN' && c.owner !== true ? intlFeeMicro(quoteAmountUsd(quoted)) : 0
        return res.status(200).json({ ...quoted, nanFeeUsd: quoteFeeMicro / 1e6 })
      }
      case 'payout-send': {
        const p = payoutBase(b)
        if (typeof p === 'string') return fail(res, 400, 'bad_request', p)
        const pin = str(b.pin, 12), attempt = str(b.attemptId, 64)
        if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', 'Enter your PIN.')
        if (!/^[A-Za-z0-9]{16,64}$/.test(attempt)) return fail(res, 400, 'bad_request', 'Please try again.')
        const rd = b.recipientDetails && typeof b.recipientDetails === 'object' ? (b.recipientDetails as Record<string, unknown>) : {}
        const recipientDetails: Record<string, string> = {}
        for (const [k, v] of Object.entries(rd).slice(0, 25)) {
          if (!/^[A-Za-z0-9_]{1,40}$/.test(k)) return fail(res, 400, 'bad_request', 'Check the recipient details.')
          const val = str(v, 140)
          if (val) recipientDetails[k] = val
        }
        if (Object.keys(recipientDetails).length === 0) return fail(res, 400, 'bad_request', 'Enter the recipient details.')
        // Rules Proxim publishes for some rails: Alipay is for individuals only, and the phone, email and ID formats.
        if (kind === 'business' && railNotForBusiness(p.railKey)) return fail(res, 400, 'rail_individuals_only', 'Alipay is for individuals only, so a business account cannot use it. Use your personal account.')
        const recipientProblem = recipientRuleError(p.railKey, recipientDetails)
        if (recipientProblem) return fail(res, 400, 'bad_recipient', recipientProblem)
        const narration = str(b.narration, 80).replace(/[^\w .,'#-]/g, '')
        if (!(await allow(`ps:${gid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many payouts. Please try again later.')
        const gate = await pinGate(pin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        await takeDueFeesFirst(kv, uid, kind)
        // The same attempt id always maps to the same Idempotency-Key, so a retried tap can never pay twice.
        const payBody = { userId: gid, ...(gate.send ? { pin: gate.send } : {}), ...p, recipientDetails, ...(narration ? { narration } : {}) }
        const payKey = `payout_nan_${gid}_${attempt}`
        let r: { reference?: string; payout?: { reference?: string } }
        if (p.targetCurrency === 'NGN') {
          // Naira: NAN's 0.6% (at most N1,000) rides on the payout as Proxim's markup. Without it the payout is not sent (withMarkup).
          r = await withMarkup(nairaMarkupBps(p.targetAmountMajor), (markupBps, sfx) => post<{ reference?: string; payout?: { reference?: string } }>('/global/payouts', { ...payBody, ...(markupBps ? { markupBps } : {}) }, `${payKey}${sfx}`))
        } else {
          // Another currency: NAN's 3% is taken FIRST, by a transfer to NAN's account, and only then is the payout sent to Proxim (with no markup, so it is never taken twice).
          // The fee is worked out from the server's own quote. The owner's own account (the developer's) pays none.
          let feeTaken = false
          if (c.owner !== true) {
            const feeMicro = intlFeeMicro(quoteAmountUsd(await post<Record<string, unknown>>('/global/payouts/quote', { userId: gid, ...p })))
            if (!(feeMicro > 0)) return fail(res, 502, 'nan_fee_unavailable', FEE_UNAVAILABLE_MESSAGE)
            await chargeFeeFirst(kv as unknown as FeeFirstKv, feeSender(gid, kind, gate.send || undefined), { gid, attempt, feeMicro, pin: gate.send || undefined, kind: 'intl', fingerprint: requestFingerprint(p.targetCurrency, p.targetAmountMajor, recipientDetails) })
            feeTaken = true
          }
          try { r = await post<{ reference?: string; payout?: { reference?: string } }>('/global/payouts', payBody, payKey) } catch (e) {
            // Proxim refused the payout outright, so nothing was sent: the fee comes back as credit for the next payout.
            if (feeTaken && refused(e)) await creditFeeBack(kv as unknown as FeeFirstKv, gid, attempt).catch(() => undefined)
            throw e
          }
        }
        await gate.done()
        // For the admin Fees tab: the naira markup on this payout (an estimate: Proxim settles it), counted once per attempt.
        if (p.targetCurrency === 'NGN') { const nr = await ngnPerUsd(); const nf = nairaFee(p.targetAmountMajor); if (nr && nf > 0) await recordFeeOnce(kv as unknown as Parameters<typeof recordFeeOnce>[0], 'naira_markup', `${gid}_${attempt}`, Math.round((nf / nr) * 1e6), nf) }
        const reference = String(r.reference ?? r.payout?.reference ?? '')
        if (ID.test(reference)) await kv.set(`proxim:payout:${reference}`, String(gid), { ex: 60 * 60 * 24 * 90 })
        return res.status(200).json(r)
      }
      case 'payout-status': {
        const reference = str(b.reference, 128)
        if (!ID.test(reference)) return fail(res, 400, 'bad_request', 'Unknown payout.')
        // Only the person who sent a payout can read it.
        if (String(await kv.get(`proxim:payout:${reference}`)) !== String(gid)) return fail(res, 404, 'not_found', 'We could not find that payout.')
        return res.status(200).json(await get(`/global/payouts/${reference}`))
      }

      // Add money with naira: a one-time bank transfer whose USDC Proxim sends to the person's own wallet on Arc (never held at Proxim).
      case 'onramp-create': {
        if (!ADDR.test(address)) return fail(res, 400, 'bad_request', 'Your wallet address is not ready. Please sign in again.')
        const out = await createAccountOnramp({ address, userId: gid, amountNgn: Number(b.amountNgn), recipientAddress: address })
        if (!out.ok) return fail(res, out.status, out.code, out.error)
        return res.status(200).json({ success: true, order: out.order })
      }
      case 'onramp-order': {
        if (!(await allow(`oo:${gid}`, 900, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        const order = await readAccountOnramp(str(b.id, 128), address)
        if (!order) return fail(res, 404, 'not_found', 'We could not find that order.')
        return res.status(200).json({ success: true, order })
      }

      // Add a card that exists at Proxim but is missing from its list (for example one made on the Proxim site): prove it is this person's, then keep its id.
      case 'card-link': {
        const id = str(b.cardId, 128)
        if (!ID.test(id)) return fail(res, 400, 'bad_request', 'Enter the card ID.')
        if (!(await allow(`cl:${gid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        let under: number | string | null = null
        for (const who of ownerPin ? [gid, 'me'] : [gid]) {
          try { await get<unknown>(`/global/cards/${id}/transactions?userId=${who}&limit=1`); under = who; break } catch { /* try the next account */ }
        }
        if (under === null) return fail(res, 404, 'not_found', 'We could not find that card on your account. Check the ID.')
        if (under === 'me') c.meCardIds = [...(c.meCardIds ?? []).filter(x => x !== id), id].slice(-20)
        else c.cardIds = [...(c.cardIds ?? []).filter(x => x !== id), id].slice(-20)
        await kv.set(ckey(address, kind), JSON.stringify(c)).catch(() => undefined)
        return res.status(200).json({ success: true, cardId: id })
      }

      // Whether this wallet has a NAN PIN yet, so the screen says "Set PIN" or "Change PIN".
      case 'pin-status': return res.status(200).json({ success: true, hasPin: !!c.pinHash, owner: ownerPin })

      // Change the NAN PIN of a customer wallet. The business owner's PIN is set on Proxim, so it is changed there.
      case 'pin-change': {
        if (ownerPin) return fail(res, 400, 'owner_pin', 'This wallet is paid from your business account, so it uses the 4-digit PIN you set there. To change it, open your business account app and go to Profile.')
        const current = str(b.currentPin, 12), next = str(b.newPin, 12)
        if (!NEW_PIN.test(next)) return fail(res, 400, 'bad_pin', 'Choose a 4-digit PIN.')
        if (!(await allow(`pc:${gid}`, 8, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        // A wallet that already has a PIN needs the current one. An older wallet has nothing to check, so the new PIN is simply set.
        if (c.pinHash) {
          if ((Number(await kv.get(pinKey).catch(() => 0)) || 0) >= 5) return fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE)
          if (!(PIN.test(current) && checkPin(current, c.pinHash))) {
            const n = Number(await kv.incr(pinKey).catch(() => 0)); if (n === 1) await kv.expire(pinKey, 1800).catch(() => undefined)
            return fail(res, 401, 'wrong_pin', 'Your current PIN is not right.')
          }
          await kv.del(pinKey).catch(() => undefined)
        }
        c.pinHash = hashPin(next)
        await kv.set(ckey(address, kind), JSON.stringify(c))
        return res.status(200).json({ success: true })
      }

      // virtual USD cards
      case 'cards': {
        try {
          const { cards, note } = await findCards()
          if (!cards.length) console.warn(`[proxim-customer] no cards found: ${note}`)
          // The name on the card is the registered one: the card's own, else the name given at the identity check.
          const holder = cards.find(x => x.cardholderName)?.cardholderName || readHolderName(await get<unknown>(`/global/kyc/${gid}`).catch(() => null))
          return res.status(200).json({ success: true, cards: cards.map(({ owner: _o, ...rest }) => rest), note, holder, pinMode: ownerPin ? 'owner' : 'none', hasPin: !!c.pinHash })
        } catch (e) {
          // Cards need the person's own identity check. Proxim answers 403 until it is approved, so say that instead of "not switched on".
          if (e instanceof ProximError && e.status === 403) { console.warn(`[proxim-customer] cards 403 ${e.code}: ${e.message}`); return fail(res, 403, 'kyc_required', 'Verify your identity to use cards.') }
          throw e
        }
      }
      // NAN's 3% card fee: the server says what to pay, reads the payment on the chain, and only then lets a card load through.
      case 'card-fee-quote': {
        const amount = Number(b.amountUsd)
        if (!(amount >= CARD_MIN_USD) || amount > 10_000) return fail(res, 400, 'bad_request', `The smallest amount is $${CARD_MIN_USD}.`)
        if (!(await allow(`cfq:${gid}`, 30, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        const forTopup = str(b.kind, 8) === 'topup'
        const goodAttempt = /^[A-Za-z0-9]{16,64}$/.test(str(b.attemptId, 64))
        // Making a card pays Nαn's creation charge with the 3%: $0.25 for a reusable card, $1 for a single-use one. A top-up pays only the 3%.
        const creation = !forTopup
        const q = await quoteFee(kv as unknown as FeeKv, address, amount, goodAttempt ? feeAttemptId(forTopup ? 'topup' : 'issue', forTopup ? str(b.cardId, 128) : 'new', amount, str(b.attemptId, 64)) : undefined, feeScope, cardLoadFeeMicro(amount, creation, str(b.cardType, 12) === 'disposable'))
        return res.status(200).json({ success: true, ...q, payUsd: q.payMicro / 1e6, requiredUsd: q.requiredMicro / 1e6, creditUsd: q.creditMicro / 1e6 })
      }
      case 'card-fee-claim': {
        if (!(await allow(`cfc:${gid}`, 60, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        const biz = await kv.get<string>(`bizwallet:${address.toLowerCase()}`).catch(() => null)
        const r = await claimFee(kv as unknown as FeeKv, address, str(b.quoteId, 64), str(b.txHash, 80), undefined, biz ? [biz] : [], feeScope)
        if (!r.ok) return fail(res, r.status, r.code, r.message)
        return res.status(200).json({ success: true, creditUsd: r.creditMicro / 1e6, addedUsd: r.addedMicro / 1e6 })
      }
      case 'register-biz-wallet': {
        // Remembers which wallet is this person's business wallet, proven with their own Circle session, so it can pay the card fee and receive sweeps.
        // The device token alone is not enough: the signed-in session must own this wallet address, and a wallet already saved is never replaced
        // without the business PIN, so a stolen device token cannot point the business money somewhere else.
        if (!(await allow(`rbw:${gid}`, 20, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
        const caller = await getCaller(kv as never, req as never).catch(() => null)
        if (!caller || !owns(caller, address)) return fail(res, 403, 'not_your_wallet', 'Please sign in again to set up your business wallet.')
        const ut = str(b.userToken, 4000)
        let found: { walletId: string; address: string } | null = null
        if (ut) found = await businessWalletForToken(ut).catch(() => null)
        else {
          // No token from the page: the business wallet of a passkey or browser-wallet sign-in is confirmed from the session the server itself saved for it.
          const saved = await loadBizCircleCreds(kv as never, caller.uid).catch(() => null)
          if (saved) found = { walletId: saved.walletId, address: saved.address }
        }
        if (!found) return fail(res, 404, 'no_business_wallet', 'We could not find your business wallet.')
        const bizAddr = found.address.toLowerCase()
        // The business wallet is never the person's main wallet or their Agent Wallet: three jobs, three different wallets.
        const me = await getUser(kv as never, caller.uid).catch(() => null)
        const mainCreds = await loadCircleCreds(kv as never, caller.uid).catch(() => null)
        const agentCreds = await loadAgentCircleCreds(kv as never, caller.uid).catch(() => null)
        const mains = [address, ...(me?.wallets ?? []), mainCreds?.address ?? ''].map(w => w.toLowerCase()).filter(Boolean)
        if (mains.includes(bizAddr)) return fail(res, 409, 'same_wallet', 'That is your main wallet. Your business wallet must be a different wallet.')
        if (agentCreds && agentCreds.address.toLowerCase() === bizAddr) return fail(res, 409, 'same_wallet', 'That is your Agent Wallet. Your business wallet must be a different wallet.')
        // One owner for good: the first account to register a wallet keeps it. Nobody else can add it, and it is not changed afterwards.
        const bizKey = `bizwallet:${address.toLowerCase()}`
        const existing = await kv.get<string>(bizKey)
        if (existing && existing.toLowerCase() !== bizAddr) return fail(res, 403, 'business_wallet_set', 'Your business wallet is already set and cannot be changed here. Contact support if you need to replace it.')
        const claim = await claimWallet(kv as never, 'business', caller.uid, found.address)
        if (claim !== 'ok') return fail(res, 409, claim === 'taken' ? 'wallet_taken' : 'has_other_wallet', claimMessage(claim, 'business'))
        await kv.set(bizKey, bizAddr)
        return res.status(200).json({ success: true, address: found.address })
      }
      // Where the money for a NEW card must go (no card yet). An account with its own personal and business sides names its address and reads only this side's balance.
      case 'card-fund-target': {
        if (!ownerPin) return res.status(200).json({ success: true, same: true })
        const [addr, bal] = await Promise.all([
          get<Record<string, unknown>>(`/wallets/${gid}/addresses`).catch(() => ({} as Record<string, unknown>)),
          get<Record<string, unknown>>(`/wallets/${gid}/balance?accountType=${kind}`).catch(() => null),
        ])
        const to = readArc(addr)
        const have = bal ? Number(bal.arcUsdc ?? bal.onchainUsdc) : NaN
        if (!to || !ADDR.test(to)) return fail(res, 502, 'funding_address_missing', 'We could not find where to send the money for this card. Nothing was sent.')
        return res.status(200).json({ success: true, same: false, arc: to, arcUsdc: Number.isFinite(have) ? have : 0 })
      }
      case 'card-quote': {
        const act = str(b.kind, 8) === 'topup' ? 'topup' : 'issue'
        const amount = Number(b.amountUsd)
        if (!(amount >= CARD_MIN_USD) || amount > 10_000) return fail(res, 400, 'bad_request', `The smallest amount is $${CARD_MIN_USD}.`)
        return res.status(200).json(await post('/global/cards/quote', { userId: gid, action: act, cardType: str(b.cardType, 12) === 'disposable' ? 'disposable' : 'virtual', loadAmountUsd: amount }))
      }
      case 'card-issue': {
        const amount = Number(b.amountUsd), attempt = str(b.attemptId, 64)
        // Moving money on a card needs the PIN, whatever kind of wallet it is: the owner's account sends its own PIN on to Proxim, a customer wallet is checked against NAN's record.
        const rawPin = str(b.pin, 12)
        if (!PIN.test(rawPin)) return fail(res, 400, 'bad_pin', ownerPin ? 'Enter your business account PIN.' : 'Enter your PIN.')
        const gate = await pinGate(rawPin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const pin = gate.send
        if (!(amount >= CARD_MIN_USD) || amount > 10_000) return fail(res, 400, 'bad_request', `The smallest amount is $${CARD_MIN_USD}.`)
        if (!(await allow(`ci:${gid}`, 10, 3600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const cardName = str(b.cardName, 40).replace(/[^\w .'-]/g, '')
        // The 3% NAN fee comes first: no fee paid, no card.
        const feeAttempt = feeAttemptId('issue', 'new', amount, attempt)
        const fromHeld = str(b.fundFrom, 8) === 'held'
        const feeTaken = await takeCardFee(kv as unknown as FeeKv, { address, gid, kind, feeAttempt, amount, held: fromHeld, pin, scope: feeScope, creation: true, singleUse: str(b.cardType, 12) === 'disposable' })
        if (!feeTaken.ok) return fail(res, feeTaken.status, feeTaken.code, feeTaken.message)
        // One key per attempt (sent by the screen): a retry after a timeout replays the first request instead of making a second card.
        const issueKey = /^[A-Za-z0-9]{16,64}$/.test(attempt) ? `card_nan_${gid}_${attempt}` : `card_nan_${gid}_${crypto.randomUUID()}`
        const issueBody = { userId: gid, ...(pin ? { pin } : {}), cardType: str(b.cardType, 12) === 'disposable' ? 'disposable' : 'virtual', loadAmountUsd: amount, ...(cardName ? { cardName } : {}) }
        // The owner's account has a personal and a business side: say which one pays, so a business card is never paid from the personal side.
        // If Proxim does not accept that field for cards, the same request is asked once more without it (nothing was made the first time).
        const made = await (ownerPin
          ? post<Record<string, unknown>>('/global/cards/issue', { ...issueBody, accountType: kind }, issueKey).catch(e => {
              if (e instanceof ProximError && (e.status === 400 || e.status === 422) && /accountType|account_type|unknown|unrecognized|not allowed|additional/i.test(`${e.message} ${(e.fields ?? []).join(' ')}`)) return post<Record<string, unknown>>('/global/cards/issue', issueBody, `${issueKey}_n`)
              throw e
            })
          : post<Record<string, unknown>>('/global/cards/issue', issueBody, issueKey)).catch(e => refundOnRefusal(kv as unknown as FeeKv, address, feeAttempt, e, feeTaken.how, gid, feeScope))
        // Keep the new card's id, so it still shows if Proxim's list leaves it out.
        const madeId = findCardId(made)
        if (!madeId) console.warn(`[proxim-customer] card issued but no card id in the reply; fields: ${isObj(made) ? Object.keys(made).join(',').slice(0, 160) : typeof made}`)
        if (madeId && ID.test(madeId)) await logCardEntry(kv as unknown as LogKv, gid, madeId, `issue_${/^[A-Za-z0-9]{16,64}$/.test(attempt) ? attempt : madeId}`, 'issue', amount)
        c.lastIssue = isObj(made) ? Object.keys(made).join(',').slice(0, 80) : ''
        if (madeId && ID.test(madeId)) c.cardIds = [...(c.cardIds ?? []).filter(x => x !== madeId), madeId].slice(-20)
        await kv.set(ckey(address, kind), JSON.stringify(c)).catch(() => undefined)
        await gate.done()
        return res.status(200).json({ ...(isObj(made) ? made : {}), ...(madeId ? { cardId: madeId } : {}) })
      }
    }

    // Everything past this point acts on one card: make sure it is this person's card first.
    const cardId = str(b.cardId, 128)
    /** The account the card sits under: the person's own, or the owner account ("me") for a card made there. */
    let cuid: number | string = gid
    if (!ID.test(cardId)) return fail(res, 400, 'bad_request', 'Unknown card.')
    if (proximEnvironment() === 'live') {
      const { cards: list } = await findCards()
      const mine = list.find(x => x.cardId === cardId)
      if (!mine) return fail(res, 404, 'not_found', 'We could not find that card.')
      if (mine.owner) cuid = mine.owner
    }
    switch (action) {
      // Where the money for this card must go. A card made on the owner account ("me") is loaded from THAT account's balance, so a top-up has to be funded there:
      // sending it to this account's own address would leave the card short ("Insufficient balance") with the money sitting in the wrong place.
      case 'card-funding': {
        // An account that has its own personal and business sides (the owner's) always says exactly where to send, and reads only THIS side's balance
        // (business money is never counted with personal money, and the other way round).
        if (String(cuid) === String(gid) && !ownerPin) return res.status(200).json({ success: true, same: true })
        const [addr, bal] = await Promise.all([
          get<Record<string, unknown>>(`/wallets/${cuid}/addresses`).catch(() => ({} as Record<string, unknown>)),
          get<Record<string, unknown>>(`/wallets/${cuid}/balance${ownerPin ? `?accountType=${kind}` : ''}`).catch(() => null),
        ])
        const to = readArc(addr)
        const have = bal ? Number(bal.arcUsdc ?? bal.onchainUsdc) : NaN
        if (!to || !ADDR.test(to)) return fail(res, 502, 'funding_address_missing', 'We could not find where to send the money for this card. Nothing was sent.')
        return res.status(200).json({ success: true, same: false, arc: to, arcUsdc: Number.isFinite(have) ? have : 0 })
      }
      case 'card-topup': {
        const amount = Number(b.amountUsd), attempt = str(b.attemptId, 64)
        // Moving money on a card needs the PIN, whatever kind of wallet it is: the owner's account sends its own PIN on to Proxim, a customer wallet is checked against NAN's record.
        const rawPin = str(b.pin, 12)
        if (!PIN.test(rawPin)) return fail(res, 400, 'bad_pin', ownerPin ? 'Enter your business account PIN.' : 'Enter your PIN.')
        const gate = await pinGate(rawPin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const pin = gate.send
        if (!(amount >= CARD_MIN_USD) || amount > 10_000) return fail(res, 400, 'bad_request', `The smallest amount is $${CARD_MIN_USD}.`)
        const feeAttempt = feeAttemptId('topup', cardId, amount, attempt)
        const feeTaken = await takeCardFee(kv as unknown as FeeKv, { address, gid, kind, feeAttempt, amount, held: str(b.fundFrom, 8) === 'held', pin, scope: feeScope })
        if (!feeTaken.ok) return fail(res, feeTaken.status, feeTaken.code, feeTaken.message)
        // The owner's account has a personal side and a business side. Say which one pays, so a business card is never paid from the personal side.
        // If Proxim does not accept that field for cards, the same top-up is asked once more without it (nothing moved the first time).
        const topKey = /^[A-Za-z0-9]{16,64}$/.test(attempt) ? `topup_nan_${gid}_${attempt}` : `topup_nan_${gid}_${crypto.randomUUID()}`
        const topBody = { userId: cuid, ...(pin ? { pin } : {}), amountUsd: amount }
        const topped = await (ownerPin
          ? post(`/global/cards/${cardId}/topup`, { ...topBody, accountType: kind }, topKey).catch(e => {
              if (e instanceof ProximError && (e.status === 400 || e.status === 422) && /accountType|account_type|unknown|unrecognized|not allowed|additional/i.test(`${e.message} ${(e.fields ?? []).join(' ')}`)) return post(`/global/cards/${cardId}/topup`, topBody, `${topKey}_n`)
              throw e
            })
          : post(`/global/cards/${cardId}/topup`, topBody, topKey)).catch(e => refundOnRefusal(kv as unknown as FeeKv, address, feeAttempt, e, feeTaken.how, gid, feeScope))
        // A top-up Proxim has accepted but not settled is shown as pending until its "card.topup.completed" arrives.
        const topWord = isObj(topped) ? String(topped.status ?? '').toLowerCase() : ''
        await logCardEntry(kv as unknown as LogKv, gid, cardId, `topup_${/^[A-Za-z0-9]{16,64}$/.test(attempt) ? attempt : crypto.randomUUID()}`, 'topup', amount, /pend|process|initiat|queue|await|hold|review/.test(topWord) ? 'pending' : undefined)
        await gate.done()
        return res.status(200).json(topped)
      }
      case 'card-details': {
        // Card details always need the PIN. The owner's account uses its Proxim PIN; a customer wallet is checked against NAN's own record of the PIN.
        const pin = str(b.pin, 12)
        if (!PIN.test(pin)) return fail(res, 400, 'bad_pin', ownerPin ? 'Enter your business account PIN.' : 'Enter your PIN.')
        if (!(await allow(`cd:${gid}`, 10, 600))) return fail(res, 429, 'rate_limited', 'Too many attempts. Please try again later.')
        const gate = await pinGate(pin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        // Straight through to the browser. Never stored, never logged.
        const shown = { success: true, card: { cardId, ...readCardSecrets(await post<unknown>(`/global/cards/${cardId}/details`, { userId: cuid, ...(gate.send ? { pin: gate.send } : {}) })) } }
        await gate.done()
        return res.status(200).json(shown)
      }
      case 'card-unload': {
        // Moves the unused dollars back to the person's balance without closing the card.
        const attempt = str(b.attemptId, 64), reason = str(b.reason, 80).replace(/[^\w .,'#-]/g, '')
        // Moving money on a card needs the PIN, whatever kind of wallet it is: the owner's account sends its own PIN on to Proxim, a customer wallet is checked against NAN's record.
        const rawPin = str(b.pin, 12)
        if (!PIN.test(rawPin)) return fail(res, 400, 'bad_pin', ownerPin ? 'Enter your business account PIN.' : 'Enter your PIN.')
        const gate = await pinGate(rawPin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const pin = gate.send
        // Optional: take only part of what is on the card, and/or put it straight into the person's own dollar account (instant, no fee) instead of the wallet.
        const partial = Number(b.partialUsd)
        const toUsdAccount = str(b.destination, 12) === 'usd_account'
        const unloaded = await post<unknown>(`/global/cards/${cardId}/unload`, { userId: cuid, ...(pin ? { pin } : {}), ...(Number.isFinite(partial) && partial > 0 && partial < 1_000_000 ? { amountUsd: Math.round(partial * 100) / 100 } : {}), ...(toUsdAccount ? { destination: 'usd_account' } : {}), ...(reason ? { reason } : {}) }, /^[A-Za-z0-9]{16,64}$/.test(attempt) ? `unload_nan_${gid}_${attempt}` : `unload_nan_${gid}_${crypto.randomUUID()}`)
        // The amount comes from Proxim's reply when it gives one; the screen's own figure is only a label for the history.
        const got = isObj(unloaded) ? Number(unloaded.amountUsd ?? unloaded.amount ?? unloaded.unloadedUsd) : NaN
        const hint = Number.isFinite(partial) && partial > 0 ? partial : Number(b.amountUsd)
        await logCardEntry(kv as unknown as LogKv, gid, cardId, `unload_${/^[A-Za-z0-9]{16,64}$/.test(attempt) ? attempt : crypto.randomUUID()}`, 'withdraw', Number.isFinite(got) && got > 0 ? got : Number.isFinite(hint) && hint > 0 && hint < 1_000_000 ? hint : 0)
        await gate.done()
        return res.status(200).json(unloaded)
      }
      case 'card-history': {
        // This card's own history, newest first: what Nαn logged, plus earlier top-ups from before it kept a log (only when the person has one card, because those rows name no card).
        const rows = await (kv as unknown as { lrange: (k: string, a: number, b: number) => Promise<unknown[]> }).lrange(`cardlog:${gid}:${cardId}`, 0, 99).catch(() => [])
        const logged = rows.map(r => { try { return (typeof r === 'string' ? JSON.parse(r) : r) as CardLogEntry } catch { return null } }).filter((e): e is CardLogEntry => !!e && typeof e.at === 'string')
        const known = new Set([...(c.cardIds ?? []), ...(ownerPin ? c.meCardIds ?? [] : []), cardId])
        const earlier = known.size <= 1 ? cardLoadEntries(await get<unknown>(`/wallets/${cuid}/transactions?limit=100`).catch(() => null), logged, kind) : []
        const entries = [...logged, ...earlier].sort((a, b) => b.at.localeCompare(a.at))
        return res.status(200).json({ success: true, entries })
      }
      case 'card-freeze': return res.status(200).json(await post(`/global/cards/${cardId}/freeze`, { userId: cuid }))
      case 'card-unfreeze': return res.status(200).json(await post(`/global/cards/${cardId}/unfreeze`, { userId: cuid }))
      // Proxim answers with its bank ledger (amounts in cents, `recipient.name`, `created` in ms). The screens get readable rows: purchases, refunds, declined and pending ones.
      case 'card-transactions': return res.status(200).json({ success: true, transactions: readCardTransactions(await get(`/global/cards/${cardId}/transactions?userId=${cuid}&limit=100`)) })
      case 'card-close': {
        // Moving money on a card needs the PIN, whatever kind of wallet it is: the owner's account sends its own PIN on to Proxim, a customer wallet is checked against NAN's record.
        const rawPin = str(b.pin, 12)
        if (!PIN.test(rawPin)) return fail(res, 400, 'bad_pin', ownerPin ? 'Enter your business account PIN.' : 'Enter your PIN.')
        const gate = await pinGate(rawPin)
        if (!gate.ok) return pinLocked ? fail(res, 429, 'pin_locked', PIN_LOCKED_MESSAGE) : fail(res, 401, 'wrong_pin', CUSTOMER_PIN_MESSAGE)
        const closed = (await proximRequest(`/global/cards/${cardId}?userId=${cuid}`, { method: 'DELETE' })).data
        if (c.cardIds?.includes(cardId)) { c.cardIds = c.cardIds.filter(x => x !== cardId); await kv.set(ckey(address, kind), JSON.stringify(c)).catch(() => undefined) }
        await gate.done()
        return res.status(200).json(closed)
      }
    }
    return fail(res, 400, 'unknown_action', 'Unknown action.')
  } catch (e) {
    // The partner could not find the wallet we hold for this person: say so, with the kind of id we hold (never its value), so it can be traced.
    if (e instanceof ProximError && /wallet.*not found|not found.*wallet/i.test(e.message)) {
      console.warn(`[proxim-customer] wallet not found for ${action}; id is ${typeof uid}, ${String(uid).length} chars`)
      return fail(res, 404, 'wallet_not_found', `We could not find your payments account (id: ${typeof uid}, ${String(uid).length} characters). Please try again, or contact support.`)
    }
    // Proxim cannot find this card (it was closed, or the id is an old one). Remember it, drop it from the lists, and say so plainly instead of asking again.
    if (e instanceof ProximError && e.status === 404 && /^card-/.test(action) && /card not found/i.test(e.message)) {
      const gone = str(b.cardId, 128)
      if (ID.test(gone)) {
        await kv.set(goneCardKey(gid, gone), '1', { ex: 3600 }).catch(() => undefined)
        const had = (c.cardIds ?? []).includes(gone) || (c.meCardIds ?? []).includes(gone)
        if (had) { c.cardIds = (c.cardIds ?? []).filter(x => x !== gone); c.meCardIds = (c.meCardIds ?? []).filter(x => x !== gone); await kv.set(ckey(address, kind), JSON.stringify(c)).catch(() => undefined) }
      }
      return fail(res, 404, 'card_gone', 'This card is no longer available. It may have been closed. Pull to refresh your cards.')
    }
    // A card call for a customer wallet carries no PIN, so a 401 there is never "wrong PIN".
    const cardNoPin = /^card-/.test(action) && !ownerPin && action !== 'card-details'
    return proximFail(res, e, !cardNoPin && ['card-issue', 'card-topup', 'card-unload', 'card-details', 'payout-send', 'naira-withdraw', 'move', 'net-withdraw'].includes(action), ownerPin)
  }
}
