/**
 * useBusinessActivity - the business account's own deposits and payments, shaped like wallet activity.
 * Returns null while the personal workspace is open, so a screen can use "null means show the personal wallet's activity"
 * and the two accounts' records are never mixed. Each amount is also valued in dollars (`amount`) with its own currency kept in `fiat`.
 */
import { useMemo } from 'react'
import type { ActivityItem } from '../store/appStore'
import { useFxRate } from '../lib/display-currency'
import { useBusinessMode } from './useBusinessMode'
import { useProximAccounts } from './useProximAccounts'

export function useBusinessActivity(): ActivityItem[] | null {
  const { proxAddr, business } = useBusinessMode()
  // With no address the hook reads nothing, so the personal workspace does no extra work.
  const prox = useProximAccounts(business ? proxAddr : '')
  const ngn = useFxRate('NGN'), eur = useFxRate('EUR'), gbp = useFxRate('GBP'), cad = useFxRate('CAD'), aed = useFxRate('AED')
  const kes = useFxRate('KES'), ghs = useFxRate('GHS'), tzs = useFxRate('TZS'), mxn = useFxRate('MXN')
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, NGN: ngn, EUR: eur, GBP: gbp, CAD: cad, AED: aed, KES: kes, GHS: ghs, TZS: tzs, MXN: mxn }), [ngn, eur, gbp, cad, aed, kes, ghs, tzs, mxn])
  const transactions = prox.transactions
  return useMemo(() => {
    if (!business) return null
    return transactions.map((t): ActivityItem => {
      const rate = perUsd[t.code]
      return {
        id: `bank_${t.id}`, type: t.kind === 'credit' ? 'received' : 'sent', description: t.note || 'Bank transfer',
        amount: rate ? t.amount / rate : 0, sign: t.kind === 'credit' ? '+' : '-', timestamp: new Date(t.at),
        status: /fail|declin|reject|cancel|revers|expire/.test(t.status) ? 'failed' : /pend|process|initiat|queue|await|wait|hold|review|submitted|in[_ ]?progress/.test(t.status) ? 'pending' : 'confirmed',
        counterparty: t.from || undefined, chain: `${t.code} business account`, fiat: { code: t.code, amount: t.amount },
      }
    })
  }, [business, transactions, perUsd])
}
