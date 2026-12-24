/**
 * Add money with naira opens the naira account the same way every other currency opens: the live rate, then the account number and bank
 * details with copy buttons, or the steps to get one. Send to bank is the way out and is a separate screen.
 */
import { useMemo } from 'react'
import { BankAccountDetail } from '../home/BankAccountDetail'
import { SendToBank } from '../ramp/SendToBank'
import { PageShell } from '../ui/PageShell'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { useGoBack } from '../../hooks/useGoBack'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { payerAddress } from '../../lib/ramp-fund'
import { useAccount } from 'wagmi'
import { useAppStore } from '../../store/appStore'
import { F } from '../cards/ui'

function NairaAccountPage({ address }: { address: string }) {
  const C = useNanTheme()
  const prox = useProximAccounts(address)
  const acct = useMemo(() => {
    const a = prox.byCode.NGN
    return a ? { ...a, balance: prox.held.NGN ?? a.balance } : undefined
  }, [prox.byCode, prox.held])
  // A company has no BVN or NIN: its naira account is opened from the Business account page once its company check is approved.
  if (prox.kind === 'business' && !acct) {
    return (
      <div style={{ fontFamily: F, fontSize: 14, color: C.t2, lineHeight: 1.5 }}>
        Your business naira account is opened after your company check. Open the Business account page to finish it, or use another currency from Add money.
        <button onClick={() => useAppStore.getState().setActiveView('business-account')} style={{ display: 'block', marginTop: 12, height: 46, padding: '0 22px', borderRadius: 23, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>Open Business account</button>
      </div>
    )
  }
  return <BankAccountDetail C={C} code="NGN" acct={acct} onChanged={prox.reload} address={address} held={prox.held.NGN} />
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
        {address ? <NairaAccountPage address={address} /> : <div style={{ fontFamily: F, fontSize: 14, color: C.t2 }}>Sign in to add money.</div>}
      </PageShell>
    </div>
  )
}
