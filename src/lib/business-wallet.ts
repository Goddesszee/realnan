/**
 * business-wallet.ts - the business account's own USDC and EURC wallet on Arc (client side).
 *
 * A second Circle wallet under the signed-in person, approved with the person's own PIN. Nαn holds no key. Proxim keeps only the fiat side
 * of the business account. People who sign in with a browser wallet or a passkey have no Circle user, so they keep the Proxim-held business
 * balance instead (`canHaveBusinessWallet` is false for them).
 */
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { useAppStore } from '../store/appStore'
import { executeWithGuard } from './circle-execute'
import { ensureCircleCreds, SESSION_EXPIRED_MSG } from './circle-session'
import { safeJson } from './safe-json'

export interface BusinessWallet { walletId: string; address: string }

/** EURC on Arc (6 decimals). */
export const ARC_EURC = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1' as const

export function canHaveBusinessWallet(): boolean {
  const a = useAppStore.getState().auth
  return !!a?.userToken && !a?.isPasskeyUser
}

const cache = new Map<string, BusinessWallet | null>()
const key = () => useAppStore.getState().auth?.uid ?? ''

export function cachedBusinessWallet(): BusinessWallet | null | undefined { return cache.get(key()) }
export function clearBusinessWalletCache(): void { cache.clear() }

async function post<T extends { error?: string }>(body: Record<string, unknown>): Promise<{ ok: boolean; data: T }> {
  const r = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { ok: r.ok, data: await safeJson<T>(r) }
}

/** Looks the business wallet up (null when it has not been created). Remembered per signed-in person. */
export async function findBusinessWallet(force = false): Promise<BusinessWallet | null> {
  if (!canHaveBusinessWallet()) return null
  const k = key()
  if (!force && cache.has(k)) return cache.get(k) ?? null
  const { userToken } = await ensureCircleCreds()
  if (!userToken) throw new Error(SESSION_EXPIRED_MSG)
  const { ok, data } = await post<{ wallet?: BusinessWallet | null; error?: string }>({ action: 'ucw-business-wallet', userToken })
  if (!ok || data.error) throw new Error(data.error ?? 'Could not read your business wallet')
  const w = data.wallet ?? null
  cache.set(k, w)
  return w
}

/** Creates the business wallet (the person approves with their PIN) and waits until it shows up. */
export async function createBusinessWallet(): Promise<BusinessWallet> {
  const existing = await findBusinessWallet(true)
  if (existing) return existing
  const creds = await ensureCircleCreds()
  if (!creds.userToken || !creds.encryptionKey) throw new Error(SESSION_EXPIRED_MSG)
  const { ok, data } = await post<{ challengeId?: string; code?: string; error?: string }>({ action: 'ucw-business-wallet-create', userToken: creds.userToken })
  if (data.code === 'exists') { const w = await findBusinessWallet(true); if (w) return w }
  if (!ok || data.error || !data.challengeId) throw new Error(data.error ?? 'Could not start creating your business wallet')
  const appId = (import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? ''
  if (!appId) throw new Error('VITE_CIRCLE_APP_ID is not set')
  const sdk = new W3SSdk({ appSettings: { appId } })
  sdk.setAuthentication({ userToken: creds.userToken, encryptionKey: creds.encryptionKey })
  await new Promise<void>((resolve, reject) => {
    executeWithGuard(sdk, data.challengeId as string, (err) => { if (err) reject(new Error(err instanceof Error ? err.message : 'PIN approval failed')); else resolve() })
  })
  for (let i = 0; i < 10; i++) {
    const w = await findBusinessWallet(true)
    if (w) return w
    await new Promise(r => setTimeout(r, 1500))
  }
  throw new Error('Your business wallet is being created. Give it a few seconds and open this again.')
}
