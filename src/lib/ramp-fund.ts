/**
 * ramp-fund.ts - pays a Paycrest order from the user's Arc USDC.
 *
 * Paycrest takes USDC on Base, not Arc. So the USDC is bridged (Circle CCTP, with Circle's forwarding
 * service doing the mint) straight into the order's deposit address on Base. The user approves once; no
 * Base wallet or gas is needed. The amount bridged is raised just enough that the amount arriving equals
 * what the order asks for, because Paycrest credits only a full deposit.
 *
 * Works for all three login types: browser wallet, passkey and email/Google (Circle PIN).
 */
import { AppKit } from '@circle-fin/app-kit'
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import type { EIP1193Provider } from 'viem'
import { getPasskeyAdapter } from '../components/CirclePasskeyLogin'
import { useAppStore } from '../store/appStore'
import { executeWithGuard } from './circle-execute'
import { ensureCircleCreds, getClientKey, SESSION_EXPIRED_MSG } from './circle-session'
import type { WagmiEnv } from './agent-exec'
import type { BridgeCost } from './ramp-math'

const CCTP_FEE_API = 'https://iris-api.circle.com/v2/burn/USDC/fees'
const ARC_DOMAIN = 26
const BASE_DOMAIN = 6
const ARC_CHAIN_ID = 5042
const ADDR = /^0x[0-9a-fA-F]{40}$/

export type Notify = (message: string) => void
type Kind = 'wagmi' | 'passkey' | 'ucw'

function kindOf(env: WagmiEnv): Kind {
  const auth = useAppStore.getState().auth
  if (env.address) return 'wagmi'
  if (auth?.isPasskeyUser) return 'passkey'
  if (auth?.userToken) return 'ucw'
  throw new Error('No wallet available. Sign in with email or passkey, or connect a browser wallet.')
}

// ── the maths ────────────────────────────────────────────────────────────────

export { grossForNet, formatUsdc, type BridgeCost } from './ramp-math'

/** Live Arc to Base transfer costs from Circle. Throws when they cannot be read, so we never guess with money. */
export async function fetchBridgeCost(): Promise<BridgeCost> {
  type Tier = { finalityThreshold?: number; transferType?: string; minimumFee?: number; forwardFee?: { high?: number | string } }
  const get = async (suffix: string): Promise<Tier[]> => {
    const r = await fetch(`${CCTP_FEE_API}/${ARC_DOMAIN}/${BASE_DOMAIN}${suffix}`)
    if (!r.ok) throw new Error('Could not read the transfer fees from Circle.')
    const d = await r.json() as Tier[]
    if (!Array.isArray(d)) throw new Error('Could not read the transfer fees from Circle.')
    return d
  }
  const [plain, forwarded] = await Promise.all([get(''), get('?forward=true')])
  const fast = plain.find(t => t.finalityThreshold === 1000 || t.transferType === 'fast')
  const bps = fast && typeof fast.minimumFee === 'number' ? fast.minimumFee : NaN
  const tier = forwarded.find(t => t.finalityThreshold === 1000) ?? forwarded[0]
  const minor = Number(tier?.forwardFee?.high)
  if (!Number.isFinite(bps) || !Number.isFinite(minor)) throw new Error('Could not read the transfer fees from Circle.')
  return { bps, forwardFee: minor / 1e6 }
}

// ── who is paying ────────────────────────────────────────────────────────────

/** The address that identifies this person's payouts (their main NAN wallet). */
export function payerAddress(env: WagmiEnv): string {
  const auth = useAppStore.getState().auth
  const kind = kindOf(env)
  const a = kind === 'wagmi' ? env.address : kind === 'passkey' ? auth?.walletAddress : auth?.circleWalletAddress ?? auth?.walletAddress
  if (!a || !ADDR.test(a)) throw new Error('Could not find your wallet address. Please sign in again.')
  return a
}

async function walletList(token: string) {
  const r = await fetch('/api/wallet', { headers: { 'x-user-token': token } })
  const d = await r.json().catch(() => ({})) as { wallets?: { id: string; address: string; blockchain?: string; accountType?: string }[] }
  return d.wallets ?? []
}

