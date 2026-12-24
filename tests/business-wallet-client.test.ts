import { afterEach, beforeEach, expect, test } from 'bun:test'

const mem = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) }, clear: () => mem.clear() }
;(globalThis as Record<string, unknown>).sessionStorage = (globalThis as Record<string, unknown>).localStorage

const { useAppStore } = await import('../src/store/appStore')
const { businessWalletMode, canHaveBusinessWallet, findBusinessWallet, walletOpts, clearBusinessWalletCache, rememberBusinessWallet, getBizCreds } = await import('../src/lib/business-wallet')

const realFetch = globalThis.fetch
const set = (auth: Record<string, unknown> | null) => useAppStore.setState({ auth: auth as never })
beforeEach(() => { clearBusinessWalletCache(); set(null) })
afterEach(() => { globalThis.fetch = realFetch })

test('email and Google sign-ins get a second wallet under their own Circle account; passkey and browser-wallet sign-ins get their own separate one', () => {
  set({ uid: 'u1', userToken: 'tok' })
  expect(businessWalletMode()).toBe('main')
  set({ uid: 'u2', isPasskeyUser: true })
  expect(businessWalletMode()).toBe('biz')
  set({ uid: 'u3', walletAddress: '0xabc' })
  expect(businessWalletMode()).toBe('biz')
  // nobody signed in on the server: no business wallet can be kept for them
  set({ walletAddress: '0xabc' })
  expect(businessWalletMode()).toBeNull()
  expect(canHaveBusinessWallet()).toBe(false)
})

test('a payment from the separate business Circle account uses that account\'s session, the other kind does not', () => {
  expect(walletOpts({ walletId: 'w1', address: '0x1', session: 'biz' })).toEqual({ walletId: 'w1', bizSession: true })
  expect(walletOpts({ walletId: 'w2', address: '0x2', session: 'main' })).toEqual({ walletId: 'w2', bizSession: false })
  expect(walletOpts(null)).toEqual({})
})

test('a passkey user\'s business wallet is read from what the server saved for the account', async () => {
  set({ uid: 'u2', isPasskeyUser: true })
  globalThis.fetch = (async () => new Response(JSON.stringify({ authenticated: true, circleBiz: { address: '0xbiz', walletId: 'wbiz' } }), { status: 200 })) as unknown as typeof fetch
  expect(await findBusinessWallet()).toEqual({ walletId: 'wbiz', address: '0xbiz', session: 'biz' })
  clearBusinessWalletCache()
  globalThis.fetch = (async () => new Response(JSON.stringify({ authenticated: true, circleBiz: null }), { status: 200 })) as unknown as typeof fetch
  expect(await findBusinessWallet()).toBeNull()
})

test('the business Circle session is asked for once and reused for a few minutes', async () => {
  set({ uid: 'u2', isPasskeyUser: true })
  let asked = 0
  globalThis.fetch = (async () => { asked++; return new Response(JSON.stringify({ userToken: 'ut', encryptionKey: 'ek', walletId: 'w', address: '0x1' }), { status: 200 }) }) as unknown as typeof fetch
  const a = await getBizCreds(); const b = await getBizCreds()
  expect(a.userToken).toBe('ut'); expect(b.encryptionKey).toBe('ek')
  expect(asked).toBe(1)
  rememberBusinessWallet({ walletId: 'w', address: '0x1', session: 'biz' })
})

test('another person signing in on the same page never gets the first person\'s business session', async () => {
  set({ uid: 'u2', isPasskeyUser: true })
  let asked = 0
  globalThis.fetch = (async () => { asked++; return new Response(JSON.stringify({ userToken: `ut${asked}`, encryptionKey: 'ek', walletId: 'w', address: '0x1' }), { status: 200 }) }) as unknown as typeof fetch
  expect((await getBizCreds()).userToken).toBe('ut1')
  set({ uid: 'u3', isPasskeyUser: true })
  expect((await getBizCreds()).userToken).toBe('ut2')
  expect(asked).toBe(2)
})

test('business and personal keep their own notifications; support replies show in both', async () => {
  const { visibleNotifications } = await import('../src/store/appStore')
  const n = (id: string, extra: Record<string, unknown> = {}) => ({ id, userEmail: '', type: 'system', title: id, body: '', read: false, createdAt: '2026-12-24T00:00:00Z', ...extra }) as never
  const list = [
    n('local-a', { workspace: 'business' }),         // made in business
    n('local-b', { workspace: 'personal' }),         // made in personal
    n('local-c'),                                    // an older local one: personal
    n('srv-support', { type: 'support_reply' }),     // from the server, for the person
  ]
  expect(visibleNotifications(list, 'business').map(x => x.id)).toEqual(['local-a', 'srv-support'])
  expect(visibleNotifications(list, 'personal').map(x => x.id)).toEqual(['local-b', 'local-c', 'srv-support'])
})
