import { cleanMessage } from './clean-error'
import { setWorkspaceNow } from './workspace-now'
import { fetchWithTimeout } from './fetch-timeout'
/** Client for the Proxim customer features: wallet, naira account, global accounts, virtual USD cards (server: api/_proxim-customer.ts). */

export class CustomerError extends Error {
  code?: string
  retryAfterSeconds?: number
  /** Fields Proxim says are missing (a 422), for example person.id_expiry_date. */
  validations?: string[]
  /** Which identity check to patch with just the missing fields (never post the check again). */
  patchWith?: 'kyc' | 'kyb'
  /** The person already has a Proxim identity and can link it with an email code. */
  canLinkWithOtp?: boolean
}

export interface VirtualCard { cardId: string; cardName?: string; cardholderName?: string; cardType?: string; last4?: string; status?: string; availableUsd?: number }
export interface CardDetails {
  cardId: string; name?: string; status?: string; number?: string; cvv?: string
  expirationMonth?: string; expirationYear?: string; cardholderName?: string; availableUsd?: number
  billing?: { line1?: string; city?: string; state?: string; postalCode?: string; country?: string }
}
export interface CardTx {
  id: string; merchant?: string; amountUsd?: number; status?: string; createdAt?: string
  /** What it was, and whether money came onto the card ('+') or went off it ('-'). */
  kind?: 'purchase' | 'refund' | 'topup' | 'withdraw' | 'fee'; sign?: '+' | '-'
  /** The amount in its own currency when it was not dollars. */
  amount?: number; currency?: string
  /** Why a payment was refused, when Proxim says. */
  reason?: string
}
/** A top-up, a withdrawal or the card being made, from the card's own history. */
export interface CardLogEntry { id: string; type: 'issue' | 'topup' | 'withdraw' | 'freeze' | 'unfreeze' | 'close'; amountUsd: number; at: string; status?: 'pending' | 'failed' }
export interface GlobalAccount {
  id: string; currency: string; bankName?: string; beneficiaryName?: string; accountNumber?: string
  routingNumber?: string; sortCode?: string; iban?: string; swiftCode?: string; status?: string; balance?: number
  /** Other deposit details Proxim sent (for example a bank address or reference), as label and value. */
  extra?: Array<[string, string]>
}
export interface NairaStatus {
  kycStatus?: string; verified?: boolean; hasVirtualAccount?: boolean
  /** The person already has a naira account number from the full identity check (a global NGN account), so a second one is never offered. */
  globalNgn?: boolean
  virtualAccount?: { bankName?: string; accountNumber?: string; accountName?: string; status?: string; balanceNgn?: number }
  /** The bank could not issue the account yet: it was asked once and is not asked again until this time. */
  provisioning?: { currencies: string[]; nextAt: number }
}

/**
 * A person can have a personal and a business account on one NAN wallet. The workspace that is open on this device decides which one every
 * screen and every call uses (callCustomer sends it as `accountKind`). The choice is kept on this device per wallet, so a reload stays where
 * the person was, and the Home header always shows which workspace is open.
 */
export type AccountKind = 'personal' | 'business'
const openKind = new Map<string, AccountKind>()
const kindListeners = new Set<() => void>()
const kindStoreKey = (address: string) => `nan_workspace:${address.toLowerCase()}`
export const getKind = (address: string): AccountKind => {
  const key = address.toLowerCase()
  const known = openKind.get(key)
  if (known) return known
  let saved: AccountKind = 'personal'
  try { if (localStorage.getItem(kindStoreKey(address)) === 'business') saved = 'business' } catch { /* private mode: personal */ }
  openKind.set(key, saved)
  setWorkspaceNow(saved)
  return saved
}
export const setKind = (address: string, kind: AccountKind) => {
  openKind.set(address.toLowerCase(), kind)
  setWorkspaceNow(kind)
  try { if (kind === 'business') localStorage.setItem(kindStoreKey(address), 'business'); else localStorage.removeItem(kindStoreKey(address)) } catch { /* private mode: kept in memory only */ }
  kindListeners.forEach(l => l())
}
/** Everything one person leaves in this phone's storage outside the main saved state: queued sends, saved recipients, drafts, names, balances. */
const PERSONAL_KEYS = /^(nan_workspace:|nan_prox_bal:|nan_biz_name:|nan_bank_recents|nan_identity:|nan_ramp_orders:|nan_card_fee_pending:|nan-offline-queue-v1$|nan-send-queue-v1$|nan_counterparty_names_v1$|nan-push-address-v2$|nan_avatar_v1$|nan_profile_pending$|nan_chat_synced_at$|nan_proxim_onramp$|nan_safe_contact$|nan_ramp_active$|nan_safe_pending$|nan-support-chat$|nan_agent_prefill$|nan_open_send_card$|nan_send_prefill$|nan_name_prompt_shown$|nan_highlight_invoice$|nan_pending_ref$)/

