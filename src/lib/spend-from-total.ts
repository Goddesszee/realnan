/**
 * spend-from-total.ts - a payment is paid from the person's whole balance, not only the USDC that happens to sit in the wallet.
 * When the wallet holds too little USDC, the rest is brought in by itself: first EURC from the wallet (swapped to USDC), then held bank money
 * (converted by the banking partner and moved to the wallet). The person only says how much to pay. Personal wallet only.
 */
import { eurcPartialSwap, readArcStables, type ArcStables } from './stable-sources'
import { settleToWallet } from './proxim-customer'
import type { Notify, WagmiEnv } from './agent-exec'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export interface CoverArgs {
  wallet: string
  needUsdc: number
  env: WagmiEnv
  notify: Notify
  /** How long to wait for held money to reach the wallet. */
  maxWaitMs?: number
}

/** Makes the wallet hold `needUsdc` of USDC. Returns true when something was brought in. Throws a plain message when the total cannot cover it. */
export async function coverFromTotal(a: CoverArgs): Promise<boolean> {
  let have: ArcStables
  try { have = await readArcStables(a.wallet) } catch { return false } // cannot read: the normal payment path decides
  if (have.usdc >= a.needUsdc) return false

  // 1. EURC in the wallet, as much as is needed (or as much as there is).
  const swap = eurcPartialSwap(a.needUsdc, have)
  if (swap !== null) {
    a.notify(`Using ${swap.toFixed(2)} EURC from your balance, converting to USDC…`)
    const { runAgentSwap } = await import('./agent-exec')
    await runAgentSwap({ fromToken: 'EURC', toToken: 'USDC', amount: swap.toFixed(2) }, a.env, a.notify)
    await sleep(2000)
    have = await readArcStables(a.wallet).catch(() => have)
    if (have.usdc >= a.needUsdc) return true
  }

  // 2. Held bank money: the partner turns each held currency into USDC and it is moved to this wallet. It takes a little while, so it is followed.
  a.notify('Adding your held money to your wallet…')
  const address = a.wallet
  const until = Date.now() + (a.maxWaitMs ?? 90_000)
  let nextAsk = 0
  for (;;) {
    if (Date.now() >= nextAsk) {
      await settleToWallet(address, 'personal', 0)
      nextAsk = Date.now() + 15_000
    }
    await sleep(3000)
    have = await readArcStables(a.wallet).catch(() => have)
    if (have.usdc >= a.needUsdc) return true
    if (Date.now() >= until) break
  }
  throw new Error(`Your balance covers this, but $${Math.max(0, a.needUsdc - have.usdc).toFixed(2)} of it is not in your wallet yet. It may still be converting, or held in an amount under $5. Nothing was sent. Please try again in a minute.`)
}
