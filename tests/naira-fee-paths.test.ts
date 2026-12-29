import { test, expect, beforeEach, afterEach, mock } from 'bun:test'

const store = new Map<string, unknown>()
const sets = new Map<string, Set<string>>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  mget: async (...keys: string[]) => keys.map(k => store.get(k) ?? null),
  sadd: async (k: string, v: string) => { const s = sets.get(k) ?? sets.set(k, new Set()).get(k)!; if (s.has(v)) return 0; s.add(v); return 1 },
  sismember: async (k: string, v: string) => (sets.get(k)?.has(v) ? 1 : 0),
  lpush: async (k: string, v: unknown) => { const l = (store.get(k) as unknown[] | undefined) ?? []; l.unshift(v); store.set(k, l); return l.length },
  ltrim: async () => 'OK',
  lrange: async (k: string) => (store.get(k) as unknown[] | undefined) ?? [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { createAccountWithdrawal, createCustodialPayout } = await import('../api/_proxim-offramp')
const { readFeeTotals } = await import('../api/_fee-ledger')

const realFetch = globalThis.fetch
function mockProxim() {
  globalThis.fetch = (async (url: string) => {
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/offramp/rates')) return json(200, { offRampRate: 1500 })
    if (url.endsWith('/transfers')) return json(200, { success: true })
    if (url.endsWith('/naira/virtual-account/withdraw') || url.endsWith('/payouts/naira')) return json(200, { success: true, reference: 'wd_1', status: 'processing' })
    if (url.endsWith('/offramp/bank-transfer')) return json(200, { orderId: 'ord_abc123def456', status: 'processing', estimatedNgn: 15000, rate: 1500 })
    if (url.includes('/wallets/') || url.includes('/accounts/me')) return json(200, { fiatBalances: [{ currency: 'NGN', balance: 500000, rail: 'naira_va' }], nairaVaBalanceNgn: 500000 })
    return json(404, {})
  }) as unknown as typeof fetch
}
beforeEach(() => { store.clear(); sets.clear(); mockProxim(); process.env.PROXIM_API_KEY = 'prx_live_abc123'; process.env.PROXIM_VA_WITHDRAW = 'on' })
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; delete process.env.PROXIM_VA_WITHDRAW })

let n = 0
const attempt = () => `attempt${String(++n).padStart(10, '0')}`
const base = { address: '0x1111111111111111111111111111111111111111', userId: -104281, pin: '482910', institution: '058', account: '0123456789', bankName: 'GTBank' }
const totals = async () => (await readFeeTotals(fakeKv as never))

test('a payout from the naira account shows on the Fees tab as soon as it is made', async () => {
  const out = await createAccountWithdrawal({ ...base, amountNgn: 100000, attempt: attempt() })
  expect(out.ok).toBe(true)
  const t = await totals()
  expect(t.naira_first.today + t.naira_markup.today).toBeGreaterThan(0)
})

test('a payout from held USDC shows on the Fees tab as soon as it is made', async () => {
  const out = await createCustodialPayout({ ...base, amountUsdc: 10, attempt: attempt() } as never)
  expect(out.ok).toBe(true)
  const t = await totals()
  expect(t.naira_first.today).toBeGreaterThan(0)
})

test('the owner account pays no fee, so nothing is counted for it', async () => {
  const out = await createAccountWithdrawal({ ...base, amountNgn: 100000, attempt: attempt(), ownerAccount: true })
  expect(out.ok).toBe(true)
  const t = await totals()
  expect(t.naira_first.today + t.naira_markup.today).toBe(0)
})

test('the owner account payout is listed as "No fee" so it does not look lost, and adds nothing to a total', async () => {
  const { readFeeLog } = await import('../api/_fee-ledger')
  const out = await createAccountWithdrawal({ ...base, amountNgn: 100000, attempt: attempt(), ownerAccount: true })
  expect(out.ok).toBe(true)
  const log = await readFeeLog(fakeKv as never)
  expect(log.some(e => e.waived === true && e.kind === 'naira_first' && /own account/.test(e.note ?? ''))).toBe(true)
  const t = await totals()
  expect(t.naira_first.d365).toBe(0)
})
