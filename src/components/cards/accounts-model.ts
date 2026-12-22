/** Turns the Proxim naira account and global accounts into one list the Accounts screen can show. */
import type { GlobalAccount, NairaStatus } from '../../lib/proxim-customer'

export interface Acct { code: string; title: string; balance?: number; rows: Array<[string, string]> }

const rows = (pairs: Array<[string, string | undefined]>): Array<[string, string]> => pairs.filter((p): p is [string, string] => !!p[1])
const TITLES: Record<string, string> = { NGN: 'Naira', USD: 'US dollar', GBP: 'Pound', EUR: 'Euro', CAD: 'Canadian dollar', AED: 'Dirham' }

export function buildAccounts(naira: NairaStatus | null, global: GlobalAccount[]): Acct[] {
  const out: Acct[] = []
  const va = naira?.virtualAccount
  if (va?.accountNumber) {
    out.push({ code: 'NGN', title: TITLES.NGN, balance: typeof va.balanceNgn === 'number' ? va.balanceNgn : undefined, rows: rows([['Bank', va.bankName], ['Account number', va.accountNumber], ['Account name', va.accountName]]) })
  }
  for (const a of global) {
    const code = a.currency.toUpperCase()
    out.push({
      code, title: TITLES[code] ?? code, balance: typeof a.balance === 'number' ? a.balance : undefined,
      rows: rows([['Bank', a.bankName], ['Name', a.beneficiaryName], ['Account number', a.accountNumber], ['Routing number', a.routingNumber], ['Sort code', a.sortCode], ['IBAN', a.iban], ['SWIFT / BIC', a.swiftCode], ...(a.extra ?? []).map(([k, v]): [string, string] => [k, v])]),
    })
  }
  return out
}

export const formatBalance = (code: string, n: number | undefined) =>
  n === undefined ? code : `${code} ${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
