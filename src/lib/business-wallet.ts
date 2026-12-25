/**
 * business-wallet.ts - the business account's own USDC and EURC wallet on Arc (client side).
 *
 * It is a Circle wallet the person approves with their own PIN. Nαn holds no key. Two ways to have one:
 *  - 'main': the person signed in with email or Google, so it is a second wallet under that same Circle account (told apart by a reference).
 *  - 'biz':  the person signed in with a passkey or a browser wallet, which have no Circle account. The business wallet is then a separate
 *            Circle account of its own (email code and PIN). The server keeps that session sealed beside the account and refreshes it.
 */
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { useAppStore } from '../store/appStore'
import { fetchBizSession, getSession } from './auth-client'
import { restoreSession } from './session-restore'
import { executeWithGuard, primeCircleSdk } from './circle-execute'
import { ensureCircleCreds, SESSION_EXPIRED_MSG } from './circle-session'
import { safeJson } from './safe-json'

export type BusinessWalletSession = 'main' | 'biz'
export interface BusinessWallet { walletId: string; address: string; session: BusinessWalletSession }

/** EURC on Arc (6 decimals). */
export const ARC_EURC = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1' as const

/** Which kind of business wallet this sign-in gets: null when the person has no server account to keep a session with. */
export function businessWalletMode(): BusinessWalletSession | null {
  const a = useAppStore.getState().auth
  if (a?.userToken && !a?.isPasskeyUser) return 'main'
  return a?.uid ? 'biz' : null
}
export const canHaveBusinessWallet = (): boolean => businessWalletMode() !== null

/** Shown when the server no longer knows this sign-in (it ended while the person was away). The business wallet is saved on the account, so it needs one. */
export const SIGNED_OUT_MSG = 'Your sign-in has ended. Sign in again, then set up your business wallet.'

export const LOCKED_MSG = 'Your app is locked. Unlock it with your PIN or phone lock, then set up your business wallet.'

/**
 * The server did not accept the sign-in. Ask it why: a locked app needs unlocking (the lock screen opens), not a new sign-in.
 * Only a session the server truly no longer has is "signed out".
 */
export async function explainNoSession(): Promise<{ message: string; signedOut: boolean }> {
  const s = await getSession()
  if (s?.locked) { void restoreSession(); return { message: LOCKED_MSG, signedOut: false } }
  return { message: SIGNED_OUT_MSG, signedOut: true }
}

/** Goes to the sign-in page. The person's data on this device is kept. */
export function signInAgain(): void {
  const st = useAppStore.getState()
  st.setAuth(null)
  st.setActiveView('login')
}

/** What Circle's transfer call needs to send from this wallet. */
export const walletOpts = (w: BusinessWallet | null | undefined): { walletId?: string; bizSession?: boolean } =>
  w ? { walletId: w.walletId, bizSession: w.session === 'biz' } : {}

const cache = new Map<string, BusinessWallet | null>()
const key = () => useAppStore.getState().auth?.uid ?? ''

export function cachedBusinessWallet(): BusinessWallet | null | undefined { return cache.get(key()) }
export function clearBusinessWalletCache(): void { cache.clear(); bizCreds = null }
export function rememberBusinessWallet(w: BusinessWallet): void { cache.set(key(), w) }

// ── the separate Circle account's session, in memory only ────────────────────
let bizCreds: { uid: string; userToken: string; encryptionKey?: string; at: number } | null = null
/** A session for the business wallet's own Circle account. Reused for a few minutes so one payment flow does not ask the server twice. */
export async function getBizCreds(): Promise<{ userToken: string; encryptionKey?: string }> {
  // Kept per signed-in person, so a second person signing in on the same page never sees the first one's session.
  if (bizCreds && bizCreds.uid === key() && Date.now() - bizCreds.at < 8 * 60_000 && bizCreds.encryptionKey) return bizCreds
  const live = await fetchBizSession()
  bizCreds = { uid: key(), userToken: live.userToken, encryptionKey: live.encryptionKey, at: Date.now() }
  return bizCreds
}
/** Used right after setup, when the login popup has just given us a fresh key. */
export function setBizCreds(c: { userToken: string; encryptionKey?: string }): void { bizCreds = { ...c, uid: key(), at: Date.now() } }

async function post<T extends { error?: string }>(body: Record<string, unknown>): Promise<{ ok: boolean; data: T }> {
  const r = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { ok: r.ok, data: await safeJson<T>(r) }
}

/** Looks the business wallet up (null when it has not been created). Remembered per signed-in person. */
export async function findBusinessWallet(force = false): Promise<BusinessWallet | null> {
  const mode = businessWalletMode()
  if (!mode) return null
  const k = key()
  if (!force && cache.has(k)) return cache.get(k) ?? null
  if (mode === 'biz') {
    // The server knows whether this account has a business wallet of its own.
    const s = await getSession()
    const w = s?.circleBiz ? { walletId: s.circleBiz.walletId, address: s.circleBiz.address, session: 'biz' as const } : null
    if (s) cache.set(k, w)
    return w
  }
  const { userToken } = await ensureCircleCreds()
  if (!userToken) throw new Error(SESSION_EXPIRED_MSG)
  const { ok, data } = await post<{ wallet?: { walletId: string; address: string } | null; error?: string }>({ action: 'ucw-business-wallet', userToken })
  if (!ok || data.error) throw new Error(data.error ?? 'Could not read your business wallet')
  const w = data.wallet ? { ...data.wallet, session: 'main' as const } : null
  cache.set(k, w)
  return w
}

/** Creates the second wallet under a person's own Circle account (email or Google sign-ins). Passkey and browser-wallet users use the setup screen instead. */
export async function createBusinessWallet(): Promise<BusinessWallet> {
  if (businessWalletMode() !== 'main') throw new Error('Set up your business wallet with your email first.')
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
  await primeCircleSdk(sdk)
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

