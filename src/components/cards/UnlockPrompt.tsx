/** On a device that has not been let in yet: offers to open the cards and accounts that were set up elsewhere. Shows nothing otherwise. */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { payerAddress } from '../../lib/ramp-fund'
import { callCustomer, getToken } from '../../lib/proxim-customer'
import { UnlockDevice } from './UnlockDevice'

export function UnlockPrompt({ onUnlocked }: { onUnlocked: () => void }) {
  const { address: wagmiAddress } = useAccount()
  const [needed, setNeeded] = useState(false)
  useEffect(() => {
    let live = true
    let address = ''
    try { address = payerAddress({ address: wagmiAddress }) } catch { return }
    if (getToken(address)) return
    // The wallet is set up elsewhere when the server can start a device check for it.
    callCustomer(address, 'device-challenge').then(() => { if (live) setNeeded(true) }).catch(() => undefined)
    return () => { live = false }
  }, [wagmiAddress])
  if (!needed) return null
  return (
    <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 20, padding: 16, marginBottom: 14 }}>
      <UnlockDevice onDone={() => { setNeeded(false); onUnlocked() }} />
    </div>
  )
}
