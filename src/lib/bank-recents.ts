import { workspaceNow } from './workspace-now'

/** People you have sent naira to, kept on this device only so the next transfer is two taps. */
export interface BankRecent { name: string; bankCode: string; bankName: string; account: string; at: number }

/** A recipient shown in the list. `account` is empty for one rebuilt from a past transfer, which only keeps its last four digits. */
export interface BankRecentView extends Omit<BankRecent, 'account'> { account: string; last4?: string }

/** Each workspace keeps its own list: the person's recipients never show up in the business, and the other way round. */
const KEY_BASE = 'nan_bank_recents'
const keyNow = () => (workspaceNow() === 'business' ? `${KEY_BASE}:business` : KEY_BASE)
const MAX = 20

export function loadRecents(): BankRecent[] {
  try {
    const raw = JSON.parse(localStorage.getItem(keyNow()) ?? '[]') as unknown
    return Array.isArray(raw) ? (raw as BankRecent[]).filter(r => r && /^\d{10}$/.test(r.account) && r.bankCode && r.name) : []
  } catch { return [] }
}

export function saveRecent(r: Omit<BankRecent, 'at'>): BankRecent[] {
  const next = [{ ...r, at: Date.now() }, ...loadRecents().filter(x => !(x.account === r.account && x.bankCode === r.bankCode))].slice(0, MAX)
  try { localStorage.setItem(keyNow(), JSON.stringify(next)) } catch { /* private mode */ }
  return next
}

/** "106 179 2097" for easy reading. */
export const spaced = (a: string) => `${a.slice(0, 3)} ${a.slice(3, 6)} ${a.slice(6)}`
