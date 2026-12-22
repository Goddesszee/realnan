/** Turns the Proxim naira account and global accounts into one list the Accounts screen can show. */
import type { GlobalAccount, NairaStatus } from '../../lib/proxim-customer'

export interface Acct { code: string; title: string; balance?: number; rows: Array<[string, string]>
  /** The bank has not issued the account details yet. */
  pending?: boolean }

const rows = (pairs: Array<[string, string | undefined]>): Array<[string, string]> => pairs.filter((p): p is [string, string] => !!p[1])
const TITLES: Record<string, string> = { NGN: 'Naira', USD: 'US dollar', GBP: 'Pound', EUR: 'Euro', CAD: 'Canadian dollar', AED: 'Dirham', KES: 'Kenyan shilling', GHS: 'Ghana cedi', TZS: 'Tanzanian shilling', MXN: 'Mexican peso' }

export function buildAccounts(naira: NairaStatus | null, global: GlobalAccount[]): Acct[] {
  const out: Acct[] = []
  const va = naira?.virtualAccount
  if (va?.accountNumber) {
    out.push({ code: 'NGN', title: TITLES.NGN, balance: typeof va.balanceNgn === 'number' ? va.balanceNgn : undefined, rows: rows([['Bank', va.bankName], ['Account number', va.accountNumber], ['Account name', va.accountName]]) })
  }
  for (const a of global) {
    const code = a.currency.toUpperCase()
    const hasDetails = !!(a.accountNumber || a.iban || a.routingNumber || a.sortCode)
    const pending = !hasDetails && /pend|process|review|creat/i.test(a.status ?? '')
    const entry: Acct = {
      code, title: TITLES[code] ?? code, balance: typeof a.balance === 'number' ? a.balance : undefined, pending: pending || undefined,
      rows: rows([['Bank', a.bankName], ['Name', a.beneficiaryName], ['Account number', a.accountNumber], ['Routing number', a.routingNumber], ['Sort code', a.sortCode], ['IBAN', a.iban], ['SWIFT / BIC', a.swiftCode], ...(a.extra ?? []).map(([k, v]): [string, string] => [k, v]), ...(pending ? [['Status', 'Being set up by the bank. The details appear here once it is ready.'] as [string, string]] : [])]),
    }
    // Two accounts for one currency (for example the naira account and a second NGN one): an account with details replaces one without, and an empty one never replaces one with details.
    const at = out.findIndex(o => o.code === code)
    if (at === -1) out.push(entry)
    // The dedicated naira account is the one that pays into the wallet as USDC, so a global NGN account never replaces it.
    else if (code === 'NGN' && out[at].rows.some(([k]) => k === 'Account number')) continue
    else if (hasDetails || out[at].pending) out[at] = entry
  }
  return out
}

export const formatBalance = (code: string, n: number | undefined) =>
  n === undefined ? code : `${code} ${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
