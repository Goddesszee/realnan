import { beforeEach, expect, test } from 'bun:test'
import { CIRCLE_INDEX_KEY, loadCircleCreds, saveCircleCreds, type Kv } from '../api/_auth-core'
import { KEEP_FOR_DAYS, REFRESH_AFTER_DAYS, runCircleKeepAlive } from '../api/_circle-keepalive'

process.env.AUTH_SECRET = 'test-secret-for-keepalive'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-29T05:30:00Z')
const store = new Map<string, unknown>()
const sets = new Map<string, Set<string>>()
const kv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  sadd: async (k: string, m: string) => { (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(m); return 1 },
  srem: async (k: string, m: string) => { sets.get(k)?.delete(m); return 1 },
  smembers: async (k: string) => [...(sets.get(k) ?? [])],
} as unknown as Kv

const base = { userToken: 'old-token', refreshToken: 'old-refresh', deviceId: 'dev-1', walletId: 'w1', address: '0x' + '1'.repeat(40) }
let calls: string[] = []
const refresh = async (c: { userToken: string }) => { calls.push(c.userToken); return { userToken: 'new-token', refreshToken: 'new-refresh' } }
const run = () => runCircleKeepAlive({ kv, now: NOW, refresh })

beforeEach(() => { store.clear(); sets.clear(); calls = [] })

test('saving a session records it for the background refresh and counts as activity', async () => {
  await saveCircleCreds(kv, 'u1', base, { now: NOW })
  expect(sets.get(CIRCLE_INDEX_KEY)?.has('u1')).toBe(true)
  const c = await loadCircleCreds(kv, 'u1')
  expect(c?.activeAt).toBe(NOW)
  expect(c?.refreshedAt).toBe(NOW)
})

test('a session renewed recently is left alone', async () => {
  await saveCircleCreds(kv, 'u1', base, { now: NOW - 2 * DAY })
  const r = await run()
  expect(calls).toEqual([])
  expect(r.skipped).toBe(1)
})

test('a session that is getting old is renewed, and the new tokens are kept', async () => {
  await saveCircleCreds(kv, 'u1', base, { now: NOW - (REFRESH_AFTER_DAYS + 1) * DAY })
  const r = await run()
  expect(r.refreshed).toBe(1)
  const c = await loadCircleCreds(kv, 'u1')
  expect(c?.userToken).toBe('new-token')
  expect(c?.refreshToken).toBe('new-refresh')
  expect(c?.refreshedAt).toBe(NOW)
})

test('a background renewal does not make an absent person look active', async () => {
  const last = NOW - (REFRESH_AFTER_DAYS + 1) * DAY
  await saveCircleCreds(kv, 'u1', base, { now: last })
  await run()
  expect((await loadCircleCreds(kv, 'u1'))?.activeAt).toBe(last)
})

test('someone away longer than the limit is left to sign in again', async () => {
  await saveCircleCreds(kv, 'u1', base, { now: NOW - (KEEP_FOR_DAYS + 1) * DAY })
  const r = await run()
  expect(calls).toEqual([])
  expect(r.refreshed).toBe(0)
  expect(sets.get(CIRCLE_INDEX_KEY)?.has('u1')).toBe(false)
})

test('a session Circle refuses to renew is kept as it was and counted as failed', async () => {
  await saveCircleCreds(kv, 'u1', base, { now: NOW - 8 * DAY })
  const r = await runCircleKeepAlive({ kv, now: NOW, refresh: async () => null })
  expect(r.failed).toBe(1)
  expect((await loadCircleCreds(kv, 'u1'))?.userToken).toBe('old-token')
})

test('a session without a refresh token or device is skipped', async () => {
  await saveCircleCreds(kv, 'u1', { ...base, refreshToken: undefined }, { now: NOW - 8 * DAY })
  const r = await run()
  expect(r.skipped).toBe(1)
  expect(calls).toEqual([])
})

test('an expired record is removed from the list', async () => {
  sets.set(CIRCLE_INDEX_KEY, new Set(['gone']))
  const r = await run()
  expect(r.dropped).toBe(1)
  expect(sets.get(CIRCLE_INDEX_KEY)?.size).toBe(0)
})

test('a person using the app right now is not touched while their refresh runs', async () => {
  await saveCircleCreds(kv, 'u1', base, { now: NOW - 8 * DAY })
  store.set('auth:lock:u1', '1')
  const r = await run()
  expect(calls).toEqual([])
  expect(r.skipped).toBe(1)
})
