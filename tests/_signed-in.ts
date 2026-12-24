/** A signed-in person for the tests: the session and account records the server reads, and the cookie that points at them. */
import crypto from 'crypto'

/** Each test account gets its own session id, so two people can be signed in at once. */
const sidOf = (uid: string) => crypto.createHash('sha256').update(`sid:${uid}`).digest('base64url')

/** Makes (or refreshes) a signed-in account that owns these wallets, in the test's fake storage. Returns the cookie header to send. */
export function signedInCookie(store: Map<string, unknown>, wallets: string[], uid = 'test-user'): string {
  const SID = sidOf(uid)
  store.set(`auth:sess:${crypto.createHash('sha256').update(SID).digest('hex')}`, { uid, method: 'passkey', createdAt: Date.now(), ipHash: 'x' })
  // Wallets added earlier in the same test stay on the account.
  const before = ((store.get(`auth:user:${uid}`) as { wallets?: string[] } | undefined)?.wallets) ?? []
  const all = [...new Set([...before, ...wallets.map(w => w.toLowerCase())])]
  store.set(`auth:user:${uid}`, { uid, email: '', legacy: false, methods: ['passkey'], wallets: all, createdAt: Date.now() })
  return `nan_sid=${SID}`
}
