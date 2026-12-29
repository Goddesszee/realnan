/**
 * api/_fees-wallet.ts - getting Nαn's earnings out of the partner (Proxim) account and into the fee wallet.
 *
 * Fees in USDC that are not paid straight to the fee wallet on the chain land in the partner account (the account that owns the API key):
 * international, receive and account fees taken from a person's account, and naira fees (Proxim settles those in naira).
 *  - convertPartnerHeld   turns the money held there in naira and other currencies into USDC (needs the partner account PIN)
 *  - withdrawPartnerUsdc  sends USDC from the partner account to the fee wallet. The destination is fixed here, never taken from a request.
 *  - sweepFeesToWallet    the daily run that does both for everything, when the server has the partner PIN (FEES_SWEEP_PIN). Without it nothing runs by itself.
 */
import { feeWalletAddress } from './_card-fee.js'
import { ProximError, proximRequest } from './_proxim.js'
import { getRedis } from './_redis.js'
import { readFiatBalances } from './_proxim-balance.js'
import { addWithdrawn, partnerFeesUsd } from './_fee-ledger.js'

const OWNER_KEY = 'admin:partner:userid'
const asId = (v: unknown): number | null => { const n = Number(String(v ?? '').trim().replace(/\.0+$/, '')); return Number.isSafeInteger(n) && n !== 0 ? n : null }

/** The partner account's own id: what Proxim says for the key, else the one saved from the admin page, else PROXIM_OWNER_USER_ID. */
export async function partnerId(): Promise<number | null> {
  try {
    const me = (await proximRequest<Record<string, unknown>>('/auth/me')).data
    const n = asId(me.developerUserId ?? me.userId)
    if (n !== null) return n
  } catch { /* try the saved one */ }
  const kv = getRedis()
  const saved = kv ? asId(await kv.get(OWNER_KEY).catch(() => null)) : null
  return saved ?? asId(process.env.PROXIM_OWNER_USER_ID)
}

/** Saves the partner account id typed on the admin page, once Proxim confirms it can be read with this key. */
export async function savePartnerId(raw: unknown): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const id = asId(raw)
  if (id === null) return { ok: false, error: 'Enter the Proxim user id of the account that owns the key (a whole number).' }
  try { await proximRequest(`/wallets/${id}/balance`) } catch (e) {
    return { ok: false, error: `Proxim does not let this key use account ${id}${e instanceof ProximError ? ` (${e.status} ${e.code})` : ''}. Check the id.` }
  }
  const kv = getRedis(); if (kv) await kv.set(OWNER_KEY, String(id))
  return { ok: true, id }
}

export interface PartnerBalance { usdc: number | null; held: Record<string, number>; nairaVa: number }

const readBalance = (b: Record<string, unknown>): PartnerBalance => {
  const usdc = Number(b.arcUsdc ?? b.onchainUsdc ?? b.usdc)
  const va = Number(b.nairaVaBalanceNgn)
  return { usdc: Number.isFinite(usdc) ? usdc : null, held: readFiatBalances(b.fiatBalances), nairaVa: Number.isFinite(va) && va > 0 ? va : 0 }
}
// The admin pages ask for this on every refresh. A short memory keeps Proxim from being asked many times a minute, and a key that is
// missing a feature is not asked again for a few minutes (it would only be refused again, and each refusal shows in Proxim's error log).
const MEMORY_MS = 30_000, REFUSED_MS = 5 * 60_000
const seen = new Map<number, { at: number; value?: PartnerBalance; error?: unknown }>()
export const forgetPartnerBalance = () => seen.clear()

/**
 * The partner account's own balance. Proxim's own-account read (GET /accounts/me) is tried first, as its guide says, and the wallet read for the same
 * account is the fallback when that reply has no USDC figure.
 */
export async function partnerBalance(id: number): Promise<PartnerBalance> {
  const hit = seen.get(id)
  if (hit && Date.now() - hit.at < (hit.error ? REFUSED_MS : MEMORY_MS)) { if (hit.error) throw hit.error; if (hit.value) return hit.value }
  try {
    let value: PartnerBalance | null = null
    try {
      const me = (await proximRequest<Record<string, unknown>>('/accounts/me')).data
      const inner = [me.balance, me.balances, me.hybrid, me].find((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)) ?? me
      const r = readBalance(inner)
      if (r.usdc !== null) value = r
    } catch { /* fall back to the wallet read */ }
    if (!value) value = readBalance((await proximRequest<Record<string, unknown>>(`/wallets/${id}/balance`)).data)
    seen.set(id, { at: Date.now(), value })
    return value
  } catch (e) {
    // Only a refusal (a feature the key does not have) is remembered. A busy partner or a network blip is asked again next time.
    if (e instanceof ProximError && e.status === 403) seen.set(id, { at: Date.now(), error: e })
    throw e
  }
}

