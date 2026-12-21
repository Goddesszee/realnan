/** People you have sent naira to, kept on this device only so the next transfer is two taps. */
export interface BankRecent { name: string; bankCode: string; bankName: string; account: string; at: number }

const KEY = 'nan_bank_recents'
const MAX = 20

export function loadRecents(): BankRecent[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? (raw as BankRecent[]).filter(r => r && /^\d{10}$/.test(r.account) && r.bankCode && r.name) : []
  } catch { return [] }
}

export function saveRecent(r: Omit<BankRecent, 'at'>): BankRecent[] {
  const next = [{ ...r, at: Date.now() }, ...loadRecents().filter(x => !(x.account === r.account && x.bankCode === r.bankCode))].slice(0, MAX)
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
  return next
}

/** "106 179 2097" for easy reading. */
export const spaced = (a: string) => `${a.slice(0, 3)} ${a.slice(3, 6)} ${a.slice(6)}`
