/**
 * AccountGate - every money screen (add money, send to a bank) needs the same thing first: the person's NAN account.
 * This shows the right step when it is missing (set up a PIN, open it on the first device) and the screen itself once it is ready.
 */
import { useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { Setup } from '../cards/Setup'
import { useCustomer } from '../cards/useCustomer'
import { UnlockDevice } from '../cards/UnlockDevice'
import { Btn, Card, Err, F, T2, T3, TEXT } from '../cards/ui'

export function AccountGate({ children, wrap, setupNote }: { children: (address: string, arc: string) => ReactNode; /** Puts the steps before the account is ready inside the page frame. */ wrap?: (node: ReactNode) => ReactNode; /** Tells a new person what comes after the PIN. */ setupNote?: string }) {
  const frame = (node: ReactNode) => (wrap ? wrap(node) : node)
  const { address, state, offReason, arc, error, ready, reload } = useCustomer()
  const [, setTick] = useState(0)

  if (state === 'loading') return frame(<div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>)
  if (!address) return frame(<Card><div style={{ fontFamily: F, fontSize: 14, color: T2 }}>Sign in to add money or send to a bank.</div></Card>)
  if (state === 'off' && offReason === 'busy') {
    return frame(<Card><div style={{ fontFamily: F, fontSize: 15, fontWeight: 600, color: TEXT }}>Could not load your account</div><div style={{ fontFamily: F, fontSize: 13, color: T3, margin: '4px 0 12px' }}>{error || 'Too many requests. Please wait a moment and try again.'}</div><Btn onClick={() => void reload()}>Try again</Btn></Card>)
  }
  if (state === 'off') return frame(<Card><div style={{ fontFamily: F, fontSize: 15, fontWeight: 600, color: TEXT }}>Not available right now</div><div style={{ fontFamily: F, fontSize: 13, color: T3, marginTop: 4 }}>{offReason === 'no_key' ? 'The payment connection is not set up on this server.' : offReason === 'no_storage' ? 'The server storage (Redis) is not connected.' : 'Bank transfers are unavailable at the moment. Please try again later.'}</div></Card>)
  if (state === 'locked') return frame(<UnlockDevice onDone={reload} />)
  if (state === 'setup') {
    return frame(
      <>
        {error && <Err text={error} />}
        {setupNote && <div style={{ fontFamily: F, fontSize: 13.5, lineHeight: 1.5, color: T2, margin: '0 2px 12px' }}>{setupNote}</div>}
        <Setup address={address} onDone={a => { ready(a); setTick(t => t + 1) }} />
      </>
    )
  }
  return <>{children(address, arc)}</>
}
