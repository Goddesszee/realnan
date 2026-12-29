/**
 * Deposits from and withdrawals to other networks through the payment partner (Proxim).
 * Reads the partner's answers leniently (camelCase or snake_case, strings or objects) and checks addresses before anything is sent.
 */

import { PARTNER_BRIDGE_BPS, PARTNER_BRIDGE_FLAT_USD } from './proxim-schedule'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Networks the partner documents for each direction. Used when its own list cannot be read. */
export const EVM_DEPOSIT_CHAINS = ['Base', 'Arbitrum', 'Ethereum', 'Optimism', 'Polygon', 'Avalanche']
export const WITHDRAW_CHAINS_FALLBACK = ['Arc', 'Base', 'Arbitrum', 'Ethereum', 'Optimism', 'Polygon', 'Avalanche', 'Solana']

const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim()

/** Network names from a list such as ["Base"] or [{ name: "Base" }] or { chains: [...] }. */
export function chainNames(raw: unknown, fallback: string[]): string[] {
  let list: unknown = raw
  if (isObj(raw)) for (const k of ['chains', 'supported', 'networks', 'destinations', 'data']) { if (raw[k] !== undefined) { list = raw[k]; break } }
  const out: string[] = []
  if (Array.isArray(list)) {
    for (const x of list) {
      const n = typeof x === 'string' ? x : isObj(x) ? text(x.name) || text(x.chain) || text(x.label) || text(x.id) : ''
      if (/^[A-Za-z][A-Za-z _-]{1,23}$/.test(n)) out.push(titleCase(n))
    }
  }
  const uniq = out.filter((n, i) => out.indexOf(n) === i)
  return uniq.length ? uniq : fallback
}

export interface DepositInfo { evm: string; solana: string; near: string; evmChains: string[] }

const EVM_RE = /^0x[a-fA-F0-9]{40}$/
const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** The deposit addresses the person can use: one EVM address for every EVM network, plus Solana and NEAR. */
export function parseDepositInfo(raw: unknown): DepositInfo {
  const r = isObj(raw) ? raw : {}
  const addrs = isObj(r.addresses) ? (isObj(r.addresses.addresses) ? r.addresses.addresses : r.addresses) : {}
  const evmAnswer = isObj(r.evm) ? r.evm : {}
  const evmCandidates = [text(evmAnswer.address), text(evmAnswer.depositAddress), text(evmAnswer.evmAddress), text(addrs.evm), text(addrs.base), text(addrs.arc), text(r.arc)]
  return {
    evm: evmCandidates.find(a => EVM_RE.test(a)) ?? '',
    solana: SOL_RE.test(text(addrs.solana)) ? text(addrs.solana) : '',
    near: text(addrs.near),
    evmChains: chainNames(r.chains, EVM_DEPOSIT_CHAINS),
  }
}

export const isEvmChain = (chain: string) => !/^(solana)$/i.test(chain)
export function validAddress(chain: string, addr: string): boolean {
  return isEvmChain(chain) ? EVM_RE.test(addr) : SOL_RE.test(addr)
}

/** Nαn's own fee on a cross-chain withdrawal, in basis points (0.5%). Must match `NETWORK_FEE_BPS` in api/_nan-fees.ts. */
export const NAN_NETWORK_FEE_BPS = 50

const cents = (n: number) => Math.round(n * 100) / 100

/** What the payment partner charges for a cross-chain withdrawal: $0.35 plus 0.15%. Moving funds to another Arc address is free of it. */
export function partnerBridgeFee(chain: string, amount: number): number {
  if (/^arc$/i.test(chain) || !(amount > 0)) return 0
  return cents(PARTNER_BRIDGE_FLAT_USD + (amount * PARTNER_BRIDGE_BPS) / 10_000)
}

/** What Nαn adds to a cross-chain withdrawal: 0.5% of the amount. None for another Arc address. */
export function nanBridgeFee(chain: string, amount: number): number {
  if (/^arc$/i.test(chain) || !(amount > 0)) return 0
  return cents((amount * NAN_NETWORK_FEE_BPS) / 10_000)
}

/** The whole fee taken from a cross-chain withdrawal: the partner's $0.35 + 0.15% plus Nαn's 0.5%. */
export function bridgeFee(chain: string, amount: number): number {
  return cents(partnerBridgeFee(chain, amount) + nanBridgeFee(chain, amount))
}

/** A transaction hash or reference from a withdrawal answer, to show the person. */
export function withdrawRef(raw: unknown): string {
  const r = isObj(raw) ? raw : {}
  const inner = isObj(r.transfer) ? r.transfer : isObj(r.bridge) ? r.bridge : r
  return text(inner.txHash) || text(inner.burnTxHash) || text(inner.reference) || text(inner.id) || text(inner.orderId)
}
