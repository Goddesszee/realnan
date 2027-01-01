/** Turns the Proxim naira account and global accounts into one list the Accounts screen can show. */
import type { GlobalAccount, NairaStatus } from '../../lib/proxim-customer'
import { accountCurrencyOpen, type AccountEntity } from '../../lib/account-currencies'

export interface Acct { code: string; title: string; balance?: number; rows: Array<[string, string]>
  /** Comes from the global accounts (the full identity check), not from the dedicated naira account. */
  global?: boolean
  /** The bank has not issued the account details yet. */
  pending?: boolean }

/** Details Proxim sends that mean nothing to a person paying in (its own labels for the kind and rail of the account). Older saved accounts carry them too. */
const INTERNAL_ROW = /^(account (type|rail|id)|id|status|state|entity id|is (pending|inactive)|monthly fee)$/i

const rows = (pairs: Array<[string, string | undefined]>): Array<[string, string]> => pairs.filter((p): p is [string, string] => !!p[1])
const TITLES: Record<string, string> = { NGN: 'Naira', USD: 'US dollar', GBP: 'Pound', EUR: 'Euro', CAD: 'Canadian dollar', AED: 'Dirham', NGN2: 'Naira (full verification)', KES: 'Kenyan shilling', GHS: 'Ghana cedi', TZS: 'Tanzanian shilling', MXN: 'Mexican peso' }

export function buildAccounts(naira: NairaStatus | null, global: GlobalAccount[]): Acct[] {
  const out: Acct[] = []
  const va = naira?.virtualAccount
  if (va?.accountNumber) {
    out.push({ code: 'NGN', title: TITLES.NGN, balance: typeof va.balanceNgn === 'number' ? va.balanceNgn : undefined, rows: rows([['Bank', va.bankName], ['Account number', va.accountNumber], ['Account name', va.accountName]]) })
  }
  for (const a of global) {
    // The naira account that needs only a BVN or NIN and the global NGN account of a fully verified person come from two different providers. Both are kept:
    // the global one is listed as NGN2 when the dedicated one is already listed, and as NGN when it is the only one.
    const raw = a.currency.toUpperCase()
    const code = raw === 'NGN' && out.some(o => o.code === 'NGN' && o.rows.some(([k]) => k === 'Account number') && !o.global) ? 'NGN2' : raw
    const hasDetails = !!(a.accountNumber || a.iban || a.routingNumber || a.sortCode)
    // An account the bank is still reviewing is pending even when some details already came back: its coordinates are never shown or shared until it is active.
    const inReview = /pend|process|review|creat|inactive|submitted|await/i.test(a.status ?? '')
    const pending = inReview || (!hasDetails && /pend|process|review|creat/i.test(a.status ?? ''))
    const entry: Acct = {
      code, global: true, title: TITLES[code] ?? code, balance: typeof a.balance === 'number' ? a.balance : undefined, pending: pending || undefined,
      rows: inReview ? [] : rows([['Bank', a.bankName], ['Name', a.beneficiaryName], ['Account number', a.accountNumber], ['Routing number', a.routingNumber], ['Sort code', a.sortCode], ['IBAN', a.iban], ['SWIFT / BIC', a.swiftCode], ...(a.extra ?? []).filter(([k]) => !INTERNAL_ROW.test(k.trim())).map(([k, v]): [string, string] => [k, v]), ...(pending ? [['Status', 'Being set up by the bank. The details appear here once it is ready.'] as [string, string]] : [])]),
    }
    // Two accounts for one currency (for example the naira account and a second NGN one): an account with details replaces one without, and an empty one never replaces one with details.
    const at = out.findIndex(o => o.code === code)
    if (at === -1) out.push(entry)
    else if ((hasDetails && !inReview) || out[at].pending) out[at] = entry
  }
  return out
}

/**
 * The currencies to offer for opening. One naira account per person: once someone has a naira account of either kind (listed as NGN), the second kind (NGN2) is not offered.
 * A person who already holds both keeps seeing both, because an account that exists is never hidden.
 */
export const offerCodes = (codes: readonly string[], have: Record<string, unknown>, entity?: AccountEntity): string[] =>
  codes.filter(c => (c !== 'NGN2' || !have.NGN || !!have.NGN2) && (!!have[c] || canOffer(c, entity)))

/**
 * True when a currency can be opened now, so it is worth offering. One that cannot (paused by the partner bank, or not offered to this kind of account)
 * is hidden, so nobody taps "Open" and meets a refusal. The dedicated naira account (NGN, a BVN or NIN check) is its own flow and is always offered;
 * NGN2 is the global naira account, which follows the partner's pause. An account the person already has is kept by the callers, never hidden.
 */
export const canOffer = (code: string, entity?: AccountEntity): boolean =>
  code === 'NGN' ? true : code === 'NGN2' ? accountCurrencyOpen('NGN', entity) : accountCurrencyOpen(code, entity)

export const formatBalance = (code: string, n: number | undefined) =>
  n === undefined ? code : `${code} ${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
