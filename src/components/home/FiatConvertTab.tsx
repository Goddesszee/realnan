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
import { useAppStore } from '../../store/appStore'
import { requestSendCard } from '../../lib/open-send-card'

export function FiatConvertTab() {
  const C = useNanTheme()
  const setActiveView = useAppStore(s => s.setActiveView)
  const { address: wagmiAddress } = useAccount()
  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const prox = useProximAccounts(address)
  const eur = useFxRate('EUR'), gbp = useFxRate('GBP'), cad = useFxRate('CAD'), aed = useFxRate('AED'), ngn = useFxRate('NGN')
  const kes = useFxRate('KES'), ghs = useFxRate('GHS'), tzs = useFxRate('TZS'), mxn = useFxRate('MXN')
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, EUR: eur, GBP: gbp, CAD: cad, AED: aed, NGN: ngn, KES: kes, GHS: ghs, TZS: tzs, MXN: mxn }), [eur, gbp, cad, aed, ngn, kes, ghs, tzs, mxn])
  // Every currency, the ones with money first. Proxim's held figures when it sends them, else each account's balance.
  const rows = BANK_CURRENCIES.map(code => ({ code, amount: prox.fiatHeld[code] ?? prox.held[code] ?? 0 })).sort((a, b) => b.amount - a.amount)

  if (!address) return <div style={{ padding: 18, fontSize: 14, color: C.t2 }}>Sign in to convert.</div>
  return (
    <div style={{ padding: 18, fontFamily: 'var(--nan-font)' }}>
      <FiatToWalletSheet address={address} held={rows} perUsd={perUsd} onDone={prox.reload} />
      {/* Convert only turns money held in a bank account into USDC. The payment partner has no way to turn USDC into a held currency, so USDC goes out to a bank instead. */}
      <div style={{ marginTop: 16, padding: '14px 16px', borderRadius: 18, background: C.isDark ? C.surf2 : '#F5F6F8', fontSize: 13.5, lineHeight: 1.5, color: C.t2 }}>
        <div style={{ fontWeight: 600, color: C.text, marginBottom: 2 }}>Want naira or another currency from your USDC?</div>
        Convert only moves money held in a bank account into USDC. To cash out USDC, send it to a bank account in naira or another currency.
        <button onClick={() => { requestSendCard(); setActiveView('home') }} className="nan-home-hit" style={{ display: 'block', width: '100%', marginTop: 10, height: 44, borderRadius: 22, border: 'none', background: C.blue, color: '#fff', fontFamily: 'var(--nan-font)', fontSize: 14, fontWeight: 500 }}>Send to a bank</button>
      </div>
    </div>
  )
}
