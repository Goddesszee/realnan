import { test, expect, beforeEach, afterEach } from 'bun:test'
import { createAccountWithdrawal } from '../api/_proxim-offramp'

const realFetch = globalThis.fetch
let calls: Array<{ url: string; init: RequestInit }> = []

function mockProxim(withdraw: { status: number; body: unknown }) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/payouts/naira')) return json(withdraw.status, withdraw.body)
    return json(404, {})
  }) as unknown as typeof fetch
}
beforeEach(() => { calls = []; process.env.PROXIM_API_KEY = 'prx_live_abc123'; process.env.PROXIM_VA_WITHDRAW = 'on' })
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; delete process.env.PROXIM_VA_WITHDRAW })

// Each test gets its own attempt reference: tests in one process may share a fake store, and one attempt reaches Proxim only once.
let n = 0
const attempt = () => `attempt${String(++n).padStart(10, '0')}`
const base = { address: '0x1111111111111111111111111111111111111111', userId: -104281, pin: '482910', institution: '058', account: '0123456789', bankName: 'GTBank', amountNgn: 15000 }

test('is off until PROXIM_VA_WITHDRAW=on, and asks Proxim for nothing while off', async () => {
  delete process.env.PROXIM_VA_WITHDRAW
  mockProxim({ status: 200, body: {} })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(false)
  expect(calls.length).toBe(0)
})

test('pays through the single naira payout route with the rail named, one idempotency key per attempt', async () => {
  mockProxim({ status: 200, body: { success: true, reference: 'wd_77', status: 'processing' } })
  const out = await createAccountWithdrawal({ ...base, attempt: 'a1b2c3d4e5f60718' + String(++n) })
  expect(out.ok).toBe(true)
  const send = calls.find(c => c.url.endsWith('/payouts/naira'))!
  expect(JSON.parse(String(send.init.body))).toEqual({ userId: -104281, amountNgn: 15000, bankCode: '058', accountNumber: '0123456789', accountName: 'ZARA FATOLU', preferRail: 'naira_virtual_account', pin: '482910', markupBps: 60 })
  expect((send.init.headers as Record<string, string>)['Idempotency-Key']).toBe(`vaw_nan_-104281_a1b2c3d4e5f60718${n}`)
  if (out.ok) { expect(out.order.id.startsWith('vawd_')).toBe(true); expect(out.order.phase).toBe('processing'); expect(out.order.network).toBe('ngn'); expect(out.order.paymentReference).toBe('wd_77'); expect(out.order.accountLast4).toBe('6789') }
})

test('a reply with no status is shown as processing, never as paid', async () => {
  mockProxim({ status: 200, body: { success: true } })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok && out.order.phase).toBe('processing')
})

test('a reply that says success false is refused', async () => {
  mockProxim({ status: 200, body: { success: false } })
  expect((await createAccountWithdrawal({ ...base, attempt: attempt() })).ok).toBe(false)
})

test('under the smallest amount is refused before Proxim moves anything', async () => {
  mockProxim({ status: 200, body: {} })
  const out = await createAccountWithdrawal({ ...base, amountNgn: 200, attempt: attempt() })
  expect(out.ok).toBe(false)
  expect(calls.some(c => c.url.endsWith('/payouts/naira'))).toBe(false)
})

test('wrong PIN and short balance get plain messages', async () => {
  mockProxim({ status: 403, body: { success: false, code: 'invalid_pin', error: 'Invalid PIN' } })
  const wrong = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(wrong.ok === false && wrong.error).toBe('That PIN is not right.')
  mockProxim({ status: 400, body: { success: false, code: 'insufficient_balance', error: 'Insufficient balance' } })
  const empty = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(empty.ok === false && empty.error).toBe('Your naira account does not hold enough for this payout.')
})

test('a 401 from Proxim on the payout is a wrong PIN, not "temporarily unavailable"', async () => {
  mockProxim({ status: 401, body: { success: false, code: 'unauthorized', error: 'Unauthorized' } })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(false)
  if (!out.ok) { expect(out.code).toBe('bad_pin'); expect(out.error).toBe('That PIN is not right.') }
})

test('a refusal about our own key is still "unavailable", and a 403 shows its own reason', async () => {
  mockProxim({ status: 401, body: { success: false, code: 'invalid_api_key', error: 'revoked' } })
  const key = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(!key.ok && key.status).toBe(503)
  mockProxim({ status: 403, body: { success: false, code: 'account_frozen', error: 'This account is frozen.' } })
  const frozen = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(!frozen.ok && frozen.error).toBe('This account is frozen.')
})

test('a refused markup field is retried once without it', async () => {
  let n = 0
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/payouts/naira')) {
      n++
      return JSON.parse(String(init.body)).markupBps ? json(403, { success: false, code: 'markup_not_allowed', error: 'markupBps is not allowed for this key' }) : json(200, { success: true, reference: 'wd_1', status: 'processing' })
    }
    return json(404, {})
  }) as unknown as typeof fetch
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(true)
  expect(n).toBe(2)
})
