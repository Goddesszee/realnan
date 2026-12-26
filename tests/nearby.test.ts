import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

const store = new Map<string, unknown>()
const zsets = new Map<string, Map<string, number>>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  expire: async () => 1,
  zadd: async (k: string, e: { score: number; member: string }) => { const z = zsets.get(k) ?? new Map(); z.set(e.member, e.score); zsets.set(k, z); return 1 },
  zrem: async (k: string, m: string) => { zsets.get(k)?.delete(m); return 1 },
  zrange: async (k: string, min: number) => [...(zsets.get(k) ?? new Map<string, number>()).entries()].filter(([, s]) => s >= Number(min)).map(([m]) => m),
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleNearby } = await import('../api/_nearby')

const ANA = '0x1111111111111111111111111111111111111111'
const BOLA = '0x2222222222222222222222222222222222222222'
const here = { lat: 6.5244, lng: 3.3792 }
const farAway = { lat: 9.0765, lng: 7.3986 }

function call(body: Record<string, unknown>, who: { uid: string; wallet: string } | null) {
  const out = { status: 0, body: undefined as unknown }
  const res = { setHeader() { /* none */ }, status(n: number) { out.status = n; return this }, json(b: unknown) { out.body = b; return this } } as never
  const cookie = who ? signedInCookie(store, [who.wallet], who.uid) : ''
  const req = { method: 'POST', body, query: {}, headers: { host: 'nanarc.xyz', origin: 'https://nanarc.xyz', ...(cookie ? { cookie } : {}) } }
  return handleNearby(req as never, res).then(() => out)
}
const ana = { uid: 'ana', wallet: ANA }
const bola = { uid: 'bola', wallet: BOLA }

beforeEach(() => { store.clear(); zsets.clear() })

test('nobody signed out can show up or look', async () => {
  expect((await call({ action: 'on', ...here, wallet: ANA }, null)).status).toBe(401)
  expect((await call({ action: 'look', ...here }, null)).status).toBe(401)
})

test('only your own wallet can be shown', async () => {
  expect((await call({ action: 'on', ...here, wallet: BOLA }, ana)).status).toBe(403)
})

test('you see people close by only while you show up yourself, and never yourself', async () => {
  await call({ action: 'on', ...here, wallet: ANA }, ana)
  const blind = await call({ action: 'look', ...here }, bola)
  expect(blind.body).toEqual({ success: true, active: false, people: [] })
  await call({ action: 'on', lat: here.lat + 0.001, lng: here.lng, wallet: BOLA }, bola)
  const seen = await call({ action: 'look', ...here }, bola)
  expect((seen.body as { people: string[] }).people).toEqual([ANA])
  const mine = await call({ action: 'look', ...here }, ana)
  expect((mine.body as { people: string[] }).people).toEqual([BOLA])
})

test('someone far away sees nobody, and answers carry no positions', async () => {
  await call({ action: 'on', ...here, wallet: ANA }, ana)
  await call({ action: 'on', ...farAway, wallet: BOLA }, bola)
  const far = await call({ action: 'look', ...farAway }, bola)
  expect((far.body as { people: string[] }).people).toEqual([])
  const text = JSON.stringify((await call({ action: 'look', ...here }, ana)).body)
  expect(text).not.toMatch(/lat|lng|6\.52|3\.37/)
})

test('stopping removes you at once, and a bad position is refused', async () => {
  await call({ action: 'on', ...here, wallet: ANA }, ana)
  await call({ action: 'on', ...here, wallet: BOLA }, bola)
  await call({ action: 'off' }, ana)
  const seen = await call({ action: 'look', ...here }, bola)
  expect((seen.body as { people: string[] }).people).toEqual([])
  expect((await call({ action: 'on', lat: 'x', lng: 3, wallet: ANA }, ana)).status).toBe(400)
  expect((await call({ action: 'on', lat: 120, lng: 3, wallet: ANA }, ana)).status).toBe(400)
})