async function pin(challengeId: string, userToken: string, encryptionKey: string): Promise<void> {
  const sdk = new W3SSdk({ appSettings: { appId: (import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? '' } })
  sdk.setAuthentication({ userToken, encryptionKey })
  await new Promise<void>((resolve, reject) => {
    executeWithGuard(sdk, challengeId, (err) => { if (err) reject(new Error(err instanceof Error ? err.message : 'PIN approval failed')); else resolve() })
  })
}

/**
 * Where a refund goes if a payout cannot complete. It must be a wallet the user controls on Base:
 * the same address for browser wallets and passkeys, and for email wallets their own Base wallet
 * (created once with the PIN if they do not have one yet).
 */
export async function refundAddressOnBase(env: WagmiEnv, notify: Notify): Promise<string> {
  const kind = kindOf(env)
  if (kind !== 'ucw') return payerAddress(env)
  const auth = useAppStore.getState().auth
  if (!auth?.userToken) throw new Error(SESSION_EXPIRED_MSG)
  const creds = await ensureCircleCreds()
  const token = creds.userToken ?? auth.userToken
  const pick = async () => (await walletList(token)).filter(w => w.blockchain === 'BASE')[0]
  let w = await pick()
  if (!w) {
    if (!creds.encryptionKey) throw new Error(SESSION_EXPIRED_MSG)
    notify('One-time setup: approve with your PIN to create your Base wallet for refunds.')
    const r = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ucw-create-wallet', userToken: token, blockchain: 'BASE' }) })
    const d = await r.json().catch(() => ({})) as { challengeId?: string; error?: string }
    if (!r.ok || d.error || !d.challengeId) throw new Error(d.error ?? 'Could not start wallet setup.')
    await pin(d.challengeId, token, creds.encryptionKey)
    for (let i = 0; i < 8 && !w; i++) { await new Promise(res => setTimeout(res, 1500)); w = await pick() }
    if (!w) throw new Error('Your Base wallet is still being created. Wait a few seconds and try again.')
  }
  if (!ADDR.test(w.address)) throw new Error('Could not read your Base wallet address.')
  return w.address
}

// ── the payment ──────────────────────────────────────────────────────────────

interface BridgeStep { name: string; state: string; txHash?: string; error?: string; message?: string; reason?: string }
interface BridgeResult { steps?: BridgeStep[]; state?: string }

/** Runs the Arc to Base bridge for a Circle (PIN) wallet, asking for the PIN at each step. Returns the Arc transaction hash. */
async function streamUcwBridge(a: { token: string; encryptionKey: string; walletId: string; walletAddress: string; gross: string; receiveAddress: string; notify: Notify; accountType?: 'SCA' }): Promise<string> {
  const { token, walletId, walletAddress, gross, receiveAddress, notify, accountType } = a
  const creds = { encryptionKey: a.encryptionKey }
  notify('Approve the payment with your PIN.')
  const resp = await fetch('/api/wallet', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'ucw-bridge-stream', userToken: token, walletAddress, walletId, accountType, fromChain: 'Arc', destChain: 'Base', amount: gross, recipientAddress: receiveAddress, skipPlatformFee: true }),
  })
  if (!resp.ok || !resp.body) { const e = await resp.json().catch(() => ({})) as { error?: string }; throw new Error(e.error ?? `Payment failed (HTTP ${resp.status})`) }
  const reader = resp.body.getReader(), decoder = new TextDecoder()
  let buffer = '', txHash = '', done = false
  outer: while (true) {
    const { value, done: end } = await reader.read()
    if (end) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n'); buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      let evt: { type?: string; challengeId?: string; step?: string; txHash?: string; message?: string }
      try { evt = JSON.parse(line) as typeof evt } catch { continue }
      if (evt.type === 'challenge' && evt.challengeId) {
        notify(evt.step === 'approve' ? 'Approve step 1 of 2 with your PIN.' : 'Approve step 2 of 2 with your PIN.')
        await pin(evt.challengeId, token, creds.encryptionKey)
      } else if (evt.type === 'done') { txHash = evt.txHash ?? ''; done = true; break outer }
      else if (evt.type === 'error') throw new Error(evt.message ?? 'Payment failed')
    }
  }
  if (!done) throw new Error('The connection ended before the payment was confirmed. Check your Activity before trying again.')
  return txHash
}

