/**
 * useBusinessWalletActivity - the USDC and EURC the business wallet has sent and received on Arc, shaped like wallet activity.
 * The business history used to list only the bank side, so a payment made from or into the business wallet never appeared.
 * Pass an empty address (personal workspace, or no business wallet yet) and it reads nothing.
 */
import { useEffect, useState } from 'react'
import type { ActivityItem } from '../store/appStore'
import { ACTIVITY_POLL_INTERVAL, fetchOnchainActivity } from './useOnchainActivity'

export function useBusinessWalletActivity(address: string, label = 'Business wallet · Arc'): ActivityItem[] {
  const [items, setItems] = useState<ActivityItem[]>([])

  useEffect(() => {
    if (!address) { const t = setTimeout(() => setItems([]), 0); return () => clearTimeout(t) }
    let on = true
    const seen = new Set<string>()
    let first = true
    let running = false
    const run = async () => {
      if (running || document.visibilityState !== 'visible') return
      running = true
      try {
        const r = await fetchOnchainActivity(address, seen, first, !first)
        first = false
        if (!on) return
        setItems(prev => {
          const byKey = new Map(prev.map(i => [`${i.id}:${i.type}`, i]))
          for (const i of r.items) byKey.set(`${i.id}:${i.type}`, { ...i, chain: label })
          return [...byKey.values()].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 100)
        })
      } catch { /* the next poll tries again */ } finally { running = false }
    }
    const t = setTimeout(() => { void run() }, 0)
    const id = setInterval(() => { void run() }, ACTIVITY_POLL_INTERVAL)
    const back = () => { if (document.visibilityState === 'visible') void run() }
    document.addEventListener('visibilitychange', back)
    return () => { on = false; clearTimeout(t); clearInterval(id); document.removeEventListener('visibilitychange', back) }
  }, [address, label])

  return items
}
