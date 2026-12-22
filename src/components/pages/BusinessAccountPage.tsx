/**
 * BusinessAccountPage - the one place a person opens and runs their business account (the Business section).
 * A business account is a separate account from the personal one: its own PIN, balance, company check and bank accounts. The rest of the app
 * stays on the personal account. While this page is open the business account is the open one, and personal comes back when it closes.
 */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { Loader2 } from 'lucide-react'
import { PageShell } from '../ui/PageShell'
import { useGoBack } from '../../hooks/useGoBack'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { payerAddress } from '../../lib/ramp-fund'
import { setKind, type AccountKind } from '../../lib/proxim-customer'
import { useCustomer } from '../cards/useCustomer'
import { GlobalAccounts } from '../cards/GlobalAccounts'
import { MoveMoney } from '../cards/MoveMoney'
import { Setup } from '../cards/Setup'
import { NanBalanceCard, useNanBalance } from '../ramp/NanBalanceCard'
import { Card, Err, F, T2, T3, TEXT, BLUE, BDR, label } from '../cards/ui'

function Body({ address }: { address: string }) {
  const { state, offReason, error, ready, reload } = useCustomer()
  const [from, setFrom] = useState<AccountKind>('business')
  const balance = useNanBalance(address)

  const note = (text: string) => <div style={{ fontFamily: F, fontSize: 14, color: T2, margin: '0 2px 12px', lineHeight: 1.5 }}>{text}</div>

  if (state === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (state === 'off') return <Card><div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Not available right now</div><div style={{ fontSize: 13, color: T3, marginTop: 4 }}>{offReason === 'no_key' ? 'The payment connection is not set up on this server (PROXIM_API_KEY is missing).' : offReason === 'no_storage' ? 'The server storage (Redis) is not connected.' : 'Please try again later.'}</div></Card>
  if (state === 'locked') return <Err text="Your NAN account was set up on another device. Open this page there, or contact support to move it." />
  if (state === 'setup') {
    return (
      <>
        {error && <Err text={error} />}
        {note('First, create the PIN for your personal NAN account. Your business account is opened right after, with its own PIN.')}
        <Setup address={address} onDone={() => { void reload() }} />
      </>
    )
  }
  if (state === 'business-setup') {
    return (
      <>
        {note('Open a business account to keep company money apart from your own. It has its own PIN, balance and bank accounts, and a quick company check unlocks USD, GBP, EUR and naira accounts.')}
        <Setup address={address} kind="business" onDone={a => ready(a)} />
      </>
    )
  }

  return (
    <>
      <NanBalanceCard balance={balance} />

      <div style={{ ...label, margin: '4px 2px 8px' }}>Company check and bank accounts</div>
      <GlobalAccounts address={address} onChanged={balance.reload} />

      <div style={{ ...label, margin: '18px 2px 8px' }}>Move money between your accounts</div>
      <Card>
        <div role="tablist" aria-label="Direction" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
          {([['business', 'Business to personal'], ['personal', 'Personal to business']] as const).map(([id, text]) => (
            <button key={id} role="tab" aria-selected={from === id} onClick={() => setFrom(id)}
              style={{ height: 40, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 700, border: `1px solid ${from === id ? BLUE : BDR}`, background: from === id ? 'rgba(22,119,255,0.10)' : 'transparent', color: from === id ? BLUE : T2 }}>
              {text}
            </button>
          ))}
        </div>
        <MoveMoney key={from} address={address} kind={from} onDone={balance.reload} />
      </Card>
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

  // The business account is the open one only while this page is open. Nothing is rendered until it is, so no screen here ever shows personal data by mistake.
  useEffect(() => {
    if (address) setKind(address, 'business')
    const t = setTimeout(() => setOn(true), 0)
    return () => { clearTimeout(t); if (address) setKind(address, 'personal') }
  }, [address])

  return (
    <div style={{ ...themeVars(C), width: '100%', fontFamily: F, color: C.text, paddingBottom: 96 }}>
      <PageShell title="Business account" subtitle="Company balance, verification and bank accounts" onBack={goBack} hideInnerTitle>
        {!address
          ? <Card><div style={{ fontSize: 14, color: T2 }}>Sign in to open a business account.</div></Card>
          : on ? <Body address={address} /> : null}
      </PageShell>
    </div>
  )
}
