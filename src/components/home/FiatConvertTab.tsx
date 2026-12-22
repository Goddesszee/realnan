/**
 * FiatConvertTab - the Convert tab on the Trade page: every currency held in your bank accounts, and a way to turn it into USDC in your wallet on Arc.
 */
import { useMemo } from 'react'
import { useAccount } from 'wagmi'
import { useNanTheme } from '../../hooks/useNanTheme'
import { BANK_CURRENCIES, BANK_TITLES, useProximAccounts } from '../../hooks/useProximAccounts'
import { useFxRate, currencyFlag } from '../../lib/display-currency'
import { payerAddress } from '../../lib/ramp-fund'
import { FiatToWalletSheet } from './FiatToWalletSheet'
import { currencySymbol } from './shared'

const fmt = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function FiatConvertTab() {
  const C = useNanTheme()
  const { address: wagmiAddress } = useAccount()
  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const prox = useProximAccounts(address, 'personal')
  const eur = useFxRate('EUR'), gbp = useFxRate('GBP'), cad = useFxRate('CAD'), aed = useFxRate('AED'), ngn = useFxRate('NGN')
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, EUR: eur, GBP: gbp, CAD: cad, AED: aed, NGN: ngn }), [eur, gbp, cad, aed, ngn])
  // What is held in each currency, in its own money and in dollars. Proxim's held figures when it sends them, else each account's balance.
  const rows = BANK_CURRENCIES.map(code => ({ code, amount: prox.fiatHeld[code] ?? prox.held[code] ?? 0 })).filter(r => r.amount > 0)
  const heldUsd = rows.reduce((sum, r) => { const rate = perUsd[r.code]; return rate ? sum + r.amount / rate : sum }, 0)

  if (!address) return <div style={{ padding: 18, fontSize: 14, color: C.t2 }}>Sign in to convert.</div>
  return (
    <div style={{ padding: 18, fontFamily: 'var(--nan-font)' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.t2, marginBottom: 8 }}>Held in your bank accounts</div>
      {rows.length === 0 && <div style={{ fontSize: 14, color: C.t3, marginBottom: 14 }}>Nothing is held in your bank accounts yet. Money you add to a bank account shows here.</div>}
      {rows.length > 0 && (
        <div style={{ marginBottom: 16, borderRadius: 16, border: `1px solid ${C.bdr}`, overflow: 'hidden' }}>
          {rows.map((r, i) => (
            <div key={r.code} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 14px', borderTop: i ? `1px solid ${C.bdr}` : 'none', fontSize: 15, color: C.text }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}><span aria-hidden style={{ fontSize: 22 }}>{currencyFlag(r.code)}</span>{r.code} · {BANK_TITLES[r.code]}</span>
              <b>{currencySymbol(r.code) || `${r.code} `}{fmt(r.amount)}</b>
            </div>
          ))}
        </div>
      )}
      <FiatToWalletSheet address={address} heldUsd={heldUsd} onDone={prox.reload} />
    </div>
  )
}
