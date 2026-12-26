/**
 * useStatementAccounts - the money accounts the open workspace can print a statement for, and each bank account's records.
 * Personal has the wallet plus its bank accounts; business has its own wallet (when it has one) plus its own bank accounts. One account is never mixed into the other.
 * Bank records carry their own currency (`fiat`) and a dollar value (`amount`) for the "all accounts" view.
 */
import { useMemo } from 'react'
import type { ActivityItem } from '../store/appStore'
import { useFxRate } from '../lib/display-currency'
import { useBusinessMode } from './useBusinessMode'
import { useBusinessWalletActivity } from './useBusinessWalletActivity'
import { useProximAccounts } from './useProximAccounts'

export function useStatementAccounts() {
  const { proxAddr, business, wallet: bizWallet, bw } = useBusinessMode()
  // The business's own USDC and EURC wallet: its payments and balances are part of the business statement.
  const walletItems = useBusinessWalletActivity(business ? (bizWallet?.address ?? '') : '')
  // Follows the open workspace, so it reads the business account's bank accounts in business and the person's own in personal.
  const prox = useProximAccounts(proxAddr)
  const ngn = useFxRate('NGN'), eur = useFxRate('EUR'), gbp = useFxRate('GBP'), cad = useFxRate('CAD'), aed = useFxRate('AED')
  const kes = useFxRate('KES'), ghs = useFxRate('GHS'), tzs = useFxRate('TZS'), mxn = useFxRate('MXN')
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, NGN: ngn, EUR: eur, GBP: gbp, CAD: cad, AED: aed, KES: kes, GHS: ghs, TZS: tzs, MXN: mxn }), [ngn, eur, gbp, cad, aed, kes, ghs, tzs, mxn])

  const transactions = prox.transactions
  const bankItems = useMemo<ActivityItem[]>(() => transactions.map((t): ActivityItem => {
    const rate = perUsd[t.code]
    return {
      id: `bank_${t.id}`, type: t.kind === 'credit' ? 'received' : 'sent', description: t.note || 'Bank transfer',
      amount: rate ? t.amount / rate : 0, sign: t.kind === 'credit' ? '+' : '-', timestamp: new Date(t.at),
      status: /fail|declin|reject|cancel|revers|expire/.test(t.status) ? 'failed' : /pend|process|initiat|queue|await|wait|hold|review|submitted|in[_ ]?progress/.test(t.status) ? 'pending' : 'confirmed',
      counterparty: t.from || undefined, chain: `${t.code} bank account`, fiat: { code: t.code, amount: t.amount },
    }
  }), [transactions, perUsd])

  // Every bank account the person has, plus any that already has activity.
  const byCode = prox.byCode
  const codes = useMemo(() => {
    const set = new Set<string>(Object.keys(byCode))
    for (const t of transactions) set.add(t.code)
    return [...set].filter(Boolean).sort()
  }, [byCode, transactions])

  /** What a bank account holds right now, in its own currency. Undefined while Proxim has not reported it. */
  const balanceOf = (code: string): number | undefined => prox.held[code] ?? (code === 'USD' && prox.balanceUsd !== null ? prox.balanceUsd : undefined)

  return {
    proxAddr, business, bankItems, codes, balanceOf,
    /** The business wallet, its on-chain payments and what it holds now. Empty for the personal workspace or a business with no wallet. */
    bizWallet: bizWallet?.address ?? '', walletItems, walletBalances: { USDC: bw.usdc, EURC: bw.eurc },
  }
}
