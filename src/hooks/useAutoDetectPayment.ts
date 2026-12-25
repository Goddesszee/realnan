/**
 * useAutoDetectPayment - notices that a payment has arrived, whichever way the payer sent it (card, wallet, another chain, bank transfer or Nαn).
 * Every route ends the same way: USDC lands in the recipient's wallet on Arc. So this watches that wallet while the pay page is open and
 * calls `onFound` with the transaction once a payment of at least `min` has arrived since the page opened. It also checks the moment the
 * payer comes back to the page (from their bank app, card page or wallet), so the receipt appears without pressing anything.
 */
import { useEffect, useRef } from 'react'

export interface ArrivedPayment { verified: boolean; amount: number; from?: string; at?: string; txHash: string }

const EVERY_MS = 10_000

export function useAutoDetectPayment({ to, min, since, enabled, onFound }: {
  to?: string | null; min: number; since: number; enabled: boolean; onFound: (p: ArrivedPayment) => void
}) {
  const found = useRef(onFound)
  useEffect(() => { found.current = onFound })

  useEffect(() => {
    if (!enabled || !to || !(min > 0)) return
    let on = true
    let busy = false
    const check = async () => {
      if (!on || busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        const r = await fetch(`/api/pay-arrival?to=${encodeURIComponent(to)}&min=${encodeURIComponent(String(min))}&since=${since}`)
        const j = await r.json() as Partial<ArrivedPayment>
        if (on && r.ok && j.verified && j.txHash) { on = false; found.current({ verified: true, amount: Number(j.amount) || min, from: j.from, at: j.at, txHash: j.txHash }) }
      } catch { /* offline or busy: the next check tries again */ } finally { busy = false }
    }
    const first = setTimeout(() => { void check() }, 3_000)
    const timer = setInterval(() => { void check() }, EVERY_MS)
    const back = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => { on = false; clearTimeout(first); clearInterval(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back) }
  }, [enabled, to, min, since])
}
