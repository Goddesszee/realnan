/**
 * Statement figures, worked out from settled records only. Pure and plain, so it is easy to test and the PDF never invents a number.
 *
 * For every account the statement covers (the wallet in USDC, each bank account in its own currency):
 *   closing   the balance at the END of the period = the balance now, minus everything that happened after the period
 *   opening   closing minus what the period itself moved
 *   in / out  what settled inside the period
 * Failed and pending records are left out: they have not moved money. An account whose balance is not known yet is left out and named,
 * so a statement never shows a made-up figure.
 */
import type { StatementAccountSummary, StatementRow } from './statement-pdf'

export interface StatementRecord {
  /** ISO date and time. */
  date: string
  /** The account's currency: USDC for the wallet, or the bank account's own code (NGN, USD, ...). */
  currency: string
  sign: '+' | '-' | ''
  /** Positive amount in `currency`. */
  amount: number
  description: string
  /** A transaction hash or other reference. */
  ref: string
  counterparty: string
  status: string
}

export interface StatementData {
  accounts: StatementAccountSummary[]
  rows: StatementRow[]
  /** Currencies that had activity but no known balance yet. */
  unknown: string[]
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6
const settled = (status: string) => /^(confirmed|complete|completed|paid|success|succeeded|settled)$/i.test(status.trim())
const signed = (r: StatementRecord) => (r.sign === '+' ? r.amount : r.sign === '-' ? -r.amount : 0)

/**
 * @param records every record of the accounts in scope, in any period
 * @param current the balance each account holds right now (undefined while it is not known)
 */
export function buildStatementData(records: StatementRecord[], from: Date, to: Date, current: Record<string, number | undefined>): StatementData {
  const money = records.filter(r => r.sign !== '' && r.amount > 0 && Number.isFinite(r.amount) && settled(r.status))
  const unknown = [...new Set(money.filter(r => current[r.currency] === undefined && new Date(r.date) >= from && new Date(r.date) <= to).map(r => r.currency))].sort()

  const accounts: StatementAccountSummary[] = []
  const rows: StatementRow[] = []
  for (const currency of Object.keys(current).sort()) {
    const now = current[currency]
    if (now === undefined || !Number.isFinite(now)) continue
    const mine = money.filter(r => r.currency === currency)
    const after = mine.filter(r => new Date(r.date) > to).reduce((s, r) => s + signed(r), 0)
    const inside = mine.filter(r => new Date(r.date) >= from && new Date(r.date) <= to).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    const closing = r6(now - after)
    const net = inside.reduce((s, r) => s + signed(r), 0)
    const opening = r6(closing - net)
    let run = opening
    for (const r of inside) {
      run = r6(run + signed(r))
      rows.push({ at: new Date(r.date), narration: r.description || 'Transaction', counterparty: r.counterparty, ref: r.ref, currency, deposit: r.sign === '+' ? r.amount : 0, withdrawal: r.sign === '-' ? r.amount : 0, balance: run })
    }
    accounts.push({ currency, opening, moneyIn: r6(inside.filter(r => r.sign === '+').reduce((s, r) => s + r.amount, 0)), moneyOut: r6(inside.filter(r => r.sign === '-').reduce((s, r) => s + r.amount, 0)), closing })
  }
  rows.sort((a, b) => a.at.getTime() - b.at.getTime())
  return { accounts, rows, unknown }
}
