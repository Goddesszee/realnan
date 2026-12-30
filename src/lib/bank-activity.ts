/**
 * Bank deposits and payments (Proxim's rows) shaped like wallet activity, so History and the Financial overview list them beside wallet payments.
 * `amount` is the dollar value; `fiat` keeps the amount in the account's own currency. The status word says pending, done or not done, and why.
 */
import type { ActivityItem } from '../store/appStore'
import type { BankTx } from '../hooks/useProximAccounts'
import { bankStatus } from './tx-status'

export function bankActivity(txs: BankTx[], perUsd: Record<string, number | undefined>, where: 'bank account' | 'business account' = 'bank account'): ActivityItem[] {
  return txs.map((t): ActivityItem => {
    const rate = perUsd[t.code]
    const b = bankStatus(t.status)
    return {
      id: `bank_${t.id}`, type: t.kind === 'credit' ? 'received' : 'sent', description: t.note || 'Bank transfer',
      amount: rate ? t.amount / rate : 0, sign: t.kind === 'credit' ? '+' : '-', timestamp: new Date(t.at),
      status: b.status, ...(b.label ? { statusLabel: b.label } : {}),
      counterparty: t.from || undefined, chain: `${t.code} ${where}`, fiat: { code: t.code, amount: t.amount },
    }
  })
}
