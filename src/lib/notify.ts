/** In-app notifications with details, shown in the Notifications page: an account that is ready, an identity check, and similar. */
import { useAppStore } from '../store/appStore'
import type { GlobalAccount } from './proxim-customer'

const add = (title: string, body: string) => {
  try { useAppStore.getState().addLocalNotification({ type: 'system', title, body }) } catch { /* a notification must never break the flow */ }
}

const lines = (pairs: Array<[string, string | undefined]>) => pairs.filter((p): p is [string, string] => !!p[1]).map(([k, v]) => `${k}: ${v}`).join('\n')

/** "Your CAD account is ready" with the bank details on separate lines. */
export function notifyAccountReady(a: GlobalAccount): void {
  const code = String(a.currency ?? '').toUpperCase()
  add(`Your ${code} account is ready`, `${lines([
    ['Account name', a.beneficiaryName], ['Bank', a.bankName], ['Account number', a.accountNumber],
    ['Routing number', a.routingNumber], ['Sort code', a.sortCode], ['IBAN', a.iban], ['SWIFT/BIC', a.swiftCode],
  ])}\n\nReceive ${code} payments into this account.`)
}

export function notifyNairaReady(v: { bankName?: string; accountNumber?: string; accountName?: string }): void {
  if (!v.accountNumber) return
  add('Your NGN account is ready', `${lines([['Account name', v.accountName], ['Bank', v.bankName], ['Account number', v.accountNumber]])}\n\nReceive naira into this account.`)
}

export function notifyLinked(currencies: string[], naira: boolean): void {
  const names = [...(naira ? ['NGN'] : []), ...currencies]
  add('Accounts linked', names.length ? `Your verified accounts are linked: ${names.join(', ')}.\nOpen your Accounts list to see each account number. This link is read-only.` : 'Your account is linked. This link is read-only.')
}

export const notifyIdentitySent = (): void => add('Identity check sent', 'We sent your details for checking. Your progress is saved, and we will tell you here when you are approved.')

/** Tells the person once per wallet when their identity check is approved. */
export function notifyIdentityApproved(address: string): void {
  const key = `nan_kyc_approved_notified:${address.toLowerCase()}`
  try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1') } catch { /* private mode: notify anyway */ }
  add('You are verified', 'Your identity check is approved. Open your accounts to get each account number.')
}

// ── Bank deposits ────────────────────────────────────────────────────────────
/** One row of a bank account's history, as far as a deposit notice needs. */
export interface DepositRow { id: string; code: string; kind: 'credit' | 'debit'; amount: number; status: string; from?: string; note?: string }

const money = (code: string, amount: number): string => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(amount) } catch { return `${amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}` }
}

/**
 * Tells the person about money that reached a bank account (USD, EUR, naira...) since they last looked, once per deposit.
 * The first time an account is seen, what is already there is only remembered (so old deposits never arrive as a flood of alerts).
 * A deposit still pending is told when it lands. Each account and workspace keeps its own list. Never throws.
 */
export function notifyNewDeposits(address: string, kind: 'personal' | 'business', rows: DepositRow[]): void {
  try {
    if (!address) return
    const key = `nan_dep_seen:${address.toLowerCase()}:${kind}`
    const credits = rows.filter(r => r.kind === 'credit' && r.amount > 0 && !/pend|process|initiat|queue|await|wait|hold|review|submitted|in[_ ]?progress|fail|declin|reject|cancel|revers|expire/.test(r.status))
    const raw = localStorage.getItem(key)
    const seen = new Set<string>(raw ? (JSON.parse(raw) as string[]) : [])
    const fresh = raw === null ? [] : credits.filter(r => !seen.has(r.id))
    credits.forEach(r => seen.add(r.id))
    localStorage.setItem(key, JSON.stringify([...seen].slice(-400)))
    // A burst is one notice, so a busy day is not a flood.
    for (const r of fresh.slice(0, 4)) {
      const where = r.code === 'NGN' ? 'naira account' : `${r.code} account`
      try {
        useAppStore.getState().addLocalNotification({ type: 'payment', workspace: kind, title: `You received ${money(r.code, r.amount)}`, body: `Deposit into your ${where}${r.from ? `\nFrom: ${r.from}` : ''}${r.note ? `\nDetails: ${r.note}` : ''}` })
      } catch { /* a notification must never break the flow */ }
    }
    if (fresh.length > 4) {
      try { useAppStore.getState().addLocalNotification({ type: 'payment', workspace: kind, title: `${fresh.length - 4} more deposits received`, body: 'Open your history to see them.' }) } catch { /* ignore */ }
    }
  } catch { /* private mode or a bad saved list: no notice, never a broken screen */ }
}
