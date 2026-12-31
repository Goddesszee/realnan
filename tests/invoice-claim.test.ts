import { afterEach, beforeEach, expect, mock, test } from 'bun:test'

const store = new Map<string, unknown>()
const lists = new Map<string, unknown[]>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  expire: async () => 1,
  lpush: async (k: string, v: unknown) => { const l = lists.get(k) ?? []; l.unshift(v); lists.set(k, l); return l.length },
  ltrim: async () => 'OK',
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const handler = (await import('../api/payments-data')).default

const realFetch = globalThis.fetch
const PAY_TO = '0x5555555555555555555555555555555555555555'
const TX_A = '0x' + 'a'.repeat(64)
let logs: Array<{ topics: string[]; data: string; transactionHash: string }> = []
const usdc = (n: number) => '0x' + BigInt(Math.round(n * 1e6)).toString(16).padStart(64, '0')

beforeEach(() => {
  store.clear(); lists.clear()
  logs = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { method?: string }
    const result = body.method === 'eth_blockNumber' ? '0x100000' : body.method === 'eth_getLogs' ? logs : null
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch })

const invoice = (id: string, amount: number) => store.set(`inv:${id}`, { id, number: `INV-${id}`, businessName: 'Zichi Ltd', customerName: 'Ana', amountDue: amount, total: amount, currency: 'USDC', payToAddress: PAY_TO, status: 'sent', createdAt: new Date().toISOString() })
function claim(invoiceId: string, ip = '1.1.1.1') {
  const out = { status: 0, body: undefined as unknown }
  const res = { setHeader() { /* none */ }, status(n: number) { out.status = n; return this }, json(b: unknown) { out.body = b; return this }, end() { return this } } as never
  const req = { method: 'POST', query: { type: 'invoice-claim' }, body: { invoiceId }, headers: { host: 'nanarc.xyz', 'x-forwarded-for': ip } }
  return handler(req as never, res).then(() => out)
}
const paid = (id: string) => (store.get(`inv:${id}`) as { status?: string }).status === 'paid'

test('a payment a card fee short (within 2%) marks the invoice paid, but one further short does not', async () => {
  invoice('inv-aaaa1111', 100); invoice('inv-aaaa2222', 100)
  logs = [{ topics: [], data: usdc(97), transactionHash: TX_A }]
  await claim('inv-aaaa1111')
  expect(paid('inv-aaaa1111')).toBe(false)
  logs = [{ topics: [], data: usdc(98.5), transactionHash: TX_A }]
  await claim('inv-aaaa2222', '4.4.4.4')
  expect(paid('inv-aaaa2222')).toBe(true)
})

test('a payment that covers the amount due marks it paid, and the same payment cannot settle a second invoice', async () => {
  invoice('inv-bbbb2222', 100); invoice('inv-cccc3333', 100)
  logs = [{ topics: [], data: usdc(100), transactionHash: TX_A }]
  await claim('inv-bbbb2222', '2.2.2.2')
  expect(paid('inv-bbbb2222')).toBe(true)
  await claim('inv-cccc3333', '3.3.3.3')
  expect(paid('inv-cccc3333')).toBe(false)
})
