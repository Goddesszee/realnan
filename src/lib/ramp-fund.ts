/**
 * ramp-fund.ts - pays a "send to bank" order from the user's Arc USDC.
 *
 * Proxim asks for the USDC on Arc, the chain NAN wallets already live on. So paying is a plain USDC transfer
 * of the exact amount the order asks for, from the main wallet or the Agent Wallet. No bridge, no second
 * wallet, no refund address.
 *
 * Works for all login types: browser wallet and passkey (signed here with App Kit), email/Google (Circle PIN),
 * and the Agent Wallet (Circle PIN).
 */
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { createWalletClient, custom, defineChain, erc20Abi, type EIP1193Provider } from 'viem'
import { sendFromPasskeyWallet } from '../components/CirclePasskeyLogin'
import { useAppStore } from '../store/appStore'
import { executeWithGuard, primeCircleSdk } from './circle-execute'
import { getClientKey } from './circle-session'
import type { WagmiEnv } from './agent-exec'
import { ensureAgentSession } from './agent-session'

const ARC_CHAIN_ID = 5042
const ARC_CHAIN = defineChain({ id: ARC_CHAIN_ID, name: 'Arc', nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.mainnet.arc.io'] } } })
/** USDC on Arc (same address the Send screen uses). */
export const ARC_USDC = '0x3600000000000000000000000000000000000000'
const ADDR = /^0x[0-9a-fA-F]{40}$/

export type Notify = (message: string) => void
type Kind = 'wagmi' | 'passkey' | 'ucw'

function kindOf(env: WagmiEnv): Kind {
  const auth = useAppStore.getState().auth
  if (env.address) return 'wagmi'
  if (auth?.isPasskeyUser) return 'passkey'
  // An email or Google wallet is known by its address even while its session key is not in memory yet (it is memory only, so it is gone after a reload):
  // the PIN step fetches a fresh one, and says so plainly if it cannot.
  if (auth?.userToken || auth?.circleWalletAddress) return 'ucw'
  if (auth?.walletAddress) throw new Error('Your wallet is not connected. Reconnect it, then try again.')
  throw new Error('No wallet available. Sign in with email or passkey, or connect a browser wallet.')
}

export const formatUsdc = (n: number): string => n.toFixed(6)

// ── who is paying ────────────────────────────────────────────────────────────

/** The address that identifies this person's payouts (their main NAN wallet). */
export function payerAddress(env: WagmiEnv): string {
  const auth = useAppStore.getState().auth
  // A signed-in session whose sign-in method is not known yet (right after a reload) still has its wallet address, so fall back to it
  // instead of reporting the person as signed out.
  let kind: Kind | null = null
  try { kind = kindOf(env) } catch { /* decided by the address below */ }
  const a = kind === 'wagmi' ? env.address : kind === 'passkey' ? auth?.walletAddress : auth?.circleWalletAddress ?? auth?.walletAddress
  if (!a || !ADDR.test(a)) throw new Error('Could not find your wallet address. Please sign in again.')
  return a
}

/** True for the "nobody can spend from here" addresses sandbox orders use. Real USDC must never go there. */
function isBurnAddress(a: string): boolean {
  const h = a.toLowerCase().replace(/^0x/, '')
  return /^0*$/.test(h) || /^0*dead$/.test(h) || /^0{30,}[0-9a-f]{1,10}$/.test(h)
}

async function pin(challengeId: string, userToken: string, encryptionKey: string): Promise<void> {
  const sdk = new W3SSdk({ appSettings: { appId: (import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? '' } })
  await primeCircleSdk(sdk)
  sdk.setAuthentication({ userToken, encryptionKey })
  await new Promise<void>((resolve, reject) => {
    executeWithGuard(sdk, challengeId, (err) => { if (err) reject(new Error(err instanceof Error ? err.message : 'PIN approval failed')); else resolve() })
  })
}

// ── the payment ──────────────────────────────────────────────────────────────

export interface SendArgs {
  /** The funding address from the order (Arc). */
  to: string
  /** USDC, exactly what the order asks for. */
  amount: string
  env: WagmiEnv
  notify: Notify
  source?: 'main' | 'agent'
  /** Sends from an email/Google (PIN) main wallet. Must return the transaction hash or throw. */
  sendFromPinWallet: (to: string, amount: string) => Promise<string>
  /** Always send through `sendFromPinWallet`, whatever wallet the person signed in with (the business wallet is a Circle wallet for every sign-in). */
  viaCircle?: boolean
  /** What the approval is for, shown in the prompt ("moving $5 from your wallet to fund your card"). Defaults to "the payment". */
  purpose?: string
}

/** Sends `amount` USDC on Arc to `to`. Returns the transaction hash when the wallet reports one. */
export async function sendUsdcOnArc(args: SendArgs): Promise<string> {
  const { to, amount, env, notify, source = 'main', sendFromPinWallet, viaCircle, purpose } = args
  const what = purpose ?? 'the payment'
  if (!ADDR.test(to) || isBurnAddress(to)) throw new Error('The payment partner sent an invalid deposit address. Nothing was sent.')
  if (!(Number(amount) > 0)) throw new Error('Invalid amount. Nothing was sent.')

  if (source === 'agent') {
    await ensureAgentSession()
    const aw = useAppStore.getState().agentWallet
    if (!aw.provisioned || !aw.userToken || !aw.walletId || !aw.encryptionKey) {
      throw new Error('Your Agent Wallet session has expired. Open the Agent Wallet tab, sign in again, and retry.')
    }
    notify(`Approve ${what} with your Agent Wallet PIN.`)
    const r = await fetch('/api/agent-wallet', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-token': aw.userToken },
      body: JSON.stringify({ action: 'send', userToken: aw.userToken, to, amount, walletId: aw.walletId }),
    })
    const d = await r.json().catch(() => ({})) as { challengeId?: string; error?: string }
    if (!r.ok || d.error || !d.challengeId) throw new Error(d.error ?? 'Could not start the payment.')
    await pin(d.challengeId, aw.userToken, aw.encryptionKey)
    return ''
  }

  // The business wallet is always a Circle wallet, whatever the person signed in with.
  const kind = viaCircle ? 'ucw' : kindOf(env)
  if (kind === 'ucw' || viaCircle) {
    notify(`Approve ${what} with your PIN.`)
    return sendFromPinWallet(to, amount)
  }

  const raw = BigInt(Math.round(Number(amount) * 1e6))

  // Passkey wallet: the same transfer the Send screen makes.
  if (kind === 'passkey') {
    const clientKey = getClientKey()
    if (!clientKey) throw new Error('Passkey wallet is not configured (VITE_CLIENT_KEY missing).')
    notify(`Approve ${what} with your passkey.`)
    return sendFromPasskeyWallet({ clientKey, to: to as `0x${string}`, amount: raw })
  }

  // Browser wallet: the wallet signs and sends a plain USDC transfer. Nothing else reads the chain first, so a slow public node cannot block it.
  if (!env.connector || !env.address) throw new Error('Wallet not connected.')
  if (env.chainId !== ARC_CHAIN_ID) {
    if (!env.switchChainAsync) throw new Error('Please switch your wallet to Arc and try again.')
    try { await env.switchChainAsync({ chainId: ARC_CHAIN_ID }) } catch { throw new Error('Please switch your wallet to Arc and try again.') }
  }
  const provider = (await env.connector.getProvider()) as EIP1193Provider
  const wallet = createWalletClient({ account: env.address as `0x${string}`, chain: ARC_CHAIN, transport: custom(provider) })
  notify(`Confirm ${what} in your wallet.`)
  try {
    return await wallet.writeContract({ address: ARC_USDC, abi: erc20Abi, functionName: 'transfer', args: [to as `0x${string}`, raw] })
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    if (/user rejected|denied|cancel/i.test(m)) throw new Error('You cancelled the payment. Nothing was sent.')
    throw new Error(m.split('\n')[0].slice(0, 300) || 'The payment did not go through.')
  }
}

/** Reads the Agent Wallet balance from the server and saves it. Returns the balance, or null when it cannot be read. */
export async function refreshAgentBalance(): Promise<number | null> {
  const { agentWallet: aw, setAgentWallet } = useAppStore.getState()
  if (!aw.provisioned || !aw.userToken) return null
  try {
    const r = await fetch('/api/agent-wallet', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-token': aw.userToken }, body: JSON.stringify({ action: 'status', userToken: aw.userToken }) })
    const d = await r.json() as { balance_usdc?: string }
    if (d.balance_usdc === undefined) return null
    setAgentWallet({ balance_usdc: d.balance_usdc, lastRefreshed: new Date().toISOString() })
    return parseFloat(d.balance_usdc) || 0
  } catch { return null }
}
