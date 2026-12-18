import { useEffect, useState } from 'react'
import { escrowEnabled, readRecentOrders, RECENT_ORDER_WINDOW, type ChainOrder } from '../lib/escrow'

export interface SellerStats {
  /** Orders the buyer confirmed (or that paid out after the wait) in the newest orders. */
  completed: number
  /** Orders with a problem still open. */
  open: number
  /** Orders paid and still held. */
  held: number
  /** How many of the newest orders were looked at. Older orders are not counted. */
  window: number
}

// One read serves every badge on the page for a minute.
let cache: { at: number; promise: Promise<ChainOrder[]> } | null = null
function recentOrders(): Promise<ChainOrder[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.promise
  const promise = readRecentOrders()
  cache = { at: Date.now(), promise }
  promise.catch(() => { if (cache?.promise === promise) cache = null })
  return promise
}

/** A seller's track record, read from the chain. null while loading or when it cannot be read. */
export function useSellerStats(merchant: string): SellerStats | null {
  const [stats, setStats] = useState<SellerStats | null>(null)
  useEffect(() => {
    if (!escrowEnabled) return
    let live = true
    recentOrders().then(orders => {
      if (!live) return
      const mine = orders.filter(o => o.merchant.toLowerCase() === merchant.toLowerCase())
      setStats({
        completed: mine.filter(o => o.state === 'released').length,
        open: mine.filter(o => o.state === 'disputed').length,
        held: mine.filter(o => o.state === 'held').length,
        window: RECENT_ORDER_WINDOW,
      })
    }).catch(() => { if (live) setStats(null) })
    return () => { live = false }
  }, [merchant])
  return stats
}
