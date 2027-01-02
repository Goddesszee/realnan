/** In-app notifications with details, shown in the Notifications page: an account that is ready, an identity check, and similar. */
import { useAppStore } from '../store/appStore'
import type { GlobalAccount } from './proxim-customer'
import { workspaceNow } from './workspace-now'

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

// ── Bank deposits and payments ───────────────────────────────────────────────
/** One row of a bank account's history, as far as a notice needs. */
export interface DepositRow { id: string; code: string; kind: 'credit' | 'debit'; amount: number; status: string; from?: string; note?: string; at?: string }

const money = (code: string, amount: number): string => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(amount) } catch { return `${amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}` }
}

/** Every bank row already handled on this phone, across addresses and workspaces. */
const TOLD_KEY = 'nan_dep_told'

/** True until the first read of a bank account in this session: only then is Notifications opened for money that arrived while the person was away. */
let firstReadOfSession = true

/** On the first look at an account, money from the last two weeks is still told (so a deposit from before this device opened the app is not missed). */
const FIRST_LOOK_MS = 14 * 86_400_000

/**
 * Tells the person about money that reached a bank account (USD, EUR, naira...) or left it (a naira payout, a transfer) since they last looked, once per row.
 * The first time an account is seen, rows older than two weeks are only remembered, so old history never arrives as a flood of alerts.
 * A row still pending is told when it lands. Each account and workspace keeps its own list. Never throws.
 */
export function notifyNewDeposits(address: string, kind: 'personal' | 'business', rows: DepositRow[]): void {
  try {
    if (!address) return
    const sessionFirst = firstReadOfSession
    firstReadOfSession = false
    const key = `nan_dep_seen:${address.toLowerCase()}:${kind}`
    const done = rows.filter(r => r.amount > 0 && !/pend|process|initiat|queue|await|wait|hold|review|submitted|in[_ ]?progress|fail|declin|reject|cancel|revers|expire/.test(r.status))
    const raw = localStorage.getItem(key)
    const seen = new Set<string>(raw ? (JSON.parse(raw) as string[]) : [])
    const recent = (r: DepositRow) => { const t = r.at ? Date.parse(r.at) : NaN; return Number.isFinite(t) && Date.now() - t < FIRST_LOOK_MS }
    // A row is told once on this phone, whichever address or workspace read it (the same person can be read under a second address after a sign-in
    // on another method), so an old payment never comes back as a new notice.
    const toldRaw = localStorage.getItem(TOLD_KEY)
    const told = new Set<string>(toldRaw ? (JSON.parse(toldRaw) as string[]) : [])
    const fresh = (raw === null ? done.filter(recent) : done.filter(r => !seen.has(r.id))).filter(r => !told.has(r.id)).sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')))
    done.forEach(r => { seen.add(r.id); told.add(r.id) })
    localStorage.setItem(key, JSON.stringify([...seen].slice(-800)))
    localStorage.setItem(TOLD_KEY, JSON.stringify([...told].slice(-1500)))
    // A burst is a few notices and one line for the rest, so a busy day is not a flood.
    for (const r of fresh.slice(0, 4).reverse()) {
      const where = r.code === 'NGN' ? 'naira account' : `${r.code} account`
      const credit = r.kind === 'credit'
      try {
        useAppStore.getState().addLocalNotification({
          type: 'payment', workspace: kind, createdAt: r.at,
          title: credit ? `You received ${money(r.code, r.amount)}` : `You sent ${money(r.code, r.amount)}`,
          body: credit
            ? `Deposit into your ${where}${r.from ? `\nFrom: ${r.from}` : ''}${r.note ? `\nDetails: ${r.note}` : ''}`
            : `Payment from your ${where}${r.from ? `\nTo: ${r.from}` : ''}${r.note ? `\nDetails: ${r.note}` : ''}`,
        })
      } catch { /* a notification must never break the flow */ }
    }
    if (fresh.length > 4) {
      try { useAppStore.getState().addLocalNotification({ type: 'payment', workspace: kind, createdAt: fresh[4]?.at, title: `${fresh.length - 4} more bank payments`, body: 'Open your history to see them.' }) } catch { /* ignore */ }
    }
    // Money in that arrived while the person was away is shown first, the same as on-chain money received while away. A deposit that lands while they are using the app only adds a notice.
    if (sessionFirst && fresh.some(r => r.kind === 'credit') && raw !== null) {
      const { activeView, setActiveView } = useAppStore.getState()
      if (activeView === 'home' && workspaceNow() === kind && kind === 'personal') setActiveView('notifications')
    }
  } catch { /* private mode or a bad saved list: no notice, never a broken screen */ }
}
