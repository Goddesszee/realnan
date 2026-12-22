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
  add('Proxim accounts linked', names.length ? `Your verified Proxim accounts are linked: ${names.join(', ')}.\nOpen your Accounts list to see each account number. This link is read-only.` : 'Your Proxim account is linked. This link is read-only.')
}

export const notifyIdentitySent = (): void => add('Identity check sent', 'We sent your details for checking. Your progress is saved, and we will tell you here when you are approved.')

/** Tells the person once per wallet when their identity check is approved. */
export function notifyIdentityApproved(address: string): void {
  const key = `nan_kyc_approved_notified:${address.toLowerCase()}`
  try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1') } catch { /* private mode: notify anyway */ }
  add('You are verified', 'Your identity check is approved. Open your accounts to get each account number.')
}
