/**
 * BusinessAccountPage - the one place a person opens and runs their business account (the Business section).
 * A business account is a separate account from the personal one: its own PIN, balance, company check and bank accounts. The rest of the app
 * stays on the personal account. While this page is open the business account is the open one, and personal comes back when it closes.
 */
import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../store/appStore'
import { BusinessOverview } from '../business/BusinessOverview'
import { useAccount } from 'wagmi'
import { Loader2 } from 'lucide-react'
import { PageShell } from '../ui/PageShell'
import { useGoBack } from '../../hooks/useGoBack'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { payerAddress } from '../../lib/ramp-fund'
import { getKind, setKind } from '../../lib/proxim-customer'
import { useCustomer } from '../cards/useCustomer'
import { UnlockDevice } from '../cards/UnlockDevice'
import { GlobalAccounts } from '../cards/GlobalAccounts'
import { Setup } from '../cards/Setup'
import { useNanBalance } from '../ramp/NanBalanceCard'
import { useBusinessWallet } from '../../hooks/useBusinessWallet'
import { BusinessWalletStep } from '../home/BusinessWalletStep'
import { Card, Err, F, T2, T3, TEXT } from '../cards/ui'

function Body({ address, onOpen }: { address: string; onOpen: (view: string) => void }) {
  const { state, offReason, error, ready, reload } = useCustomer()
  const balance = useNanBalance(address)
  // Step one for a business: its own wallet, before anything else (the company check comes after).
  const bw = useBusinessWallet(true)
  const [skipped, setSkipped] = useState(false)

  if (bw.canHaveWallet && bw.wallet === undefined && !skipped) return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (bw.canHaveWallet && bw.wallet === null && !skipped) return <BusinessWalletStep bw={bw} onSkip={() => setSkipped(true)} withSetupSheet />

  if (state === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (state === 'off') return <Card><div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Not available right now</div><div style={{ fontSize: 13, color: T3, marginTop: 4 }}>{offReason === 'no_key' ? 'The payment connection is not set up on this server.' : offReason === 'no_storage' ? 'The server storage (Redis) is not connected.' : 'Please try again later.'}</div></Card>
  if (state === 'locked') return <UnlockDevice onDone={reload} />
  if (state === 'setup') {
    return (
      <>
        {error && <Err text={error} />}
        <Setup address={address} onDone={() => { void reload() }} />
      </>
    )
  }
  if (state === 'business-setup') {
    return (
      <>
        <div style={{ fontFamily: F, fontSize: 13.5, lineHeight: 1.5, color: T2, margin: '0 2px 12px' }}>Your wallet is ready. Next, choose a PIN and verify your business. Bank accounts, cards and payouts open once it is approved.</div>
        <Setup address={address} kind="business" onDone={a => ready(a)} />
      </>
    )
  }

  return (
    <>
      <BusinessOverview address={address} wallet={bw.wallet} canHaveWallet={bw.canHaveWallet} onOpen={onOpen} />
      <GlobalAccounts address={address} onChanged={balance.reload} />
    </>
  )
}

export function BusinessAccountPage() {
  const C = useNanTheme()
  const goBack = useGoBack('more')
  const { address: wagmiAddress } = useAccount()
  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [on, setOn] = useState(false)
  // Set when a business tool is opened from here: those tools belong to the business workspace, so it stays open for them.
  const stay = useRef(false)
  const onOpen = (view: string) => { stay.current = true; useAppStore.getState().setActiveView(view) }

  // This page is always the business account. Nothing is rendered until it is open, so no screen here ever shows personal data by mistake.
  // When the page closes, the workspace that was open before comes back (the Home switch decides what stays open afterwards).
  useEffect(() => {
    const before = address ? getKind(address) : 'personal'
    if (address) setKind(address, 'business')
    const t = setTimeout(() => setOn(true), 0)
    return () => { clearTimeout(t); if (address && !stay.current) setKind(address, before) }
  }, [address])

  return (
    <div style={{ ...themeVars(C), width: '100%', fontFamily: F, color: C.text, paddingBottom: 16 }}>
      <PageShell title="Business account" onBack={goBack} hideInnerTitle>
        {!address
          ? <Card><div style={{ fontSize: 14, color: T2 }}>Sign in to open a business account.</div></Card>
          : on ? <Body address={address} onOpen={onOpen} /> : null}
      </PageShell>
    </div>
  )
}
