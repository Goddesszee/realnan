/**
 * circle-session.ts — shared helpers for Circle user-controlled-wallet (email / Google) signing.
 *
 * 1. getCircleCreds(): the W3S SDK needs the session `encryptionKey`. It lives in memory only (never in
 *    localStorage or sessionStorage), so it is gone after a reload and is fetched again from the server
 *    with the signed-in cookie. Opening Circle's popup with an empty key
 *    produces the confusing "encryptedUserSecret, storageKey, and pinCodeUserShare must be provided"
 *    error, so callers must check first and show SESSION_EXPIRED_MSG instead.
 * 2. getChallengeTransactionId(): Circle challenges have no `transactionId` field — the id is in
 *    `correlationIds[0]` (the /api/wallet get-challenge action also normalises it), and it can lag
 *    the approval briefly, so we poll.
 */
import { useAppStore } from '../store/appStore'
import { noteSessionFailure, sessionWhy } from './session-why'

export const SESSION_EXPIRED_MSG =
  'Please sign in again to continue. Your wallet is safe, we just need to confirm it is you. Nothing was sent.'

/** Shown when this browser's Circle device no longer matches the one the wallet session was made on (see circleDeviceChanged). */
export const DEVICE_CHANGED_MSG =
  'Please sign in again to continue. Your browser refreshed its secure link to your wallet, so we need to confirm it is you. Your money is safe and nothing was sent.'

/** The sign-in-again message, with the short code of what went wrong when one is known. */
export const sessionExpiredMessage = () => (sessionWhy() ? `${SESSION_EXPIRED_MSG} (${sessionWhy()})` : SESSION_EXPIRED_MSG)

export function getCircleCreds(): { userToken?: string; encryptionKey?: string } {
  const a = useAppStore.getState().auth
  return { userToken: a?.userToken, encryptionKey: a?.encryptionKey }
}

export async function getChallengeTransactionId(
  userToken: string,
  challengeId: string,
  attempts = 10,
): Promise<{ transactionId?: string; status?: string; errorMessage?: string }> {
  type Resp = {
    transactionId?: string
    challenge?: { status?: string; errorMessage?: string; transactionId?: string; correlationIds?: string[] }
  }
  let last: Resp['challenge']
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, 1500))
    const resp = await fetch('/api/wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get-challenge', userToken, challengeId }),
    })
    const data = await resp.json().catch(() => ({})) as Resp
    last = data.challenge
    const id = data.transactionId ?? last?.transactionId ?? last?.correlationIds?.[0]
    if (id) return { transactionId: id, status: last?.status }
    if (last?.status === 'FAILED') break
  }
  return { status: last?.status, errorMessage: last?.errorMessage }
}

/**
 * Like getCircleCreds(), but if the session or its key is missing, asks the server for a fresh one first
 * (it uses the signed-in cookie). Falls back to "needs login".
 */
export async function ensureCircleCreds(): Promise<{ userToken?: string; encryptionKey?: string }> {
  let creds = getCircleCreds()
  if (!creds.userToken || !creds.encryptionKey) {
    try { await useAppStore.getState().refreshCircleToken() } catch { /* fall through */ }
    creds = getCircleCreds()
    if (creds.userToken && creds.encryptionKey) noteSessionFailure('')
  }
  return creds
}

// ── Modular Wallets (passkey) client key ─────────────────────────────────────
/** The Circle Modular Wallets client key, trimmed and de-quoted (env values often carry stray
 *  whitespace/newlines/quotes, which Circle rejects as "Invalid credentials"). */
