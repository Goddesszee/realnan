/**
 * agent-session.ts - keeps the Agent Wallet signed in until the person logs out of it.
 * The Agent Wallet has its own Circle login. The server keeps that session beside the account and refreshes it, so after a reload or a long
 * wait the page asks the server for a fresh one instead of asking the person to sign in again. The session lives in memory only.
 */
import { useEffect } from 'react'
import { useAppStore } from '../store/appStore'
import { useAppLocked } from './app-lock'
import { AuthError, fetchAgentSession, fetchBizSession, getSession } from './auth-client'

/** A Circle session lasts about an hour; it is renewed well before that. */
const FRESH_MS = 40 * 60_000
let freshAt = 0
let inflight: Promise<boolean> | null = null

/** Remembers that the session in memory was just issued (after a sign-in to the Agent Wallet). */
export const markAgentSessionFresh = () => { freshAt = Date.now() }
/** Forgets it (after the person logs out of the Agent Wallet). */
export const clearAgentSession = () => { freshAt = 0 }

/**
 * Makes sure the Agent Wallet has a live session in memory. True when it has one. False only when the person must sign in to it again
 * (the server has none saved, or Circle ended it). Never throws.
 */
export function ensureAgentSession(force = false): Promise<boolean> {
  const aw = useAppStore.getState().agentWallet
  if (!aw.provisioned) return Promise.resolve(false)
  if (!force && aw.userToken && aw.encryptionKey && Date.now() - freshAt < FRESH_MS) return Promise.resolve(true)
  inflight ??= (async () => {
    try {
      const s = await fetchAgentSession()
      useAppStore.getState().setAgentWallet({ userToken: s.userToken, encryptionKey: s.encryptionKey, ...(s.address ? { address: s.address } : {}), ...(s.walletId ? { walletId: s.walletId } : {}) })
      freshAt = Date.now()
      return true
    } catch (e) {
      // The server could not be reached: keep what is in memory. Only a clear "ended" answer means signing in again.
      if (e instanceof AuthError && [401, 404, 409].includes(e.status)) return false
      return !!useAppStore.getState().agentWallet.userToken
    } finally { inflight = null }
  })()
  return inflight
}

/** Asks the server for a fresh business wallet session when this account has one. The server refreshes and re-saves it, so it never runs out while the app is used. */
let bizAt = 0
async function keepBusinessAlive(): Promise<void> {
  if (Date.now() - bizAt < 10 * 60_000) return
  bizAt = Date.now()
  const s = await getSession()
  if (s?.authenticated && s.circleBiz) await fetchBizSession().catch(() => undefined)
}

/**
 * Mounted once for the whole app: renews the Agent Wallet and business wallet sessions on load and every 30 minutes while the app is open,
 * so neither signs the person out. Only logging out of the wallet (or of Nαn everywhere) ends them.
 */
export function useAgentSession(): void {
  const provisioned = useAppStore(s => s.agentWallet.provisioned)
  const signedIn = useAppStore(s => !!s.auth?.uid)
  // While the app is locked the server refuses every call, so nothing can be renewed. The moment it is unlocked, renew at once.
  const locked = useAppLocked()
  useEffect(() => {
    if (!signedIn || locked) return
    const run = (force: boolean) => { if (provisioned) void ensureAgentSession(force); void keepBusinessAlive() }
    run(true)
    const id = setInterval(() => { if (document.visibilityState === 'visible') run(true) }, 30 * 60_000)
    const back = () => { if (document.visibilityState === 'visible') run(false) }
    document.addEventListener('visibilitychange', back)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', back) }
  }, [provisioned, signedIn, locked])
}