export interface ConvertResult { converted: string[]; problems: string[] }
/**
 * Converts what the partner account holds in naira and other currencies to USDC. Naira can sit in the dedicated naira account (rail "naira_va", at least ₦500)
 * or in a global pocket, so both are tried. One Idempotency-Key per currency, amount and hour, so a repeated tap never converts twice.
 */
export async function convertPartnerHeld(id: number, pin: string): Promise<ConvertResult> {
  const out: ConvertResult = { converted: [], problems: [] }
  const bal = await partnerBalance(id)
  const hour = Math.floor(Date.now() / 3_600_000)
  const run = async (label: string, body: Record<string, unknown>, amount: number) => {
    try {
      await proximRequest(`/wallets/${id}/convert`, { method: 'POST', idempotencyKey: `feeconv_${id}_${label}_${Math.floor(amount * 100)}_${hour}`, body: { ...body, pin } })
      out.converted.push(label)
    } catch (e) {
      out.problems.push(`${label}: ${e instanceof ProximError ? e.message.slice(0, 140) : 'failed'}`)
    }
  }
  for (const [currency, amount] of Object.entries(bal.held)) {
    if (!(amount > 0)) continue
    await run(currency, { currency, amountMajor: Math.floor(amount * 100) / 100 }, amount)
  }
  if (bal.nairaVa >= 500) await run('NGN naira account', { currency: 'NGN', accountRail: 'naira_va', amountMajor: Math.floor(bal.nairaVa) }, bal.nairaVa)
  forgetPartnerBalance()
  return out
}

/** Sends USDC from the partner account to the fee wallet. */
export async function withdrawPartnerUsdc(id: number, amount: number, pin: string): Promise<{ to: string }> {
  const to = feeWalletAddress()
  await proximRequest('/transfers', {
    method: 'POST', idempotencyKey: `feewd_${id}_${Math.round(amount * 100)}_${Math.floor(Date.now() / 600_000)}`,
    body: { fromUserId: id, toAddress: to, amountUsdc: amount, pin, autoConvert: true, narration: 'NAN fees to wallet' },
  })
  forgetPartnerBalance()
  return { to }
}

/** The daily run: everything the partner account holds goes to the fee wallet in USDC. Does nothing without FEES_SWEEP_PIN. Never throws. */
export async function sweepFeesToWallet(): Promise<{ ran: boolean; sentUsdc?: number; note?: string }> {
  try {
    const pin = (process.env.FEES_SWEEP_PIN ?? '').trim()
    if (!/^\d{4,8}$/.test(pin)) return { ran: false, note: 'FEES_SWEEP_PIN is not set' }
    const id = await partnerId()
    if (id === null) return { ran: false, note: 'partner account not found' }
    const min = Number(process.env.FEES_SWEEP_MIN_USD) > 0 ? Number(process.env.FEES_SWEEP_MIN_USD) : 10
    const kv = getRedis()
    if (!kv) return { ran: false, note: 'no store to read the fees from' }
    // Only the fees are moved. Anything else the partner account holds stays where it is.
    const fees = await partnerFeesUsd(kv as unknown as Parameters<typeof partnerFeesUsd>[0])
    if (fees.remaining < min) return { ran: true, sentUsdc: 0, note: `fees below $${min}` }
    const before = await partnerBalance(id)
    // Held money is converted only when the fees are more than the USDC already there.
    const heldTotal = Object.values(before.held).reduce((n, v) => n + (v > 0 ? 1 : 0), 0) + (before.nairaVa >= 500 ? 1 : 0)
    if (heldTotal > 0 && fees.remaining > (before.usdc ?? 0) + 0.01) await convertPartnerHeld(id, pin)
    forgetPartnerBalance()
    const after = await partnerBalance(id)
    const amount = Math.floor(Math.min(after.usdc ?? 0, fees.remaining) * 100) / 100
    if (amount < min) return { ran: true, sentUsdc: 0, note: `below $${min}` }
    const day = new Date().toISOString().slice(0, 10)
    await proximRequest('/transfers', { method: 'POST', idempotencyKey: `feesweep_${id}_${day}_${Math.round(amount * 100)}`, body: { fromUserId: id, toAddress: feeWalletAddress(), amountUsdc: amount, pin, autoConvert: true, narration: 'NAN fees to wallet' } })
    await addWithdrawn(kv as unknown as Parameters<typeof addWithdrawn>[0], amount)
    return { ran: true, sentUsdc: amount }
  } catch (e) { return { ran: false, note: e instanceof ProximError ? `${e.status} ${e.code}` : 'failed' } }
}
