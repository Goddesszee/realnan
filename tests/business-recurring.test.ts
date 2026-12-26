import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  sadd: async () => 1,
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const handler = (await import('../api/payments-data')).default

const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
beforeEach(() => store.clear())

function post(body: Record<string, unknown>) {
  const out = { status: 0, body: undefined as unknown }
  const res = { setHeader() { /* none */ }, status(n: number) { out.status = n; return this }, json(b: unknown) { out.body = b; return this }, end() { return this } } as never
  const req = { method: 'POST', query: { type: 'recurring-tasks' }, body, headers: { host: 'nanarc.xyz', origin: 'https://nanarc.xyz', 'x-wallet-address': ME, cookie: signedInCookie(store, [ME]) } }
  return handler(req as never, res).then(() => out)
}
const task = { name: 'Rent', recipient: '0x4444444444444444444444444444444444444444', amount: '10', frequency: 'monthly' }

test('a business schedule is never kept on the server, a personal one is', async () => {
  const biz = await post({ ...task, workspace: 'business' })
  expect(biz.status).toBe(400)
  expect([...store.keys()].some(k => k.startsWith('rt:'))).toBe(false)
  const personal = await post(task)
  expect((personal.body as { success?: boolean }).success).toBe(true)
})
