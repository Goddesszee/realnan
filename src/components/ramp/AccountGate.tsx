/**
 * AccountGate - every money screen (add money, send to a bank) needs the same thing first: the person's NAN account.
 * This shows the right step when it is missing (set up a PIN, open it on the first device) and the screen itself once it is ready.
 */
import { useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { AccountSwitch } from '../cards/AccountSwitch'
import { Setup } from '../cards/Setup'
import { useCustomer } from '../cards/useCustomer'
import { Card, Err, F, T2, T3, TEXT } from '../cards/ui'

export function AccountGate({ children, wrap }: { children: (address: string, arc: string) => ReactNode; /** Puts the steps before the account is ready inside the page frame. */ wrap?: (node: ReactNode) => ReactNode }) {
  const frame = (node: ReactNode) => (wrap ? wrap(node) : node)
  const { address, kind, setKind, state, offReason, arc, error, ready } = useCustomer()
  const [, setTick] = useState(0)

  if (state === 'loading') return frame(<div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>)
  if (!address) return frame(<Card><div style={{ fontFamily: F, fontSize: 14, color: T2 }}>Sign in to add money or send to a bank.</div></Card>)
  if (state === 'off') return frame(<Card><div style={{ fontFamily: F, fontSize: 15, fontWeight: 600, color: TEXT }}>Not available right now</div><div style={{ fontFamily: F, fontSize: 13, color: T3, marginTop: 4 }}>{offReason === 'no_key' ? 'The payment connection is not set up on this server (PROXIM_API_KEY is missing).' : offReason === 'no_storage' ? 'The server storage (Redis) is not connected.' : 'Bank transfers are unavailable at the moment. Please try again later.'}</div></Card>)
  // The switch is shown once the personal account exists, so a person can move to the business account from any money screen.
  const switcher = <AccountSwitch kind={kind} onChange={setKind} />
  if (state === 'business-setup') {
    return frame(
      <>
        {switcher}
        <div style={{ fontFamily: F, fontSize: 14, color: T2, margin: '0 2px 12px' }}>Open a business account to keep company money apart from your own. It has its own PIN, balance, bank accounts and cards.</div>
        <Setup address={address} kind="business" onDone={a => { ready(a); setTick(t => t + 1) }} />
      </>
    )
  }
  if (state === 'locked') return frame(<Err text="Your NAN account was set up on another device. Open this page there, or contact support to move it." />)
  if (state === 'setup') {
    return frame(
      <>
        {error && <Err text={error} />}
        <div style={{ fontFamily: F, fontSize: 14, color: T2, margin: '0 2px 12px' }}>One quick step: create the PIN for your NAN account. It holds your balance and approves every payment.</div>
        <Setup address={address} onDone={a => { ready(a); setTick(t => t + 1) }} />
      </>
    )
  }
  return <>{switcher}{children(address, arc)}</>
}
