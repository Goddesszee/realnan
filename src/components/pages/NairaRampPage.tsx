/**
 * Add money with naira opens the naira account the same way every other currency opens: the live rate, then the account number and bank
 * details with copy buttons, or the steps to get one. Send to bank is the way out and is a separate screen.
 */
import { useMemo } from 'react'
import { BankAccountDetail } from '../home/BankAccountDetail'
import { SendToBank } from '../ramp/SendToBank'
import { NairaToUsdc } from '../ramp/NairaToUsdc'
import { PageShell } from '../ui/PageShell'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { useGoBack } from '../../hooks/useGoBack'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { payerAddress } from '../../lib/ramp-fund'
import { useAccount } from 'wagmi'
import { F } from '../cards/ui'

function NairaAccountPage({ address }: { address: string }) {
  const C = useNanTheme()
  const prox = useProximAccounts(address, 'personal')
  const acct = useMemo(() => {
    const a = prox.byCode.NGN
    return a ? { ...a, balance: prox.held.NGN ?? a.balance } : undefined
  }, [prox.byCode, prox.held])
  return <BankAccountDetail C={C} code="NGN" acct={acct} onChanged={prox.reload} />
}

export function NairaRampPage({ mode }: { mode: 'in' | 'out' }) {
  const C = useNanTheme()
  const goBack = useGoBack(mode === 'in' ? 'naira-in' : 'cashout')
  const { address: wagmiAddress } = useAccount()
  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }

  if (mode === 'out') return <div style={{ ...themeVars(C), width: '100%', fontFamily: F, paddingBottom: 96, color: C.text }}><SendToBank /></div>

  return (
    <div style={{ ...themeVars(C), width: '100%', fontFamily: F, color: C.text }}>
      <PageShell title="Add money with naira" onBack={goBack} hideInnerTitle>
        {address ? (
          <>
            <NairaToUsdc address={address} />
            <div style={{ fontFamily: F, fontSize: 13, fontWeight: 600, color: C.t2, margin: '18px 2px 8px' }}>Or use your naira account number (held as naira)</div>
            <NairaAccountPage address={address} />
          </>
        ) : <div style={{ fontFamily: F, fontSize: 14, color: C.t2 }}>Sign in to add money.</div>}
      </PageShell>
    </div>
  )
}