/** Signing out or another account signing in: forget which workspace was open and everything saved for the last person on this phone, so the next one starts clean. */
export const forgetWorkspaces = (): void => {
  openKind.clear()
  setWorkspaceNow('personal')
  try {
    const drop: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? ''
      if (PERSONAL_KEYS.test(k)) drop.push(k)
    }
    drop.forEach(k => localStorage.removeItem(k))
  } catch { /* private mode: nothing was kept */ }
  kindListeners.forEach(l => l())
}
export const subscribeKind = (l: () => void) => { kindListeners.add(l); return () => { kindListeners.delete(l) } }

const TOKEN_KEY = 'nan_proxim_token'
const keyFor = (address: string) => `${TOKEN_KEY}:${address.toLowerCase()}`

/** The device token that unlocks this wallet's Proxim features. Kept on this device only. */
export const getToken = (address: string): string => { try { return localStorage.getItem(keyFor(address)) ?? '' } catch { return '' } }
export const setToken = (address: string, token: string) => { try { if (token) localStorage.setItem(keyFor(address), token); else localStorage.removeItem(keyFor(address)) } catch { /* private mode */ } }

/** How long to wait before asking again while Proxim converts held money (it says "about 20 seconds"). Kept between 5 and 30 seconds. */
const settleWaitMs = (seconds?: number) => Math.min(30, Math.max(5, Number(seconds) || 20)) * 1000

/**
 * Calls the server. When Proxim answers 202 `bridge_settling` (held money is still turning into USDC, nothing was sent yet), the same request is made again
 * after about 20 seconds, up to `settleRetries` times, with the same attempt id so it can never be done twice. `onSettling` lets a screen say so while it waits.
 */
export async function callCustomer<T = Record<string, unknown>>(address: string, action: string, params: Record<string, unknown> = {}, opts: { settleRetries?: number; onSettling?: (seconds: number) => void } = {}): Promise<T> {
  for (let tried = 0; ; tried++) {
    try { return await callCustomerOnce<T>(address, action, params) } catch (e) {
      if (!(e instanceof CustomerError) || e.code !== 'bridge_settling' || tried >= (opts.settleRetries ?? 2)) throw e
      const wait = settleWaitMs(e.retryAfterSeconds)
      opts.onSettling?.(Math.round(wait / 1000))
      await new Promise(res => setTimeout(res, wait))
    }
  }
}

async function callCustomerOnce<T = Record<string, unknown>>(address: string, action: string, params: Record<string, unknown> = {}): Promise<T> {
  const r = await fetchWithTimeout('/api/proxim-customer', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    // accountKind is the account that is open on this screen; a call can name the other one on purpose.
    body: JSON.stringify({ action, address, token: getToken(address), accountKind: getKind(address), ...params }),
  }, 60_000)
  const j = await r.json().catch(() => ({})) as T & { success?: boolean; error?: string; code?: string; retryAfterSeconds?: number; validations?: string[]; patchWith?: 'kyc' | 'kyb'; canLinkWithOtp?: boolean }
  if (!r.ok || j.success === false) {
    const e = new CustomerError(cleanMessage(j.error ?? `Request failed (${r.status})`))
    e.code = j.code
    e.retryAfterSeconds = j.retryAfterSeconds
    if (Array.isArray(j.validations)) e.validations = j.validations
    if (j.patchWith === 'kyc' || j.patchWith === 'kyb') e.patchWith = j.patchWith
    if (j.canLinkWithOtp === true) e.canLinkWithOtp = true
    throw e
  }
  return j
}

export interface CustomerStatus { configured: boolean; environment: string; /** Why it is off, when the server says: "no_key" or "no_storage". Absent when it could not be reached. */ reason?: string; reachable: boolean }
let statusCache: { at: number; value: CustomerStatus } | null = null
/**
 * Whether the payment features are switched on. One slow or failed answer must never read as "off": the check is tried up to three times, and a
 * server that could not be reached at all is reported as `reachable: false` (the screens then let the person carry on and the real call decides).
 */
