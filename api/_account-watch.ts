/**
 * api/_account-watch.ts - NAN BOT's watch on account opening. Every time someone opens an account (a global account in another currency, or the
 * dedicated naira account) the owner gets a Telegram message with who it is, what kind of account it is and which currency. When opening fails, the
 * message also says what kind of error it was and the likely reasons, so it can be fixed without digging through logs.
 *
 * Messages never carry PINs, tokens, full account numbers or full wallet addresses. The customer's name, email and phone are included: this goes only to the
 * owner's own Telegram chat. Sending never throws and never slows or changes the account opening.
 */
import { botSend, shortAddr } from './_nan-bot.js'
import { contactDetails } from './_contacts.js'
import { ProximError } from './_proxim.js'

export interface AcctWatchCtx {
  address: string
  kind: 'personal' | 'business'
  currency: string
  /** The partner's id for this customer. */
  userId?: number | string
  /** The company's registered name, for a business account. */
  businessName?: string
  /** 'global' is an account in a currency (USD, GBP ...). 'naira' is the dedicated naira account. */
  route: 'global' | 'naira'
  /** True when the account belongs to the owner or is opened under the owner's own account (no Nαn fees). */
  ownerAccount?: boolean
  /** What the person pays, when known. */
  feeText?: string
}

export interface ErrorExplained { type: string; reasons: string[] }

/** Turns an error from the partner (or from Nαn's own checks) into a plain type and the most likely reasons. */
export function explainOpenError(e: unknown, currency = ''): ErrorExplained {
  const fromPartner = e instanceof ProximError
  const status = e instanceof ProximError ? e.status : 0
  const code = e instanceof ProximError ? String(e.code ?? '') : ''
  const msg = e instanceof Error ? e.message : String(e ?? '')
  const text = `${code} ${msg}`.toLowerCase()
  const cur = currency ? `${currency} ` : ''
  if (code === 'partner_busy' || status === 503) return { type: 'Partner bank busy (503)', reasons: [`The bank behind ${cur}accounts is temporarily busy or down.`, 'Proxim rolls the account back, so the person can simply try again in a few minutes.', 'If it keeps happening for one currency, that currency may be paused at the bank. Check Proxim status.'] }
  if ((fromPartner && status === 0) || /timeout|timed out|abort|network|fetch failed|unreachable/.test(text)) return { type: 'No answer from Proxim (timeout)', reasons: ['Proxim did not answer in time, so the account may or may not have been made.', 'Check the person\'s accounts in the Proxim tab before they try again.', 'A slow network or a Proxim outage can cause this.'] }
  if (status === 429 || /rate.?limit|too many/.test(text)) return { type: 'Too many requests (429)', reasons: ['The person (or Nαn) asked too often in a short time.', 'It clears by itself; ask them to wait a few minutes.'] }
  if (/linked_read_only|read-only|read only/.test(text)) return { type: 'Linked account is read-only', reasons: ['The person linked an existing Proxim account with an emailed code, which can only show accounts, not open new ones.', 'Connect their own Proxim account from Admin, Proxim, or ask them to finish the full identity check.'] }
  if (/kyc|kyb|verif|identity|not approved|pending|compliance|unverified/.test(text) || status === 403) return { type: `Identity check not approved${status ? ` (${status})` : ''}`, reasons: ['The person\'s identity check (or business check) is not approved yet, or was rejected.', 'Open their record in the Proxim tab to see the check status and what is missing.', `Some currencies need a fully verified customer (photo ID), not only a BVN or NIN${cur ? ` (${currency})` : ''}.`] }
  if (/customer not found|user not found|not found/.test(text) || status === 404) return { type: 'Customer not found at the partner (404)', reasons: ['The partner has no customer matching this wallet yet (the wallet was not created, or the id could not be matched).', 'Their identity check may not have reached the partner. Check the Proxim tab for this person.', 'The key in use may belong to a different environment (test or live).'] }
  if (/currency|not supported|unavailable|not available|corridor/.test(text)) return { type: `${currency || 'This'} account not available`, reasons: ['Proxim does not provision this currency for this customer or region right now.', 'The currency may be paused, or the customer\'s country is not supported for it.'] }
  if (/insufficient|balance|fee/.test(text) || code === 'fee_not_covered') return { type: 'Opening fee could not be covered', reasons: ['The $1.00 opening fee was not paid or the held balance could not cover it.', 'The person can pay it from their wallet and try again.'] }
  if (/exists|already|duplicate|conflict/.test(text) || status === 409) return { type: 'Account already exists or is being made (409)', reasons: ['The person already has this account, or an earlier try is still being processed.', 'Check their accounts in the Proxim tab. One naira account per person is allowed.'] }
  if (status === 400 || status === 422) return { type: `Request refused by the partner (${status})`, reasons: ['Proxim refused the request: a detail is missing or in the wrong format (name, date of birth, address or document).', 'The reason Proxim gave is above. Fix that detail in the identity check and try again.'] }
  if (status === 401) return { type: 'Partner key refused (401)', reasons: ['The Proxim API key is wrong, expired or missing a feature (global accounts).', 'Check the key and its permissions in the Proxim portal.'] }
  if (status >= 500) return { type: `Partner error (${status})`, reasons: ['An error on Proxim\'s side.', 'It is usually short. If it keeps happening, tell Proxim with the time and the person\'s id.'] }
  return { type: 'Unknown error', reasons: ['The error did not match a known case. See the message above and the server log around this time.'] }
}

