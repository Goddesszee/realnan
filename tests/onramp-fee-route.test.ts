import { beforeEach, expect, mock, test } from 'bun:test'
import crypto from 'crypto'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  expire: async () => 1,
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleOnrampFee, onrampFeeBlock, feeDueBody } = await import('../api/_onramp-fee')

const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const OTHER = '0x00000000000000000000000000000000000000aa'
const SID = 'A'.repeat(43)
const sha = (v: string) => crypto.createHash('sha256').update(v).digest('hex')

function call(body: Record<string, unknown>, opts: { cookie?: boolean; origin?: boolean } = {}) {
  const headers: Record<string, string> = { host: 'nanarc.xyz' }
  if (opts.origin !== false) headers.origin = 'https://nanarc.xyz'
  if (opts.cookie !== false) headers.cookie = `nan_sid=${SID}`
  const req = { method: 'POST', headers, body, query: {} } as never
  const out: { status: number; body: Record<string, unknown> } = { status: 0, body: {} }
  const res = { setHeader() { /* not needed */ }, status(n: number) { out.status = n; return this }, json(b: Record<string, unknown>) { out.body = b; return this } } as never
  return handleOnrampFee(req, res).then(() => out)
}

beforeEach(() => {
  store.clear()
  store.set(`auth:sess:${sha(SID)}`, { uid: 'u1', method: 'google', createdAt: Date.now(), ipHash: 'x' })
  store.set('auth:user:u1', { uid: 'u1', email: 'a@b.co', legacy: false, createdAt: 1, wallets: [ME.toLowerCase()], methods: ['google'] })
})

test('a signed-out caller, a foreign page and a wallet that is not yours are all refused', async () => {
  expect((await call({ action: 'status', address: ME }, { cookie: false })).status).toBe(401)
  expect((await call({ action: 'status', address: ME }, { origin: false })).status).toBe(403)
  expect((await call({ action: 'status', address: OTHER })).body.code).toBe('not_your_wallet')
  expect((await call({ action: 'status', address: 'nope' })).status).toBe(400)
})

test('your own wallet shows nothing due, the fee wallet and the 1% rate', async () => {
  const r = await call({ action: 'status', address: ME })
  expect(r.status).toBe(200)
  expect(r.body).toMatchObject({ success: true, dueUsd: 0, blocking: false, bps: 100 })
  expect(String(r.body.to)).toMatch(/^0x[0-9a-fA-F]{40}$/)
})

test('a fee due holds back the next purchase for the account and for its wallet, and a small one does not', async () => {
  store.set('auth:wallet:' + ME.toLowerCase(), 'u1')
  store.set('onrampfee:debt:u1', 2_500_000)
  const signedIn = { method: 'POST', headers: { cookie: `nan_sid=${SID}`, host: 'nanarc.xyz' } } as never
  const signedOut = { method: 'POST', headers: { host: 'nanarc.xyz' } } as never
  expect(await onrampFeeBlock(signedIn, OTHER)).toEqual({ blocked: true, dueUsd: 2.5 })
  expect(await onrampFeeBlock(signedOut, ME)).toEqual({ blocked: true, dueUsd: 2.5 })
  expect(await onrampFeeBlock(signedOut, OTHER)).toEqual({ blocked: false })
  store.set('onrampfee:debt:u1', 5_000)
  expect(await onrampFeeBlock(signedIn, ME)).toEqual({ blocked: false })
  expect(feeDueBody(2.5)).toMatchObject({ code: 'onramp_fee_due', dueUsd: 2.5 })
})

test('a fee that cannot be checked is never waived: the purchase is held back', async () => {
  const broken = { method: 'POST', get headers(): never { throw new Error('boom') } } as never
  expect(await onrampFeeBlock(broken, ME)).toEqual({ blocked: true, dueUsd: 0 })
  expect(feeDueBody(0)).toMatchObject({ code: 'onramp_fee_unchecked' })
})