export async function fetchCustomerStatus(): Promise<CustomerStatus> {
  if (statusCache && Date.now() - statusCache.at < 30_000 && statusCache.value.configured) return statusCache.value
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetchWithTimeout('/api/proxim-customer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'status' }) }, 12_000)
      const j = await r.json() as { success?: boolean; configured?: boolean; environment?: string; reason?: string }
      if (r.ok && typeof j.configured === 'boolean') {
        const value: CustomerStatus = { configured: j.configured, environment: j.environment ?? 'none', reason: j.reason, reachable: true }
        statusCache = { at: Date.now(), value }
        return value
      }
    } catch { /* try again */ }
    await new Promise(res => setTimeout(res, 400 * (i + 1)))
  }
  return { configured: true, environment: 'none', reachable: false }
}

export interface DeviceRow { id: string; label: string; at: number; current: boolean }

/** Lets this device in: asks for a one-time message, has the wallet prove it owns it, and keeps the code the server hands back. */
export async function unlockThisDevice(address: string, prove: (message: string) => Promise<Record<string, unknown>>, label: string): Promise<void> {
  const ch = await callCustomer<{ message: string }>(address, 'device-challenge')
  const proof = await prove(ch.message)
  const j = await callCustomer<{ token: string }>(address, 'device-unlock', { proof, label })
  setToken(address, j.token)
}
export const listDevices = (address: string) => callCustomer<{ devices: DeviceRow[] }>(address, 'device-list').then(r => r.devices)
export const removeDevice = (address: string, deviceId: string) => callCustomer(address, 'device-remove', { deviceId })

/** Creates the Proxim wallet with the person's chosen PIN and keeps the device token. Returns the wallet's Arc address. */
export async function activateCustomer(address: string, pin: string): Promise<string> {
  const j = await callCustomer<{ token: string; arcAddress: string }>(address, 'activate', { pin, accountKind: 'personal' })
  setToken(address, j.token)
  return j.arcAddress
}

/** Sets a new four-digit PIN. A wallet that already has one must give the current PIN. */
export async function pinStatus(address: string): Promise<{ hasPin: boolean; owner: boolean }> {
  const r = await callCustomer<{ hasPin?: boolean; owner?: boolean }>(address, 'pin-status')
  return { hasPin: !!r.hasPin, owner: !!r.owner }
}

export async function linkCard(address: string, cardId: string): Promise<void> {
  await callCustomer(address, 'card-link', { cardId })
}

export async function changePin(address: string, newPin: string, currentPin?: string): Promise<void> {
  await callCustomer(address, 'pin-change', { newPin, ...(currentPin ? { currentPin } : {}) })
}

/**
 * A reference for one money-moving tap (card issue, card top-up). Keep the same one while retrying after a timeout, so Proxim replays the first
 * request instead of charging twice. Take a new one after a reply that says nothing was done, and after success.
 */
export const newAttemptId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('')
/** True when the failure gave no answer (timeout or network), so the same attempt reference must be reused on retry. */
export const attemptIsOpen = (e: unknown): boolean => !(e instanceof CustomerError) || !e.code || /timeout|unreachable/i.test(e.code)