const label = (c: AcctWatchCtx) => c.route === 'naira' ? 'Naira account (dedicated, NGN)' : `${c.currency} global account`
const who = async (c: AcctWatchCtx): Promise<string[]> => {
  const d = await contactDetails(c.address)
  return [
    c.kind === 'business' ? `Business: ${c.businessName || '(name not saved)'}` : '',
    `Customer: ${d.fullName || '(name not saved)'}`,
    `Email: ${d.email || '(none)'}`,
    d.phone ? `Phone: ${d.phone}` : '',
    d.country ? `Country: ${d.country}` : '',
    `Identity check: ${d.status === 'none' ? 'not recorded' : d.status}`,
    `Wallet: ${shortAddr(c.address)}${c.userId !== undefined ? ` · Proxim id ${c.userId}` : ''}`,
  ]
}
const typeLine = (c: AcctWatchCtx) => `Account type: ${c.kind === 'business' ? 'Business' : 'Personal'} · ${label(c)}`

/** What the reply says about the new account, without numbers that identify it: the bank and the last four digits. */
function accountBit(reply: unknown): string {
  const o = reply && typeof reply === 'object' ? reply as Record<string, unknown> : {}
  const acc = (Array.isArray(o.accounts) ? o.accounts[0] : o.account ?? o) as Record<string, unknown> | undefined
  if (!acc || typeof acc !== 'object') return ''
  const bank = String(acc.bankName ?? acc.bank ?? '').slice(0, 40)
  const num = String(acc.accountNumber ?? acc.account_number ?? acc.iban ?? '')
  const last4 = num.replace(/\s+/g, '').slice(-4)
  return [bank, last4 ? `ending ${last4}` : ''].filter(Boolean).join(' · ')
}

export async function watchAccountOpened(c: AcctWatchCtx, reply?: unknown): Promise<void> {
  try {
    const bit = accountBit(reply)
    await botSend(`Account opened (${c.currency})`, [
      typeLine(c),
      ...(await who(c)),
      bit ? `Account: ${bit}` : '',
      c.ownerAccount ? 'Fees: none (owner account)' : c.feeText ? `Fees: ${c.feeText}` : '',
      `Time: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    ], { key: `acctopen:${c.address}:${c.kind}:${c.currency}`, quietSeconds: 60 })
  } catch { /* the watch never affects the account */ }
}

export async function watchAccountFailed(c: AcctWatchCtx, e: unknown): Promise<void> {
  try {
    const why = explainOpenError(e, c.currency)
    const status = e instanceof ProximError ? e.status : 0
    const code = e instanceof ProximError ? String(e.code ?? '') : ''
    const message = (e instanceof Error ? e.message : String(e ?? '')).replace(/\s+/g, ' ').slice(0, 220)
    await botSend(`Account NOT opened (${c.currency})`, [
      typeLine(c),
      ...(await who(c)),
      `Error type: ${why.type}`,
      `Message: ${message}${status ? ` [HTTP ${status}${code ? `, ${code}` : ''}]` : ''}`,
      'Possible reasons:',
      ...why.reasons.map(r => `- ${r}`),
      `Time: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    ], { key: `acctfail:${c.address}:${c.kind}:${c.currency}:${status}:${code}`, quietSeconds: 300 })
  } catch { /* the watch never affects the account */ }
}

