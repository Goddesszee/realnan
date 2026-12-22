/**
 * api/_proxim-device.ts - lets a person open their cards and accounts on any device.
 *
 * A device is allowed in by a secret code (the server keeps only its hash). A new device gets its own code once the person
 * proves they own the wallet: a signed one-time message (browser wallet or passkey wallet) or a live sign-in session (email
 * and Google wallets). Several devices can be allowed at once, and each can be removed.
 */
import crypto from 'crypto'
import { createPublicClient, http, verifyMessage, defineChain } from 'viem'
import { initiateUserControlledWalletsClient } from '@circle-fin/user-controlled-wallets'
import { requireCircleKey } from './_circle-key.js'

export interface Device { id: string; hash: string; label: string; at: number }
interface Holder { tokenHash: string; createdAt: number; devices?: Device[] }

export const MAX_DEVICES = 8
export const sha = (v: string) => crypto.createHash('sha256').update(v).digest('hex')

/** The text a person signs to prove they own the wallet. The nonce makes it good for one use, for five minutes. */
export const deviceMessage = (address: string, nonce: string) =>
  `NAN: allow a new device\nWallet: ${address.toLowerCase()}\nCode: ${nonce}\nThis lets a new device open your cards and accounts. Only sign it if you started this.`

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) }

/** Every device that may enter: the first one the account was set up on, then the ones added later. */
export function devicesOf(c: Holder): Device[] {
  return [{ id: 'first', hash: c.tokenHash, label: 'First device', at: c.createdAt }, ...(c.devices ?? [])].filter(d => d.hash)
}

/** The device a token belongs to, or null. Checks every device without stopping early. */
export function deviceFor(c: Holder, token: string): Device | null {
  const h = sha(token)
  let found: Device | null = null
  for (const d of devicesOf(c)) if (same(h, d.hash) && !found) found = d
  return found
}

const arcRpc = () => {
  const direct = process.env.RPC_URL_Arc
  if (direct) return direct
  const chains = (process.env.RPC_PROXY_CHAINS || '').split(',')
  if (process.env.RPC_PROXY_BASE_URL && chains.includes('Arc')) return `${process.env.RPC_PROXY_BASE_URL}/api/rpc/Arc?_rpc_token=${process.env.RPC_PROXY_TOKEN}`
  return 'https://rpc.mainnet.arc.io'
}

export type Proof = { type: 'signature'; signature: string } | { type: 'circle'; userToken: string }

/** True only when the proof shows this wallet belongs to the person asking. */
export async function verifyOwnership(address: string, message: string, proof: Record<string, unknown>): Promise<boolean> {
  try {
    if (proof.type === 'signature' && typeof proof.signature === 'string' && /^0x[0-9a-fA-F]{130,}$/.test(proof.signature)) {
      const signature = proof.signature as `0x${string}`
      const a = address as `0x${string}`
      // A normal wallet: the signature is checked with no network call.
      if (await verifyMessage({ address: a, message, signature }).catch(() => false)) return true
      // A smart wallet (passkey, multisig): the wallet contract itself is asked whether the signature is valid.
      const chain = defineChain({ id: 5042, name: 'Arc', nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 }, rpcUrls: { default: { http: [arcRpc()] } } })
      const client = createPublicClient({ chain, transport: http(arcRpc(), { timeout: 8000, retryCount: 1 }) })
      return await client.verifyMessage({ address: a, message, signature }).catch(() => false)
    }
    if (proof.type === 'circle' && typeof proof.userToken === 'string' && proof.userToken.length > 20 && proof.userToken.length < 4000) {
      // A live sign-in session: Circle only lists wallets for a valid session token, so the wallet must be one of them.
      const client = initiateUserControlledWalletsClient({ apiKey: requireCircleKey() })
      const wl = await client.listWallets({ userToken: proof.userToken })
      return (wl.data?.wallets ?? []).some(w => String(w.address ?? '').toLowerCase() === address.toLowerCase())
    }
  } catch { /* any failure means "not proven" */ }
  return false
}
