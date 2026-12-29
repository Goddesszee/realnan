/** Sets up one bank account from the Accounts list: a PIN the first time, then the identity steps, then the deposit details. */
import { Loader2 } from 'lucide-react'
import { Err, T2 } from './ui'
import { accountCurrencyOpen } from '../../lib/account-currencies'
import { GlobalAccounts } from './GlobalAccounts'
import { LinkProxim } from './LinkProxim'
import { NairaAccount } from './NairaAccount'
import { Setup } from './Setup'
import { useCustomer } from './useCustomer'
import { UnlockDevice } from './UnlockDevice'

export function BankSetup({ code, onChanged }: { code: string; onChanged: () => void }) {
  const { address, state, error, ready, reload } = useCustomer()

  // Paused accounts say so first, before any sign-in or unlock step, so nobody goes through them only to hit an error.
  if (code === 'NGN2' && !accountCurrencyOpen('NGN')) return <div style={{ fontSize: 14, color: T2, padding: '4px 0 8px', lineHeight: 1.5 }}>Naira (full verification) accounts are temporarily unavailable while our bank partner fixes an issue. Nothing is charged, and your other accounts are not affected. Please check back soon.</div>
  if (!address && state !== 'loading') return <Err text="Sign in to set up your accounts." />
  if (state === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 20 }}><Loader2 size={20} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (state === 'off') return <div style={{ fontSize: 14, color: T2, padding: '4px 0 8px' }}>Bank accounts are not available right now.</div>
  if (state === 'locked') return <UnlockDevice onDone={reload} />

  return (
    <>
      {error && <Err text={error} />}
      {state === 'setup' && <Setup address={address} onDone={a => ready(a)} />}
      {state === 'ready' && (code === 'NGN'
        ? <NairaAccount address={address} onChanged={onChanged} />
        : <GlobalAccounts address={address} currency={code === 'NGN2' ? 'NGN' : code} onChanged={onChanged} />)}
      {state === 'ready' && <LinkProxim address={address} onChanged={onChanged} />}
    </>
  )
}