export const money = (n: number | undefined) => `$${(Number(n) || 0).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Reports a recipient the person believes is fraudulent to Proxim's shared fraud registry. Moves no money. */
export type ReportCategory = 'scam' | 'impersonation' | 'phishing' | 'non_delivery' | 'unauthorized' | 'investment_fraud' | 'other'
export async function reportRecipient(address: string, a: { type: 'bank'; bankCode: string; accountNumber: string; accountName?: string; category: ReportCategory; description?: string; reference?: string }): Promise<void> {
  await callCustomer(address, 'risk-report', { ...a })
}

/** Pays a Nigerian bank from the person's NAN balance with their PIN. The same attemptId can be retried safely: it never pays twice. */
export interface BalancePayoutArgs {
  institution: string; accountIdentifier: string; bankName: string; accountName?: string; memo?: string
  amountUsdc?: number; amountNgn?: number; pin: string; attemptId: string
  /** Let Proxim convert held fiat to USDC when the on-chain balance is short. */
  autoConvert?: boolean
}
export async function payBankFromBalance<O = Record<string, unknown>>(address: string, a: BalancePayoutArgs): Promise<O> {
  const j = await callCustomer<{ order: O }>(address, 'naira-payout', { ...a })
  return j.order
}

/** Pays a Nigerian bank from the naira held in the person's own naira account, with their PIN. Same retry rule as payBankFromBalance. */
export interface AccountWithdrawArgs {
  institution: string; accountIdentifier: string; bankName: string; accountName?: string; memo?: string
  amountNgn: number; pin: string; attemptId: string
}
export async function payBankFromNairaAccount<O = Record<string, unknown>>(address: string, a: AccountWithdrawArgs): Promise<O> {
  const j = await callCustomer<{ order: O }>(address, 'naira-withdraw', { ...a })
  return j.order
}

/** Which accounts this person has set up. Always asked from the personal account, which exists first. */
export async function fetchKinds(address: string): Promise<{ business: boolean }> {
  const j = await callCustomer<{ business?: boolean }>(address, 'kinds', { accountKind: 'personal' })
  return { business: j.business === true }
}

/** Opens the business account with its own PIN. It uses the same device unlock as the personal account. Returns its Arc address. */
export async function activateBusiness(address: string, pin: string): Promise<string> {
  const j = await callCustomer<{ arcAddress: string }>(address, 'activate', { pin, accountKind: 'business' })
  return j.arcAddress
}

// ── Nαn wallets hold the money; the partner only runs bank accounts and cards ────────────────────────────────
// Whatever lands on the partner's side (a bank deposit, a card refund, money from another network) is moved on to the person's own Nαn wallet
// by itself. The destination is decided by the server, so the app cannot send it anywhere else.
export interface SettleResult { settled: number; pending?: boolean; reason?: string; converted?: string[] }
const settleTimes = new Map<string, number>()
const settling = new Set<string>()

// About $5 in each currency, a little low on purpose: this only decides when to ask. The server checks the real rate and the partner's $5 minimum (CONVERT_MIN_USD).
const SETTLE_MIN: Record<string, number> = { USD: 5, EUR: 4, GBP: 3.5, CAD: 6, AED: 17, MXN: 80, NGN: 7000, KES: 600, GHS: 50, TZS: 11000 }
/** True when the partner holds enough (USDC, or a currency worth converting) for a move to the wallet to be worth asking for. */
export const worthSettling = (arcUsdc: number, fiatHeld: Record<string, number> = {}): boolean =>
  arcUsdc >= 0.25 || Object.entries(fiatHeld).some(([code, v]) => v >= (SETTLE_MIN[code] ?? 1))

/** Moves what the partner holds for this account to the person's own Nαn wallet. Never throws: a failed try is simply made again later. */
export async function settleToWallet(address: string, kind: AccountKind, everyMs = 45_000): Promise<SettleResult> {
  const key = `${address.toLowerCase()}:${kind}`
  if (settling.has(key) || Date.now() - (settleTimes.get(key) ?? 0) < everyMs) return { settled: 0, reason: 'recent' }
  settling.add(key); settleTimes.set(key, Date.now())
  try {
    const r = await callCustomer<SettleResult & { success?: boolean }>(address, 'settle', { accountKind: kind }, { settleRetries: 0 })
    return { settled: Number(r.settled) || 0, pending: r.pending === true, reason: r.reason, converted: r.converted }
  } catch (e) {
    // Converting is still under way (202): try again shortly. Anything else is quietly left for the next read.
    if (e instanceof CustomerError && e.code === 'bridge_settling') { settleTimes.set(key, Date.now() - everyMs + 15_000); return { settled: 0, pending: true } }
    return { settled: 0, reason: 'failed' }
  } finally { settling.delete(key) }
}

/** Tells the server a payment is about to fund itself from the wallet, so the money sent over is not swept straight back. Safe to ignore if it fails. */
export async function holdSettling(address: string, kind: AccountKind): Promise<void> {
  settleTimes.set(`${address.toLowerCase()}:${kind}`, Date.now() + 9 * 60_000)
  await callCustomer(address, 'settle-hold', { accountKind: kind }).catch(() => undefined)
}

export const checkNaira = (address: string) => callCustomer<{ report: Record<string, unknown> }>(address, 'naira-check').then(r => r.report)
