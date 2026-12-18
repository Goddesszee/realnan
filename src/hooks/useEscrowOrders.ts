import { useCallback, useEffect, useState } from 'react'
import { escrowEnabled, readOwner, readRecentOrders, type ChainOrder } from '../lib/escrow'

/**
 * The newest escrow orders, read from the chain, so the same list shows on every device.
 * Re-reads on a timer while the page is open, and whenever `reload` is called.
 */
export function useEscrowOrders(pollMs = 30_000) {
  const [orders, setOrders] = useState<ChainOrder[]>([])
  const [loading, setLoading] = useState(escrowEnabled)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick(t => t + 1), [])

  useEffect(() => {
    if (!escrowEnabled) return
    let live = true
    readRecentOrders()
      .then(o => { if (live) { setOrders(o); setError('') } })
      .catch(() => { if (live) setError('Could not load orders. Check your connection and try again.') })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [tick])

  useEffect(() => {
    if (!escrowEnabled || !pollMs) return
    const t = setInterval(reload, pollMs)
    return () => clearInterval(t)
  }, [reload, pollMs])

  return { orders, loading, error, reload }
}

/** True when this wallet is the escrow owner, the only wallet allowed to rule on disputes. */
export function useIsEscrowOwner(address?: string): boolean {
  const [owner, setOwner] = useState<string | null>(null)
  useEffect(() => {
    if (!escrowEnabled) return
    let live = true
    readOwner().then(o => { if (live) setOwner(o) }).catch(() => { if (live) setOwner(null) })
    return () => { live = false }
  }, [])
  return !!address && !!owner && owner.toLowerCase() === address.toLowerCase()
}
