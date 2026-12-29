import { fetchWithTimeout } from './fetch-timeout'
/**
 * auth-client.ts - talks to /api/auth. Nothing here is ever written to localStorage or sessionStorage:
 * the session itself is an HttpOnly cookie the page cannot read, and any Circle token it receives
 * stays in memory only.
 */
export interface AuthUser { uid: string; email: string; legacy: boolean; methods: string[]; wallets: string[] }

export class AuthError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code }
}

async function call<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetchWithTimeout('/api/auth', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, action }),
  }, 30_000)
  const data = await res.json().catch(() => ({})) as T & { error?: string; code?: string }
  if (!res.ok) throw new AuthError(data.error || 'Sign-in failed. Please try again.', res.status, data.code)
  return data
}

export interface SessionInfo {
  authenticated: boolean
  user?: AuthUser
  method?: string
  circle?: { address: string; walletId: string } | null
  /** The business wallet's own Circle account (passkey and browser-wallet sign-ins). */
  circleBiz?: { address: string; walletId: string } | null
  circleAgent?: { address: string; walletId: string } | null
  /** The person's saved "ask me to sign in again" time in seconds (see app-lock), or null if they never chose one. */
  lock?: number | null
  /** True when the account is locked and waiting for the phone's own lock (the account is not shared until then). */
  locked?: boolean
}

/** null means "could not reach the server" (stay as you are); authenticated:false means the server says you are signed out. */
export async function getSession(): Promise<SessionInfo | null> {
  try {
    const res = await fetchWithTimeout('/api/auth?action=session', { credentials: 'same-origin', cache: 'no-store' }, 10_000)
    if (res.status === 401) return { authenticated: false }
    // Busy (429), blocked (403) or down: that says nothing about the sign-in, so it must never read as "signed out".
    if (!res.ok) return null
    return await res.json() as SessionInfo
  } catch { return null }
}

export const requestNonce = (purpose: 'google' | 'passkey' | 'wallet' | 'link', address?: string) =>
  call<{ nonceId: string; nonce?: string; message?: string }>('nonce', { purpose, address })

export const googleSignIn = (credential: string, nonceId: string) =>
  call<{ user: AuthUser; created: boolean; hasWallet: boolean }>('google', { credential, nonceId })

export const sendEmailCode = (email: string) => call<{ ok: true; devCode?: string }>('email-code', { email })
/** Adds a confirmed email (and an optional phone number) to the signed-in account. */
export const attachEmail = (proofId: string, phone?: string) => call<{ ok: true; user: AuthUser }>('attach-email', { proofId, ...(phone ? { phone } : {}) })
export const verifyEmailCode = (email: string, code: string) => call<{ proofId: string }>('email-verify', { email, code })

export const passkeyAuth = (p: { mode: 'register' | 'login'; address: string; signature: string; nonceId: string; proofId?: string }) =>
  call<{ user: AuthUser; created?: boolean }>('passkey', p)

export const walletSignIn = (p: { address: string; signature: string; nonceId: string }) =>
  call<{ user: AuthUser }>('wallet-login', p)

export const linkWalletToAccount = (p: { address: string; signature: string; nonceId: string }) =>
  call<{ user: AuthUser | null }>('link-wallet', p)

export const circleSignIn = (p: { userToken: string; refreshToken?: string; deviceId?: string }) =>
  call<{ user: AuthUser; wallet: { address: string; id: string } }>('circle-login', p)

/** `deviceId` is the Circle device the session is tied to (the one saved at sign-in). The browser's own device ID must match it for a PIN approval to work. */
export interface CircleLive { userToken: string; encryptionKey?: string; walletId: string; address: string; deviceId?: string; /** The server holds no way to renew this session (no refresh token or device saved), so it came back without a key. */ stale?: boolean }

let inflight: Promise<CircleLive> | null = null
/** A fresh Circle session from the server. Concurrent callers share one request. Keep the result in memory only. */
export function fetchCircleSession(): Promise<CircleLive> {
  inflight ??= call<CircleLive>('circle-session').finally(() => { inflight = null })
  return inflight
}

/** Saves the business wallet's own Circle session beside the account. The server checks it with Circle first. */
export const bindBizCircle = (p: { userToken: string; refreshToken?: string; deviceId?: string }) =>
  call<{ ok: true; address: string; walletId: string }>('circle-biz-bind', p)