export function getClientKey(): string | undefined {
  const raw = (import.meta.env.VITE_CLIENT_KEY ?? import.meta.env.VITE_CIRCLE_CLIENT_KEY) as string | undefined
  const k = (raw ?? '').trim().replace(/^["']|["']$/g, '').trim()
  return k || undefined
}

/** Non-secret fingerprint of the key baked into this build: its type prefix, length and shape. */
export function describeClientKey(key = getClientKey()): string {
  if (!key) return 'no key in this build'
  const parts = key.split(':')
  const prefix = /^[A-Z_]{6,30}$/.test(parts[0]) ? parts[0] : 'unrecognised prefix'
  return `${prefix}, ${key.length} chars, ${parts.length} part${parts.length === 1 ? '' : 's'}`
}

/** Returns a human message if the key is obviously unusable for mainnet, else undefined. */
export function clientKeyProblem(key: string | undefined): string | undefined {
  if (!key) return 'Passkey login is not configured: VITE_CLIENT_KEY is missing from this build (add it in Vercel, then redeploy).'
  if (/_API_KEY/i.test(key)) return 'VITE_CLIENT_KEY holds an API key, not a client key. Create a Client Key in Circle Console → Keys → Create a key → Client Key and use that.'
  if (/^TEST_/i.test(key)) return 'VITE_CLIENT_KEY is a TEST key. Arc mainnet needs a LIVE client key (starts with LIVE_CLIENT_KEY:) from Circle Console → Keys → Client Key.'
  return undefined
}

/**
 * What a passkey failure means. The browser throws a DOMException whose NAME says what happened (NotAllowedError,
 * SecurityError, InvalidStateError); its message is plain English ("The operation either timed out or was not allowed")
 * and never contains that name, so matching the message alone misses the common cancel case.
 */
export function passkeyErrorKind(e: unknown): 'cancelled' | 'domain' | 'exists' | 'other' {
  const err = e as { name?: string; message?: string } | undefined
  const name = err?.name ?? ''
  const msg = err?.message ?? (typeof e === 'string' ? e : '')
  if (name === 'NotAllowedError' || /NotAllowed|not allowed|timed out|cancel/i.test(msg)) return 'cancelled'
  if (name === 'SecurityError' || /SecurityError|relying party|rpid|domain|origin/i.test(msg)) return 'domain'
  if (name === 'InvalidStateError' || /InvalidStateError/i.test(msg)) return 'exists'
  return 'other'
}

/** Turns Circle's terse RPC failures into something the developer/user can act on. */
export function explainPasskeyError(msg: string): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : ''
  if (/invalid credentials|unauthori[sz]ed|\b401\b/i.test(msg)) {
    const wrongHost = host && host !== 'nanarc.xyz' && host !== 'localhost'
    return wrongHost
      ? `Passkeys only work on nanarc.xyz, and this page is ${host}. Open https://nanarc.xyz in your browser and try again.`
      : `Circle did not accept the passkey key on ${host || 'this site'}. In Circle Console check the Client Key's allowed domain and the Passkey domain are exactly nanarc.xyz, and that VITE_CLIENT_KEY in Vercel is that LIVE key. (${describeClientKey()})`
  }
  if (/domain|origin|relying party|rpid/i.test(msg)) {
    return 'Passkey domain mismatch: set the Passkey Domain in Circle Console to exactly this site (nanarc.xyz).'
  }
  return msg
}

// ── Circle wallet lookup that survives "wallet still being created" ───────────
/**
 * Right after a first-time email/Google login Circle creates the wallet asynchronously; the wallet
 * list can be empty for a few seconds. Poll until a wallet appears instead of finishing login with a
 * blank address (which made the app ask the user to "connect a wallet").
 */
export async function fetchPrimaryWallet(
  userToken: string,
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<{ id: string; address: string } | undefined> {
  const { attempts = 12, delayMs = 1500 } = opts
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, delayMs))
    try {
      const res = await fetch('/api/wallet', { headers: { 'x-user-token': userToken } })
      const data = await res.json().catch(() => ({})) as { wallets?: { id: string; address: string }[]; error?: string }
      const w = data.wallets?.find(x => x.address) ?? undefined
      if (w) return w
    } catch { /* retry */ }
  }
  return undefined
}
