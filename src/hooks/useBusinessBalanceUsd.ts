/**
 * useBusinessBalanceUsd - everything the business holds, in dollars: its wallet (USDC and EURC), USDC held on the bank side
 * and each currency account. Same total as the Home balance. Null while it is still loading.
 */
import { useMemo } from 'react'
import { useFxRate } from '../lib/display-currency'
import { useBusinessMode } from './useBusinessMode'
import { useProximAccounts } from './useProximAccounts'

export function useBusinessBalanceUsd(): number | null {
  const { proxAddr, business, wallet, bw } = useBusinessMode()
  const prox = useProximAccounts(business ? proxAddr : '')
  const ngn = useFxRate('NGN'), eur = useFxRate('EUR'), gbp = useFxRate('GBP'), cad = useFxRate('CAD'), aed = useFxRate('AED')
  const kes = useFxRate('KES'), ghs = useFxRate('GHS'), tzs = useFxRate('TZS'), mxn = useFxRate('MXN')
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, NGN: ngn, EUR: eur, GBP: gbp, CAD: cad, AED: aed, KES: kes, GHS: ghs, TZS: tzs, MXN: mxn }), [ngn, eur, gbp, cad, aed, kes, ghs, tzs, mxn])
  const loading = !business || (prox.balanceUsd === null && !prox.balanceFailed)
  if (loading) return null
  const walletUsd = wallet ? bw.usdc + (eur ? bw.eurc / eur : bw.eurc) : 0
  const held = Math.max(0, prox.balanceUsd ?? 0)
  const source = Object.keys(prox.fiatHeld).length > 0 ? prox.fiatHeld : prox.held
  const bank = Object.entries(source).reduce((s, [code, amt]) => { const r = perUsd[code]; return r ? s + amt / r : s }, 0)
  return walletUsd + held + bank
}
