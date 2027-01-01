/**
 * stable-sources.ts - NAN wallets hold the USDC and EURC; the payment partner only runs bank accounts and cards.
 * When a payment needs USDC and the wallet holds too little of it but enough EURC, the shortfall is swapped from EURC
 * first (Circle swap on Arc), so the person only says how much to spend and NAN works out where it comes from.
 */
import { createPublicClient, defineChain, erc20Abi } from 'viem'
import { arcTransport } from './arc-rpc'
import type { Notify, WagmiEnv } from './agent-exec'

/** The same addresses the rest of the app uses (ramp-fund ARC_USDC, business-wallet ARC_EURC), kept here so this file stays light and testable. */
const ARC_USDC = '0x3600000000000000000000000000000000000000'
const ARC_EURC = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1'

const ARC = defineChain({ id: 5042, name: 'Arc', nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.mainnet.arc.io'] } } })
/** The price move allowed on the swap (3%, same as the Swap page), plus a cent so rounding never leaves the payment short. */
const BUFFER = 1.03

export interface ArcStables { usdc: number; eurc: number }

/** The wallet's own USDC and EURC (ERC-20 view, 6 decimals each). Throws when the chain cannot be read, so nothing is guessed. */
export async function readArcStables(wallet: string): Promise<ArcStables> {
  const client = createPublicClient({ chain: ARC, transport: arcTransport() })
  const [u, e] = await Promise.all([
    client.readContract({ address: ARC_USDC, abi: erc20Abi, functionName: 'balanceOf', args: [wallet as `0x${string}`] }),
    client.readContract({ address: ARC_EURC, abi: erc20Abi, functionName: 'balanceOf', args: [wallet as `0x${string}`] }),
  ])
  return { usdc: Number(u) / 1e6, eurc: Number(e) / 1e6 }
}

/** How much EURC to swap so the wallet ends up with `needUsdc` of USDC, or null when USDC already covers it or EURC cannot. Pure, so it can be tested. */
export function eurcToSwap(needUsdc: number, have: ArcStables): number | null {
  const short = needUsdc - have.usdc
  if (!(short > 0.005)) return null
  const amount = Math.ceil((short * BUFFER + 0.01) * 100) / 100
  if (amount > Math.floor(have.eurc * 100) / 100) return null
  return amount
}

/**
 * Makes sure the wallet holds `needUsdc` of USDC, swapping from EURC when USDC is short and EURC covers the rest.
 * Returns true when a swap was made. Never swaps more than the shortfall needs, and does nothing when USDC already covers it.
 */
export async function ensureWalletUsdc(wallet: string, needUsdc: number, env: WagmiEnv, notify: Notify): Promise<boolean> {
  let have: ArcStables
  try { have = await readArcStables(wallet) } catch { return false } // cannot read: the normal USDC payment path decides
  const amount = eurcToSwap(needUsdc, have)
  if (amount === null) return false
  notify(`Using ${amount.toFixed(2)} EURC from your wallet, converting to USDC…`)
  const { runAgentSwap } = await import('./agent-exec')
  await runAgentSwap({ fromToken: 'EURC', toToken: 'USDC', amount: amount.toFixed(2) }, env, notify)
  return true
}

/** Arc charges its network fee in USDC, from the same wallet. A few cents are kept back so a payment of the whole balance can still be sent. */
export const NETWORK_FEE_ALLOWANCE = 0.02

/** How much more USDC the wallet needs to send `needUsdc` and pay the network fee, or null when it has enough. Pure, so it can be tested. */
export function usdcShortfall(needUsdc: number, haveUsdc: number): number | null {
  const short = Math.round((needUsdc + NETWORK_FEE_ALLOWANCE - haveUsdc) * 100) / 100
  return short > 0 ? short : null
}

/**
 * Stops a payment that the wallet cannot cover once the network fee is added, before the PIN window opens, with a plain message.
 * (Without it the wallet's approval window can close with no clear reason.) Does nothing when the balance cannot be read.
 */
export async function assertUsdcForPayment(wallet: string, needUsdc: number): Promise<void> {
  let have: ArcStables
  try { have = await readArcStables(wallet) } catch { return }
  const short = usdcShortfall(needUsdc, have.usdc)
  if (short === null) return
  throw new Error(`Your wallet has $${have.usdc.toFixed(2)} USDC. This payment is $${needUsdc.toFixed(2)} and the network fee is paid from the same wallet, so add at least $${short.toFixed(2)} more USDC and try again. Nothing was spent.`)
}

/** How much EURC to swap toward a USDC shortfall when EURC covers only part of it (the rest comes from held money): all it can give, up to what is needed. Null when none is worth swapping. */
export function eurcPartialSwap(needUsdc: number, have: ArcStables): number | null {
  const short = needUsdc - have.usdc
  if (!(short > 0.005)) return null
  const want = Math.ceil((short * BUFFER + 0.01) * 100) / 100
  const give = Math.min(want, Math.floor(have.eurc * 100) / 100)
  return give >= 0.05 ? give : null
}

/** The smallest amount the banking partner turns into USDC, in dollars. Held money under it stays where it is. */
export const HELD_CONVERT_MIN_USD = 5
/** A little is kept back from what is counted as coverable, so a small move in a price never leaves a payment short. */
const COVER_HAIRCUT = 0.99

/**
 * How much MORE than the wallet's USDC can be spent in one payment: the wallet's EURC (swapped to USDC) and held bank money worth the partner's minimum
 * or more (turned into USDC and moved to the wallet). Naira is left out because it only converts from the holder's own name. Pure, so it can be tested.
 */
export function extraSpendableUsd(a: { eurc: number; eurPerUsd?: number; fiat: Array<{ currency: string; usd: number }> }): number {
  const eurc = a.eurPerUsd && a.eurPerUsd > 0 && a.eurc > 0 ? (a.eurc / a.eurPerUsd) * COVER_HAIRCUT : 0
  const held = a.fiat.reduce((n, p) => (p.currency !== 'NGN' && p.currency !== 'NGN2' && p.usd >= HELD_CONVERT_MIN_USD ? n + p.usd * COVER_HAIRCUT : n), 0)
  return Math.floor((eurc + held) * 100) / 100
}
