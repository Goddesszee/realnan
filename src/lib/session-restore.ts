/**
 * session-restore.ts - brings a signed-in person's non-secret profile (and, for Circle wallets, a short-lived
 * session) into memory from the server, using the HttpOnly cookie. Nothing here touches browser storage.
 */
import { useAppStore, type PaywellAuth } from '../store/appStore'
import { circleSignIn, getSession, type AuthUser } from './auth-client'
import { applyServerLock, lockNow } from './app-lock'
import { canQuickSignIn } from './quick-signin'

type Restored = 'signed-in' | 'needs-wallet' | 'signed-out' | 'unknown'

/**
 * Counts completed sign-ins. A session answer that was asked for before a sign-in finished describes the person as they were
 * BEFORE it (for example "signed in, no wallet yet"), so applying it afterwards would undo the sign-in and send them back to the
 * login screen. restoreSession drops such an answer.
 */
let signInCount = 0
const noteSignIn = () => { signInCount++ }

/** Fields every sign-in method shares once the server has accepted it. */
export function authFromUser(user: AuthUser, method: string, prev: PaywellAuth | null): PaywellAuth {
  noteSignIn()
  const prevAddr = (prev?.walletAddress ?? '').toLowerCase()
  const wallets = user.wallets
  const walletAddress = method === 'passkey' || !prevAddr || !wallets.includes(prevAddr)
    ? (wallets[0] ?? prev?.walletAddress ?? '')
    : (prev?.walletAddress ?? '')
  const passkey = method === 'passkey' || (user.methods.includes('passkey') && !prev?.circleWalletAddress)
  return {
    ...prev,
    email: user.email || prev?.email || '',
    uid: user.uid,
    legacy: user.legacy,
    // Not a secret: the user id. The real session is the HttpOnly cookie.
    sessionToken: user.uid,
    walletAddress,
    walletId: prev?.walletId ?? walletAddress,
    // A passkey account stays a passkey account when it is opened with Google on another device.
    // Its smart wallet is also the wallet the home screen, balances and sends read, so it fills those fields too.
    ...(passkey ? { isPasskeyUser: true, circleWalletAddress: walletAddress, circleWalletId: walletAddress } : {}),
    // An account with a Circle wallet always shows it as its wallet (Home reads this), even before the session answer arrives.
    ...(!passkey && user.methods.includes('circle') && walletAddress ? { circleWalletAddress: prev?.circleWalletAddress ?? walletAddress, circleWalletId: prev?.circleWalletId ?? prev?.walletId ?? walletAddress } : {}),
  }
}

/** Reads the server session. Signed out on the server means signed out here too (local data is kept). */
export async function restoreSession(): Promise<Restored> {
  const asked = signInCount
  const s = await getSession()
  if (!s) return 'unknown'
  // A sign-in finished while this answer was on its way: it is out of date, so leave the newer sign-in alone.
  if (asked !== signInCount) return 'unknown'
  const store = useAppStore.getState()
  // The server holds this session locked (the person has phone unlock): show the lock screen, do not sign them out.
  if (s.locked && store.auth?.uid) { lockNow({ serverAlready: true }); return 'unknown' }
  if (!s.authenticated || !s.user) {
    // This phone can open the app again with its PIN or its own lock: keep the person's data and show "Welcome back", not the full sign-in.
    // Logging out is the only thing that removes this (it forgets the PIN and the phone lock).
    if (store.auth?.uid && !store.auth.isPasskeyUser && canQuickSignIn(store.auth.uid)) { lockNow({ serverAlready: true }); return 'unknown' }
    if (store.auth) store.setAuth(null)
    return 'signed-out'
  }
  const next = authFromUser(s.user, s.method ?? '', store.auth)
  if (s.circle) {
    next.circleWalletAddress = s.circle.address
    next.circleWalletId = s.circle.walletId
    next.walletAddress = s.circle.address
    next.walletId = s.circle.walletId
  }
  store.setAuth(next)
  // The "ask me to sign in again" time follows the account across devices.
  applyServerLock(s.lock)
  if (s.circle) void useAppStore.getState().refreshCircleToken()
  // Rewrites the saved state so any token an older version left in localStorage is gone.
  useAppStore.setState({})
  // A Google account whose wallet step never finished: it is signed in but has nowhere to hold money yet.
  if (!s.circle && s.user.wallets.length === 0) return 'needs-wallet'
  return 'signed-in'
}

/** After Circle (email or Google) approves a login: the server checks the Circle session, then sets the cookie. */
export async function bindCircleLogin(login: { userToken: string; refreshToken?: string; deviceId?: string }) {
  const r = await circleSignIn(login)
  noteSignIn()
  return { user: r.user, wallet: r.wallet }
}
