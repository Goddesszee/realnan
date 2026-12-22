import { test, expect, beforeEach, afterEach } from 'bun:test'
import { createCustodialPayout } from '../api/_proxim-offramp'

const realFetch = globalThis.fetch
let calls: Array<{ url: string; init: RequestInit }> = []

/** Answers each Proxim path the payout touches. */
function mockProxim(transfer: { status: number; body: unknown }) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/offramp/rates')) return json(200, { offRampRate: 1500 })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/offramp/bank-transfer')) return json(transfer.status, transfer.body)
    return json(404, {})
  }) as unknown as typeof fetch
}
beforeEach(() => { calls = []; process.env.PROXIM_API_KEY = 'prx_live_abc123' })
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

const base = { address: '0x1111111111111111111111111111111111111111', userId: -104281, pin: '482910', institution: '058', account: '0123456789', bankName: 'GTBank', attempt: 'a1b2c3d4e5f60718' }

test('pays from the NAN balance: userId and PIN go to Proxim, the same attempt reuses one idempotency key', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_1', mode: 'executed', status: 'processing', estimatedNgn: 15000 } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok).toBe(true)
  const send = calls.find(c => c.url.endsWith('/offramp/bank-transfer'))!
  const body = JSON.parse(String(send.init.body))
  expect(body.userId).toBe(-104281)
  expect(body.pin).toBe('482910')
  expect(body.amountUsdc).toBe(10)
  expect(body.accountName).toBe('ZARA FATOLU')
  expect((send.init.headers as Record<string, string>)['Idempotency-Key']).toBe('ngn_nan_-104281_a1b2c3d4e5f60718')
  if (out.ok) { expect(out.order.id).toBe('ord_1'); expect(out.order.receiveAddress).toBe(''); expect(out.order.accountLast4).toBe('6789') }
})

test('a payout under the smallest amount is refused before Proxim is asked to move anything', async () => {
  mockProxim({ status: 200, body: {} })
  const out = await createCustodialPayout({ ...base, amountNgn: 200 })
  expect(out.ok).toBe(false)
  expect(calls.some(c => c.url.endsWith('/offramp/bank-transfer'))).toBe(false)
})

test('a wrong PIN and an empty balance get plain messages', async () => {
  mockProxim({ status: 403, body: { success: false, code: 'invalid_pin', error: 'Invalid PIN' } })
  const wrong = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(wrong.ok === false && wrong.error).toBe('That PIN is not right.')
  mockProxim({ status: 400, body: { success: false, code: 'insufficient_balance', error: 'Insufficient balance' } })
  const empty = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(empty.ok === false && empty.error).toBe('Your NAN balance is not enough for this payout.')
})

test('a reply that says awaiting_funding is never treated as paid', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_9', mode: 'awaiting_funding', status: 'awaiting_funding', fundingAddress: '0x2222222222222222222222222222222222222222' } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok).toBe(false)
})

test('an executed order is never left in the waiting-for-deposit state', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_2', mode: 'executed' } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok && out.order.phase).toBe('processing')
  mockProxim({ status: 200, body: { orderId: 'ord_3', mode: 'executed', status: 'completed' } })
  const done = await createCustodialPayout({ ...base, amountNgn: 15000, attempt: 'ffffffffffffffff' })
  expect(done.ok && done.order.phase).toBe('paid')
})
