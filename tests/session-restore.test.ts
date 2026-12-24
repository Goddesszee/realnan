import { beforeEach, expect, test } from 'bun:test'

// The app store keeps some state in the browser's storage; give the test a plain in-memory one.
const mem = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) }, clear: () => mem.clear() }
;(globalThis as Record<string, unknown>).sessionStorage = (globalThis as Record<string, unknown>).localStorage

const { restoreSession, authFromUser } = await import('../src/lib/session-restore')
const { useAppStore } = await import('../src/store/appStore')

const realFetch = globalThis.fetch
const ADDR = '0x' + 'ab'.repeat(20)
const user = (wallets: string[]) => ({ uid: 'u1', email: 'zara@example.com', legacy: false, methods: wallets.length ? ['google', 'circle'] : ['google'], wallets })

beforeEach(() => { useAppStore.setState({ auth: null }) })

function sessionAnswer(body: unknown) {
  let release: () => void = () => undefined
  const gate = new Promise<void>(r => { release = r })
  globalThis.fetch = (async () => { await gate; return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) }) as unknown as typeof fetch
  return release
}

test('a session answer that is slow to arrive cannot undo a sign-in that finished in the meantime', async () => {
  // The server answers "signed in, no wallet yet" (what was true when the page asked).
  const release = sessionAnswer({ authenticated: true, user: user([]), method: 'google' })
  const pending = restoreSession()
  // While that answer is on its way, the person finishes signing in and gets their wallet.
  const signedIn = authFromUser(user([ADDR]), 'google', null)
  useAppStore.getState().setAuth({ ...signedIn, circleWalletAddress: ADDR, walletAddress: ADDR })
  release()
  expect(await pending).toBe('unknown')
  // The newer sign-in is untouched: still has its wallet.
  expect(useAppStore.getState().auth?.walletAddress).toBe(ADDR)
  expect(useAppStore.getState().auth?.circleWalletAddress).toBe(ADDR)
  globalThis.fetch = realFetch
})

test('a session answer with no sign-in in between is applied as before', async () => {
  const release = sessionAnswer({ authenticated: true, user: user([ADDR]), method: 'google' })
  const pending = restoreSession()
  release()
  expect(await pending).toBe('signed-in')
  expect(useAppStore.getState().auth?.walletAddress).toBe(ADDR)
  globalThis.fetch = realFetch
})

test('a signed-out answer clears a stale local sign-in, but never one that just happened', async () => {
  useAppStore.getState().setAuth({ email: 'old@example.com', uid: 'old', legacy: false, sessionToken: 'old', walletAddress: ADDR } as never)
  const release = sessionAnswer({ authenticated: false })
  const stale = restoreSession(); release()
  expect(await stale).toBe('signed-out')
  expect(useAppStore.getState().auth).toBeNull()
  // asked first, then a sign-in lands: the signed-out answer is dropped
  const release2 = sessionAnswer({ authenticated: false })
  const late = restoreSession()
  useAppStore.getState().setAuth(authFromUser(user([ADDR]), 'google', null))
  release2()
  expect(await late).toBe('unknown')
  expect(useAppStore.getState().auth?.uid).toBe('u1')
  globalThis.fetch = realFetch
})
