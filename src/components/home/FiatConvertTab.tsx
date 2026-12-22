/**
 * FiatConvertTab - the Convert tab on the Trade page: every currency held in your bank accounts, and a way to turn it into USDC in your wallet on Arc.
 */
import { useMemo } from 'react'
import { useAccount } from 'wagmi'
import { useNanTheme } from '../../hooks/useNanTheme'
import { BANK_CURRENCIES, useProximAccounts } from '../../hooks/useProximAccounts'
import { useFxRate } from '../../lib/display-currency'
import { payerAddress } from '../../lib/ramp-fund'
import { FiatToWalletSheet } from './FiatToWalletSheet'

export function FiatConvertTab() {
  const C = useNanTheme()
  const { address: wagmiAddress } = useAccount()
  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const prox = useProximAccounts(address, 'personal')
  const eur = useFxRate('EUR'), gbp = useFxRate('GBP'), cad = useFxRate('CAD'), aed = useFxRate('AED'), ngn = useFxRate('NGN')
  const kes = useFxRate('KES'), ghs = useFxRate('GHS'), tzs = useFxRate('TZS'), mxn = useFxRate('MXN')
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, EUR: eur, GBP: gbp, CAD: cad, AED: aed, NGN: ngn, KES: kes, GHS: ghs, TZS: tzs, MXN: mxn }), [eur, gbp, cad, aed, ngn, kes, ghs, tzs, mxn])
  // Every currency, the ones with money first. Proxim's held figures when it sends them, else each account's balance.
  const rows = BANK_CURRENCIES.map(code => ({ code, amount: prox.fiatHeld[code] ?? prox.held[code] ?? 0 })).sort((a, b) => b.amount - a.amount)

  if (!address) return <div style={{ padding: 18, fontSize: 14, color: C.t2 }}>Sign in to convert.</div>
  return (
    <div style={{ padding: 18, fontFamily: 'var(--nan-font)' }}>
      <FiatToWalletSheet address={address} held={rows} perUsd={perUsd} onDone={prox.reload} />
    </div>
  )
}