let bizInflight: Promise<CircleLive> | null = null
/** A fresh session for the business wallet's own Circle account. Keep the result in memory only. */
export function fetchBizSession(): Promise<CircleLive> {
  bizInflight ??= call<CircleLive>('circle-biz-session').finally(() => { bizInflight = null })
  return bizInflight
}

/** Saves the Agent Wallet's own Circle session beside the account, so it stays signed in. The server refuses a wallet that belongs to another user. */
export const bindAgentCircle = (p: { userToken: string; refreshToken?: string; deviceId?: string }) =>
  call<{ ok: true; address: string; walletId: string }>('circle-agent-bind', p)

let agentInflight: Promise<CircleLive> | null = null
/** A fresh session for the Agent Wallet. Concurrent callers share one request. Keep the result in memory only. */
export function fetchAgentSession(): Promise<CircleLive> {
  agentInflight ??= call<CircleLive>('circle-agent-session').finally(() => { agentInflight = null })
  return agentInflight
}
/** The person's own log out of the Agent Wallet. */
export const dropAgentSession = () => call<{ ok: true }>('circle-agent-drop').catch(() => undefined)

export const signOutEverywhere = () => call<{ ok: true }>('logout-all').catch(() => undefined)
/** Tells the server the person is using the app, so a session with an idle limit stays open. Throws AuthError 401 when it has ended. */
export const pingSession = () => call<{ ok: true }>('ping')
/** Saves how long the person can be away before they must sign in again. */
export const saveLockChoice = (choice: number) => call<{ ok: true; lock: number }>('set-lock', { choice })

// ── phone unlock (fingerprint, face, PIN or pattern of this phone) ──
export const deviceRegisterOptions = () => call<{ options: unknown }>('dev-register-options')
export const deviceRegister = (response: unknown) => call<{ ok: true; id: string }>('dev-register', { response })
export const deviceRemove = (id: string) => call<{ ok: true }>('dev-remove', { id })
/** Locks the session on the server until the phone proves it is the person. Fails with code no_device_key when none is set up. */
export const lockSessionServer = () => call<{ ok: true }>('lock')
export const deviceUnlockOptions = () => call<{ options: unknown }>('dev-unlock-options')
export const deviceUnlock = (response: unknown) => call<{ ok: true }>('dev-unlock', { response })
/** Ends the session. With `forget` (the person pressed Log out) this phone's PIN trust and phone lock key are removed too; a plain lock keeps them. */
export const signOutServer = (forget?: { deviceKeyId?: string }) =>
  call<{ ok: true }>('logout', forget ? { forget: true, ...(forget.deviceKeyId ? { deviceKeyId: forget.deviceKeyId } : {}) } : {}).catch(() => undefined)

// ── quick sign-in on a trusted phone ──
/** Trusts this phone with a PIN (needs a live session). */
export const trustPhone = (pin: string) => call<{ ok: true }>('trust-create', { pin })
/** Stops trusting this phone (turns the PIN off). */
export const untrustPhone = () => call<{ ok: true }>('trust-remove')
/** Whether this phone is trusted for the signed-in account, and whether the feature is on. */
export const trustStatus = () => call<{ ok: true; trusted: boolean; quick: boolean }>('trust-status')
/** Signs in with this phone's PIN. No session is needed. Throws AuthError (code wrong_pin, trust_locked or no_trust). */
export const quickPinSignIn = (pin: string) => call<{ ok: true; user: AuthUser }>('quick-signin', { pin })
export const quickDeviceOptions = (credentialId: string) => call<{ options: unknown }>('quick-device-options', { credentialId })
export const quickDeviceSignIn = (response: unknown) => call<{ ok: true; user: AuthUser }>('quick-device-signin', { response })

/** Asks the wallet to sign the server's one-time message. `sign` is the wallet's own sign function. */
export async function signWithNonce(
  purpose: 'passkey' | 'wallet' | 'link', address: string, sign: (message: string) => Promise<string>,
): Promise<{ address: string; signature: string; nonceId: string }> {
  const n = await requestNonce(purpose, address)
  if (!n.message) throw new AuthError('Could not start sign-in. Please try again.', 500)
  const signature = await sign(n.message)
  return { address, signature, nonceId: n.nonceId }
}

/** True on iPhone, iPad and Mac, where a passkey is the primary way in. */
export function prefersPasskey(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || /Mac OS X/.test(ua) && !/Android/.test(ua)
}
