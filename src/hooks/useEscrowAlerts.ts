import { useEffect, useRef } from 'react'
import { useAccount } from 'wagmi'
import { toast } from 'sonner'
import { useAppStore } from '../store/appStore'
import { useEscrowIdentity } from './useEscrowIdentity'
import { escrowEnabled, money, readNextOrderId, readOrders } from '../lib/escrow'

const POLL_MS = 60_000
const MAX_BACKLOG = 100
const seenKey = (a: string) => `nan_safe_seen_${a.toLowerCase()}`

/**
 * Tells a seller, from any page, when someone pays them into escrow.
 * Each check reads one number (the next order number); orders are only read when that number moves.
 * The first run on a device starts from now, so old orders do not alert.
 */
export function useEscrowAlerts(onOpen: () => void) {
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  // The business workspace listens for the business wallet's orders; the personal one for the personal wallet's.
  const { business, wallet: bizWallet } = useEscrowIdentity()
  const address = business ? bizWallet?.address : (wagmiAddress ?? auth?.circleWalletAddress)
  const openRef = useRef(onOpen)
  useEffect(() => { openRef.current = onOpen }, [onOpen])

  useEffect(() => {
    if (!escrowEnabled || !address) return
    let live = true
    const key = seenKey(address)

    const check = async () => {
      try {
        const next = await readNextOrderId()
        const stored = localStorage.getItem(key)
        if (stored === null) { localStorage.setItem(key, next.toString()); return }
        let from = BigInt(stored)
        if (next <= from) return
        if (next - from > BigInt(MAX_BACKLOG)) from = next - BigInt(MAX_BACKLOG)
        const fresh = (await readOrders(from, next)).filter(o => o.merchant.toLowerCase() === address.toLowerCase())
        if (!live) return
        localStorage.setItem(key, next.toString())
        if (fresh.length === 0) return
        const total = fresh.reduce((s, o) => s + o.amount, 0n)
        toast.success(fresh.length === 1 ? `New protected order: $${money(total)}` : `${fresh.length} new protected orders: $${money(total)}`, {
          description: 'Held in escrow until the buyer confirms.',
          action: { label: 'View', onClick: () => openRef.current() },
        })
      } catch { /* network hiccup: try again on the next check */ }
    }

    void check()
    const t = setInterval(() => { void check() }, POLL_MS)
    return () => { live = false; clearInterval(t) }
  }, [address])
}