/** Bridges `gross` USDC from Arc into `receiveAddress` on Base. Returns the Arc transaction hash. */
export async function bridgeToDepositAddress(args: { receiveAddress: string; gross: string; env: WagmiEnv; notify: Notify; source?: 'main' | 'agent' }): Promise<string> {
  const { receiveAddress, gross, env, notify, source = 'main' } = args
  if (!ADDR.test(receiveAddress)) throw new Error('The payment partner sent an invalid deposit address.')
  const kind = kindOf(env)
  const auth = useAppStore.getState().auth

  if (source === 'agent') {
    const aw = useAppStore.getState().agentWallet
    if (!aw.provisioned || !aw.userToken || !aw.walletId || !aw.address || !aw.encryptionKey) {
      throw new Error('Your Agent Wallet session has expired. Open the Agent Wallet tab, sign in again, and retry.')
    }
    return streamUcwBridge({ token: aw.userToken, encryptionKey: aw.encryptionKey, walletId: aw.walletId, walletAddress: aw.address, gross, receiveAddress, notify, accountType: 'SCA' })
  }

  if (kind === 'ucw') {
    if (!auth?.userToken) throw new Error(SESSION_EXPIRED_MSG)
    const creds = await ensureCircleCreds()
    if (!creds.encryptionKey) throw new Error(SESSION_EXPIRED_MSG)
    const token = creds.userToken ?? auth.userToken
    let walletId = auth.circleWalletId, walletAddress = auth.circleWalletAddress
    if (!walletId || !walletAddress) {
      const w = (await walletList(token))[0]
      walletId = w?.id; walletAddress = w?.address
    }
    if (!walletId || !walletAddress) throw new Error('Could not load your Circle wallet. Please log out and in again.')

    return streamUcwBridge({ token, encryptionKey: creds.encryptionKey, walletId, walletAddress, gross, receiveAddress, notify })
  }

  // Browser wallet and passkey: App Kit signs here in the browser.
  const appKit = new AppKit()
  let adapter
  if (kind === 'passkey') {
    const clientKey = getClientKey()
    if (!clientKey) throw new Error('Passkey wallet is not configured (VITE_CLIENT_KEY missing).')
    adapter = await getPasskeyAdapter({ clientKey })
    notify('Approve the payment with your passkey.')
  } else {
    if (!env.connector) throw new Error('Wallet not connected.')
    if (env.chainId !== ARC_CHAIN_ID) {
      if (!env.switchChainAsync) throw new Error('Please switch your wallet to Arc and try again.')
      try { await env.switchChainAsync({ chainId: ARC_CHAIN_ID }) } catch { throw new Error('Please switch your wallet to Arc and try again.') }
    }
    adapter = await createViemAdapterFromProvider({ provider: (await env.connector.getProvider()) as EIP1193Provider })
    notify('Confirm the payment in your wallet.')
  }
  type Chain = Parameters<InstanceType<typeof AppKit>['bridge']>[0]['from']['chain']
  const result = await appKit.bridge({
    from: { adapter, chain: 'Arc' as Chain },
    to: { chain: 'Base' as Chain, recipientAddress: receiveAddress, useForwarder: true },
    amount: gross,
  } as never) as BridgeResult

  const steps = result.steps ?? []
  const failed = steps.find(s => s.state === 'error')
  const ok = result.state === 'success' || result.state === 'pending' || steps.filter(s => s.name !== 'mint').every(s => s.state === 'success')
  if (!ok || failed) {
    const detail = failed ? String(failed.error ?? failed.message ?? failed.reason ?? `${failed.name} step failed`) : `The payment ended in state "${String(result.state ?? 'unknown')}".`
    throw new Error(detail.slice(0, 300))
  }
  return steps.find(s => s.name === 'burn')?.txHash ?? ''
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
