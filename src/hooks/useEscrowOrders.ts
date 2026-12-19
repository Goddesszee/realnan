import { useCallback, useEffect, useRef, useState } from 'react'
import { escrowEnabled, readFailureReason, readOwner, readRecentOrdersWithNext, refreshOrders, type ChainOrder } from '../lib/escrow'

/**
 * The newest escrow orders, read from the chain, so the same list shows on every device.
 * Re-reads on a timer while the page is visible, and whenever `reload` is called.
 * A failed re-read keeps the last good list instead of replacing it with an error.
 * After the first full read, refreshes only read new orders and orders that can still change.
 */
export function useEscrowOrders(pollMs = 60_000) {
  const [orders, setOrders] = useState<ChainOrder[]>([])
  const [loading, setLoading] = useState(escrowEnabled)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [tick, setTick] = useState(0)
  const latest = useRef<{ orders: ChainOrder[]; next: bigint } | null>(null)

  const reload = useCallback(() => setTick(t => t + 1), [])

  useEffect(() => {
    if (!escrowEnabled) return
    let live = true
    const known = latest.current
    const job = known ? refreshOrders(known.orders, known.next) : readRecentOrdersWithNext()
    job
      .then(r => { latest.current = r; if (live) { setOrders(r.orders); setError(''); setLoaded(true) } })
      .catch((e: unknown) => {
        console.warn('[escrow] could not read orders:', e)
        if (live) setError(`Could not load orders (${readFailureReason(e)}).`)
      })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [tick])

  useEffect(() => {
    if (!escrowEnabled || !pollMs) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload() }, pollMs)
    return () => clearInterval(t)
  }, [reload, pollMs])

  // Once a list has loaded, a later failed refresh is not worth an alarming banner.
  return { orders, loading, error: loaded ? '' : error, reload }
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