// ── wallet session trouble ─────────────────────────────────────────────────────

export interface SessionTrouble {
  /** Short code for what went wrong, for example `missing_refresh_token`, `circle_refused` or `no_saved_session`. */
  reason: string
  /** The partner's own words or code, when there are any. */
  detail?: string
  address?: string
  email?: string
  /** How old the saved session is, in days, and how long since the person last used the app. */
  savedDaysAgo?: number
  activeDaysAgo?: number
  hasRefreshToken?: boolean
  hasDeviceId?: boolean
  /** How the account was made and how this visit signed in, so "never had a wallet session" can be told from "lost it". */
  methods?: string[]
  signedInWith?: string
  accountDaysOld?: number
}

const SESSION_REASONS: Record<string, string[]> = {
  no_saved_session: ['The server has no saved wallet session for this person.', 'They need to sign in once with their email code or Google, which saves one that is then renewed every few days.'],
  missing_refresh_token: ['The wallet session was saved without a refresh token, so it cannot be renewed after a reload.', 'Every payment then asks them to sign in again until they do a full email-code or Google sign-in.'],
  missing_device_id: ['The wallet session was saved without the browser\'s device id, so it cannot be renewed.', 'A full email-code or Google sign-in on this browser saves it again.'],
  circle_refused: ['Circle refused to renew the session: it is older than 14 days, was already renewed from another place, or its device id no longer matches.', 'They need to sign in again with their email code or Google. Check the code Circle gave above.'],
  circle_returned_nothing: ['Circle answered the renewal without a new session.', 'A fresh sign-in fixes it. If it repeats, tell Circle with the time and the person\'s wallet.'],
}

/** What the account's sign-in methods say about why there is no saved session. Pure, so it can be tested. */
export function noSessionCause(methods: string[]): string {
  if (methods.includes('circle')) return 'They have signed in with an email code or Google before, so a session was saved once: it was removed after sign-out or ended after a long gap, and a new sign-in saves it again.'
  return `This account was made with ${methods.join(', ') || 'another method'} and has never completed the email-code or Google step, so no wallet session was ever saved. This is not a lost session: they need that sign-in once.`
}

/** Tells the owner that a person's wallet session could not be renewed, which is what makes a payment ask them to sign in again. Never throws. */
export async function watchCircleSession(t: SessionTrouble): Promise<void> {
  try {
    const d = t.address ? await contactDetails(t.address) : { fullName: '', email: '', phone: '', country: '', status: 'none' }
    const email = d.email || t.email || '(none)'
    await botSend('Wallet session needs a new sign-in', [
      `Customer: ${d.fullName || '(name not saved)'}`,
      `Email: ${email}`,
      d.phone ? `Phone: ${d.phone}` : '',
      t.address ? `Wallet: ${shortAddr(t.address)}` : '',
      `Reason: ${t.reason}${t.detail ? ` (${t.detail.replace(/\s+/g, ' ').slice(0, 200)})` : ''}`,
      `Saved refresh token: ${t.hasRefreshToken === undefined ? 'unknown' : t.hasRefreshToken ? 'yes' : 'NO'} · device id: ${t.hasDeviceId === undefined ? 'unknown' : t.hasDeviceId ? 'yes' : 'NO'}`,
      t.savedDaysAgo !== undefined ? `Session last saved: ${t.savedDaysAgo} day(s) ago${t.activeDaysAgo !== undefined ? ` · last active ${t.activeDaysAgo} day(s) ago` : ''}` : '',
      t.methods ? `Account made with: ${t.methods.join(', ') || 'unknown'}${t.signedInWith ? ` · this visit signed in with: ${t.signedInWith}` : ''}${t.accountDaysOld !== undefined ? ` · account is ${t.accountDaysOld} day(s) old` : ''}` : '',
      'Possible reasons:',
      ...(t.reason === 'no_saved_session' && t.methods ? [noSessionCause(t.methods)] : []).map(r => `- ${r}`),
      ...(SESSION_REASONS[t.reason] ?? ['See the reason above.']).map(r => `- ${r}`),
    ], { key: `circlesess:${t.address ?? email}:${t.reason}`, quietSeconds: 3600 })
  } catch { /* the watch never affects sign-in */ }
}
