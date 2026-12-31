import { signedInCookie } from './_signed-in'
import { afterEach, beforeEach, expect, mock, test } from 'bun:test'

// These tests cover the account fees, which are switched off for everyone by default (api/_acct-fee-waiver.ts).
process.env.ACCT_FEES_OFF = 'false'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  expire: async () => 1,
  del: async (k: string) => { store.delete(k); return 1 },
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  decr: async (k: string) => { const n = Number(store.get(k) ?? 0) - 1; store.set(k, n); return n },
  lpush: async (k: string, ...v: string[]) => { const l = (store.get(k) as string[] | undefined) ?? []; store.set(k, [...v.reverse(), ...l]); return l.length + v.length },
  ltrim: async (k: string, a: number, b: number) => { const l = (store.get(k) as string[] | undefined) ?? []; store.set(k, l.slice(a, b + 1)); return 'OK' },
  lrange: async (k: string, a: number, b: number) => ((store.get(k) as string[] | undefined) ?? []).slice(a, b + 1),
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleProximCustomer } = await import('../api/_proxim-customer')
const { cardFeeBps, requiredMicro, feeWalletAddress } = await import('../api/_card-fee')
const { NAN_FEE_WALLET } = await import('../src/lib/nan-wallet')

const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const STRANGER = '0x00000000000000000000000000000000000000aa'
const ARC = '0x2222222222222222222222222222222222222222'
const USDC = '0x3600000000000000000000000000000000000000'
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const pad = (a: string) => '0x' + '0'.repeat(24) + a.slice(2).toLowerCase()
const hash = (n: number) => '0x' + n.toString(16).padStart(64, '0')

interface Chain { from: string; to: string; micro: number; status?: string; ageSec?: number; missing?: boolean }
const chain = new Map<string, Chain>()
let issueStatus = 200
let transferStatus = 200
let calls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  store.clear(); calls = []; chain.clear(); issueStatus = 200; transferStatus = 200
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  delete process.env.FEE_CARD_BPS; delete process.env.VITE_FEE_CARD_BPS; delete process.env.FEE_WALLET; delete process.env.VITE_FEE_WALLET
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    // The Arc network: receipts and block times, answered from the `chain` table above.
    if (String(url).includes('arc.io') || (body && body.jsonrpc)) {
      const [p0] = body.params as string[]
      if (body.method === 'eth_getTransactionReceipt') {
        const t = chain.get(p0)
        if (!t || t.missing) return json({ jsonrpc: '2.0', id: 1, result: null })
        return json({ jsonrpc: '2.0', id: 1, result: { status: t.status ?? '0x1', from: '0x1111111111111111111111111111111111111111', blockNumber: '0x10', logs: [{ address: USDC, topics: [TRANSFER, pad(t.from), pad(t.to)], data: '0x' + t.micro.toString(16) }] } })
      }
      if (body.method === 'eth_getBlockByNumber') return json({ jsonrpc: '2.0', id: 1, result: { timestamp: '0x' + Math.floor(Date.now() / 1000 + 5).toString(16) } })
      if (body.method === 'eth_getTransactionByHash') return json({ jsonrpc: '2.0', id: 1, result: { from: '0x1111111111111111111111111111111111111111', to: USDC, value: '0x0' } })
    }
    calls.push({ method: init?.method ?? 'GET', url, body })
    if (url.endsWith('/wallets')) return json({ success: true, userId: -777, addresses: { arc: ARC } }, 201)
    if (url.endsWith('/global/cards/-777')) return json({ success: true, cards: [{ cardId: 'card_mine', last4: '4242', status: 'active', availableUsd: 5 }] })
    if (url.endsWith('/transfers')) return transferStatus === 200 ? json({ success: true }) : json({ success: false, code: 'insufficient_balance', error: 'Insufficient balance' }, transferStatus)
    if (url.endsWith('/global/cards/issue')) return issueStatus === 200 ? json({ success: true, card: { cardId: 'card_new' } }) : json({ success: false, code: 'rejected', error: 'no' }, issueStatus)
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

function call(body: Record<string, unknown>) {
  const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  return handleProximCustomer({ method: 'POST', body, headers: { cookie: signedInCookie(store, [ME]) } } as never, res as never).then(() => res)
}
const activate = async () => (await call({ action: 'activate', address: ME, pin: '4829' })).body?.token as string
const issues = () => calls.filter(c => c.url.endsWith('/global/cards/issue')).length
const credit = () => Number(store.get(`cardfee:credit:${ME.toLowerCase()}`) ?? 0)

/** Quote a fee, put a payment on the chain table, and claim it. */
async function pay(token: string, amountUsd: number, tx: Chain, n: number, overrides: Record<string, unknown> = {}) {
  const q = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd })).body as { quoteId: string; to: string; payMicro: number }
  chain.set(hash(n), tx)
  const claim = await call({ action: 'card-fee-claim', address: ME, token, quoteId: q.quoteId, txHash: hash(n), ...overrides })
  return { q, claim }
}
const issue = (token: string, attempt: string, amountUsd = 5) => call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd, attemptId: attempt })

test('calling the API directly without the fee is refused, and the card partner is never called', async () => {
  const token = await activate()
  const a = await issue(token, 'a'.repeat(20))
  expect(a.code).toBe(402)
  expect(a.body?.code).toBe('fee_required')
  expect(issues()).toBe(0)
  const t = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 5, attemptId: 'b'.repeat(20) })
  expect(t.code).toBe(402)
  expect(calls.some(c => c.url.endsWith('/topup'))).toBe(false)
  // fields the browser might add to dodge the fee change nothing
  const c = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, attemptId: 'c'.repeat(20), feeUsd: 0, feePaid: true, skipFee: true })
  expect(c.code).toBe(402)
  expect(issues()).toBe(0)
})

test('the server sets the amount and the wallet; the browser cannot change either, and a bad setting never turns the fee off', async () => {
  const token = await activate()
  const q = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5, to: STRANGER, payMicro: 1, feeWallet: STRANGER })).body as { to: string; payMicro: number; requiredMicro: number; bps: number }
  expect(q.to).toBe(NAN_FEE_WALLET)
  expect(q.requiredMicro).toBe(400_000)
  expect(q.payMicro).toBe(400_000)
  expect(q.bps).toBe(300)
  for (const bad of ['0', '-5', 'abc', '', '99999', '1.5']) {
    process.env.FEE_CARD_BPS = bad
    expect(cardFeeBps()).toBe(300)
  }
  process.env.FEE_CARD_BPS = '250'
  expect(requiredMicro(3)).toBe(100_000)
  expect(requiredMicro(10_000)).toBe(50_000_000)
  expect(requiredMicro(2_000)).toBe(50_000_000)
  delete process.env.FEE_CARD_BPS
  // a wallet setting that is not an address is ignored; a good one is used
  process.env.FEE_WALLET = 'not-an-address'
  expect(feeWalletAddress()).toBe(NAN_FEE_WALLET)
  // rounded up, never short, and never under $0.10
  expect(requiredMicro(1.01)).toBe(100_000)
  expect(requiredMicro(0.000001)).toBe(100_000)
  expect(requiredMicro(4)).toBe(120_000)
})

test('a paid fee on the chain lets the card be made, takes exactly the fee, and a repeat of the same attempt is not charged again', async () => {
  const token = await activate()
  const { claim } = await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000 }, 1)
  expect(claim.code).toBe(200)
  expect(credit()).toBe(400_000)
  const first = await issue(token, 'd'.repeat(20))
  expect(first.code).toBe(200)
  expect(issues()).toBe(1)
  expect(credit()).toBe(0)
  // the screen retries the same attempt after a dropped answer: no second fee is needed or taken
  const quote = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5, kind: 'issue', attemptId: 'd'.repeat(20) })).body as { payMicro: number }
  expect(quote.payMicro).toBe(0)
  const again = await issue(token, 'd'.repeat(20))
  expect(again.code).toBe(200)
  expect(credit()).toBe(0)
  // a different attempt id with no credit is refused
  expect((await issue(token, 'e'.repeat(20))).code).toBe(402)
})

test('payments that do not prove a fee are refused: wrong payer, wrong wallet, too little, too old, failed, unknown', async () => {
  const token = await activate()
  expect((await pay(token, 5, { from: STRANGER, to: NAN_FEE_WALLET, micro: 400_000 }, 2)).claim.code).toBe(402)
  expect((await pay(token, 5, { from: ME, to: STRANGER, micro: 400_000 }, 3)).claim.code).toBe(402)
  expect((await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 339_999 }, 4)).claim.code).toBe(402)
  expect((await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000, status: '0x0' }, 5)).claim.code).toBe(402)
  const unknown = await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000, missing: true }, 6)
  expect(unknown.claim.code).toBe(409)
  expect(unknown.claim.body?.code).toBe('fee_pending')
  expect(credit()).toBe(0)
  expect((await issue(token, 'f'.repeat(20))).code).toBe(402)
  expect(issues()).toBe(0)
})

test('a payment made before the fee was requested cannot be used for it', async () => {
  const token = await activate()
  const q = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5 })).body as { quoteId: string }
  chain.set(hash(7), { from: ME, to: NAN_FEE_WALLET, micro: 400_000 })
  // pretend the quote was made a long time after the payment's block
  const key = `cardfee:quote:${q.quoteId}`
  const rec = store.get(key) as { at: number }
  store.set(key, { ...rec, at: Date.now() + 10 * 90_000 })
  const r = await call({ action: 'card-fee-claim', address: ME, token, quoteId: q.quoteId, txHash: hash(7) })
  expect(r.code).toBe(402)
  expect(credit()).toBe(0)
})

test('one payment counts once: claiming it twice, or from another wallet, adds nothing', async () => {
  const token = await activate()
  const { q } = await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000 }, 8)
  expect(credit()).toBe(400_000)
  const again = await call({ action: 'card-fee-claim', address: ME, token, quoteId: q.quoteId, txHash: hash(8) })
  expect(again.code).toBe(200)
  expect(credit()).toBe(400_000)
  const q2 = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 10 })).body as { quoteId: string }
  const replay = await call({ action: 'card-fee-claim', address: ME, token, quoteId: q2.quoteId, txHash: hash(8) })
  expect(replay.code).toBe(200)
  expect(credit()).toBe(400_000)
  // someone else's wallet claiming the same transaction is refused
  store.set(`cardfee:quote:other-quote-id-0123456789`, { address: STRANGER.toLowerCase(), micro: 1, at: Date.now() })
  const { claimFee } = await import('../api/_card-fee')
  const stolen = await claimFee(fakeKv as never, STRANGER, 'other-quote-id-0123456789', hash(8))
  expect(stolen.ok).toBe(false)
})

test('paying more than the fee carries the extra to the next load', async () => {
  const token = await activate()
  await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 800_000 }, 9)
  expect(credit()).toBe(800_000)
  expect((await issue(token, 'g'.repeat(20))).code).toBe(200)
  expect(credit()).toBe(400_000)
  const q = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5 })).body as { payMicro: number }
  expect(q.payMicro).toBe(0)
})

test('a card load the partner refuses outright gives the fee back; one that may have gone through keeps it', async () => {
  const token = await activate()
  await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000 }, 10)
  issueStatus = 422
  expect((await issue(token, 'h'.repeat(20))).code).toBeGreaterThanOrEqual(400)
  expect(credit()).toBe(400_000)
  issueStatus = 500
  expect((await issue(token, 'i'.repeat(20))).code).toBeGreaterThanOrEqual(400)
  // the partner may have made the card: the fee stays taken for that attempt, and the same attempt is not charged again
  expect(credit()).toBe(0)
  issueStatus = 200
  expect((await issue(token, 'i'.repeat(20))).code).toBe(200)
  expect(credit()).toBe(0)
})

test('an attempt id cannot be reused for a different amount or card to skip a fee', async () => {
  const token = await activate()
  await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000 }, 11)
  expect((await issue(token, 'j'.repeat(20), 5)).code).toBe(200)
  expect((await issue(token, 'j'.repeat(20), 400)).code).toBe(402)
  const t = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 5, attemptId: 'j'.repeat(20) })
  expect(t.code).toBe(402)
})

test('two loads at the same moment with one fee paid: only one goes through', async () => {
  const token = await activate()
  await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000 }, 12)
  const [a, b] = await Promise.all([issue(token, 'k'.repeat(20)), issue(token, 'l'.repeat(20))])
  expect([a.code, b.code].sort()).toEqual([200, 402])
  expect(issues()).toBe(1)
  expect(credit()).toBe(0)
})

test('the same payment claimed twice at the same moment is counted once', async () => {
  const token = await activate()
  const q1 = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5 })).body as { quoteId: string }
  const q2 = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5 })).body as { quoteId: string }
  chain.set(hash(13), { from: ME, to: NAN_FEE_WALLET, micro: 400_000 })
  const [a, b] = await Promise.all([
    call({ action: 'card-fee-claim', address: ME, token, quoteId: q1.quoteId, txHash: hash(13) }),
    call({ action: 'card-fee-claim', address: ME, token, quoteId: q2.quoteId, txHash: hash(13) }),
  ])
  expect([a.code, b.code]).toEqual([200, 200])
  expect(credit()).toBe(400_000)
})

test('the card provider\'s $2 minimum is enforced by the server for creating a card and for a top-up', async () => {
  const token = await activate()
  store.set(`cardfee:credit:${ME.toLowerCase()}`, 1_000_000)
  const low = await issue(token, 'm'.repeat(20), 4.99)
  expect(low.code).toBe(400)
  expect(issues()).toBe(0)
  const lowTop = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 1, attemptId: 'n'.repeat(20) })
  expect(lowTop.code).toBe(400)
  expect((await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 1.5 })).code).toBe(400)
  expect((await call({ action: 'card-quote', address: ME, token, amountUsd: 1, kind: 'issue' })).code).toBe(400)
  // nothing was charged for the refused tries, and exactly $5 goes through
  expect(credit()).toBe(1_000_000)
  expect((await issue(token, 'o'.repeat(20), 5)).code).toBe(200)
  expect(credit()).toBe(1_000_000 - 400_000)
})

test('the business wallet can pay the card fee once it is registered, and a stranger wallet still cannot', async () => {
  const BIZ = '0x0000000000000000000000000000000000000b12'
  const token = await activate()
  // Not registered: a fee paid from some other wallet is refused.
  const refused = await pay(token, 5, { from: BIZ, to: NAN_FEE_WALLET, micro: 400_000 }, 21)
  expect(refused.claim.code).toBe(402)
  expect(credit()).toBe(0)
  // Registered (the registry key is written only after Circle confirms the wallet belongs to this person).
  store.set(`bizwallet:${ME.toLowerCase()}`, BIZ)
  const ok = await pay(token, 5, { from: BIZ, to: NAN_FEE_WALLET, micro: 400_000 }, 22)
  expect(ok.claim.code).toBe(200)
  expect(credit()).toBe(400_000)
  // Someone else's wallet is still refused.
  const other = await pay(token, 5, { from: STRANGER, to: NAN_FEE_WALLET, micro: 400_000 }, 23)
  expect(other.claim.code).not.toBe(200)
  expect(credit()).toBe(400_000)
})

test('registering a business wallet needs Circle to confirm it, so a made-up address is never stored', async () => {
  const token = await activate()
  const r = await call({ action: 'register-biz-wallet', address: ME, token, userToken: 'not-a-real-token' })
  expect(r.code).toBe(404)
  expect(store.has(`bizwallet:${ME.toLowerCase()}`)).toBe(false)
})

test('a top-up and a withdrawal show up in the card history, once each, newest first', async () => {
  const token = await activate()
  await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 500_000 }, 31)
  const up = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 5, attemptId: 'u'.repeat(20) })
  expect(up.code).toBeLessThan(400)
  const again = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 5, attemptId: 'u'.repeat(20) })
  expect(again.code).toBeLessThan(500)
  await call({ action: 'card-unload', address: ME, token, pin: '4829', cardId: 'card_mine', attemptId: 'w'.repeat(20), amountUsd: 4.5 })
  const h = await call({ action: 'card-history', address: ME, token, cardId: 'card_mine' })
  const entries = (h.body as { entries: Array<{ type: string; amountUsd: number }> }).entries
  expect(entries.filter(e => e.type === 'topup')).toHaveLength(1)
  expect(entries.map(e => e.type)).toEqual(['withdraw', 'topup'])
  expect(entries[0].amountUsd).toBe(4.5)
})

test('the card fee is 3% of every load, at least $0.10 and at most $50', () => {
  expect(requiredMicro(100)).toBe(3_000_000)
  expect(requiredMicro(334)).toBe(10_020_000)
  expect(requiredMicro(1_666)).toBe(49_980_000)
  expect(requiredMicro(1_667)).toBe(50_000_000)
  expect(requiredMicro(10_000)).toBe(50_000_000)
  expect(requiredMicro(1)).toBe(100_000)
})

test('a card paid from held money still pays the Nαn fee: it is taken first from the held balance, once, and given back if the card is refused', async () => {
  const token = await activate()
  const a = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'virtual', attemptId: 'h'.repeat(20), fundFrom: 'held' })
  expect(a.code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/transfers'))
  expect(sent).toHaveLength(1)
  const body = sent[0].body as Record<string, unknown>
  expect(body.toAddress).toBe('0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2'); expect(body.autoConvert).toBe(true)
  // 3% of $5 ($0.15) plus the $0.25 Nαn adds to a new reusable card
  expect(Number(body.amountUsdc)).toBeCloseTo(0.4, 6)
  // the fee went before the card, and no wallet money was needed for the load
  expect(calls.findIndex(c => c.url.endsWith('/transfers'))).toBeLessThan(calls.findIndex(c => c.url.endsWith('/global/cards/issue')))
  // the same attempt again does not take the fee twice
  await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'virtual', attemptId: 'h'.repeat(20), fundFrom: 'held' })
  expect(calls.filter(c => c.url.endsWith('/transfers'))).toHaveLength(1)
  // a card the partner refuses outright gives the fee back as credit
  calls = []; issueStatus = 422
  const refused = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'virtual', attemptId: 'i'.repeat(20), fundFrom: 'held' })
  expect(refused.code).toBeGreaterThanOrEqual(400)
  expect(Number(store.get('nanfee:credit:-777') ?? 0)).toBe(400_000)
})

test('a top-up paid from held money takes the fee first, then loads the card from the held balance', async () => {
  const token = await activate()
  const t = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 10, attemptId: 't'.repeat(20), fundFrom: 'held' })
  expect(t.code).toBe(200)
  const fee = calls.findIndex(c => c.url.endsWith('/transfers')), load = calls.findIndex(c => c.url.endsWith('/topup'))
  expect(fee).toBeGreaterThanOrEqual(0)
  expect(fee).toBeLessThan(load)
  expect(Number((calls[fee].body as Record<string, unknown>).amountUsdc)).toBeCloseTo(0.3, 6)
})

test('held money that cannot cover the Nαn fee does not load the card at all', async () => {
  const token = await activate()
  transferStatus = 402
  const r = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'virtual', attemptId: 'j'.repeat(20), fundFrom: 'held' })
  expect(r.code).toBe(402)
  expect(r.body?.code).toBe('fee_not_covered')
  expect(issues()).toBe(0)
  const t = await call({ action: 'card-topup', address: ME, token, pin: '4829', cardId: 'card_mine', amountUsd: 5, attemptId: 'k'.repeat(20), fundFrom: 'held' })
  expect(t.body?.code).toBe('fee_not_covered')
  expect(calls.some(c => c.url.endsWith('/topup'))).toBe(false)
  // a plain wallet load with no fee paid is still refused
  const plain = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'virtual', attemptId: 'l'.repeat(20) })
  expect(plain.body?.code).toBe('fee_required')
})

test('moving money on a card needs the wallet PIN: none or a wrong one is refused before any fee or card call', async () => {
  const token = await activate()
  const before = calls.length
  for (const body of [
    { action: 'card-issue', amountUsd: 5, cardType: 'virtual', attemptId: 'p'.repeat(20) },
    { action: 'card-topup', cardId: 'card_mine', amountUsd: 5, attemptId: 'q'.repeat(20) },
    { action: 'card-unload', cardId: 'card_mine', attemptId: 'r'.repeat(20), amountUsd: 1 },
    { action: 'card-close', cardId: 'card_mine' },
  ]) {
    const none = await call({ address: ME, token, ...body })
    expect(none.code).toBe(400); expect(none.body?.code).toBe('bad_pin')
    const wrong = await call({ address: ME, token, pin: '1111', ...body })
    expect(wrong.code).toBe(401); expect(wrong.body?.code).toBe('wrong_pin')
  }
  expect(calls.slice(before).some(c => /\/global\/cards\/(issue|card_mine)/.test(c.url) && c.method !== 'GET')).toBe(false)
})

test('a new card pays the 3% plus its creation charge: $0.25 reusable, $1 single use; a top-up pays only the 3%', async () => {
  const token = await activate()
  const quote = async (extra: Record<string, unknown>) => (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5, ...extra })).body as { requiredMicro: number }
  expect((await quote({ kind: 'issue', cardType: 'virtual' })).requiredMicro).toBe(400_000)
  expect((await quote({ kind: 'issue', cardType: 'disposable' })).requiredMicro).toBe(1_150_000)
  expect((await quote({ kind: 'topup', cardId: 'card_mine' })).requiredMicro).toBe(150_000)
  // the reusable card's fee does not make a single-use card
  await pay(token, 5, { from: ME, to: NAN_FEE_WALLET, micro: 400_000 }, 61)
  expect(credit()).toBe(400_000)
  const short = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'disposable', attemptId: 'y'.repeat(20) })
  expect(short.code).toBe(402)
  expect(credit()).toBe(400_000)
  // with the $1 charge paid, the single-use card is made and the whole fee is used
  const more = (await call({ action: 'card-fee-quote', address: ME, token, amountUsd: 5, kind: 'issue', cardType: 'disposable' })).body as { quoteId: string; payMicro: number }
  expect(more.payMicro).toBe(750_000)
  chain.set(hash(62), { from: ME, to: NAN_FEE_WALLET, micro: 750_000 })
  expect((await call({ action: 'card-fee-claim', address: ME, token, quoteId: more.quoteId, txHash: hash(62) })).code).toBe(200)
  expect(credit()).toBe(1_150_000)
  const single = await call({ action: 'card-issue', address: ME, token, pin: '4829', amountUsd: 5, cardType: 'disposable', attemptId: 'z'.repeat(20) })
  expect(single.code).toBe(200)
  expect(credit()).toBe(0)
})

test('opening an account that fails with an unclear error (server error) gives the $1 fee back when the account was not made, and keeps it when it was', async () => {
  const token = await activate()
  const acctKey = `cardfee:credit:${ME.toLowerCase()}:acct`
  const base = globalThis.fetch
  let made = false
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/global/accounts') && init?.method === 'POST') return json({ success: false, error: 'upstream exploded' }, 500)
    if (/\/global\/accounts\/-?\d+$/.test(u)) return json({ success: true, accounts: made ? [{ currency: 'GBP' }] : [] })
    return base(url as never, init)
  }) as unknown as typeof fetch
  store.set(acctKey, 1_000_000)
  const failed = await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'GBP', attemptId: 'q'.repeat(20) })
  expect(failed.code).toBe(502)
  expect(Number(store.get(acctKey))).toBe(1_000_000)
  // the account did get made before the error: the fee stays taken
  made = true
  const unclear = await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'GBP', attemptId: 'w'.repeat(20) })
  expect(unclear.code).toBe(502)
  expect(Number(store.get(acctKey))).toBe(0)
})

test('a card that sits under the same account is funded there; the funding answer says so', async () => {
  const token = await activate()
  const r = await call({ action: 'card-funding', address: ME, token, cardId: 'card_mine' })
  expect(r.code).toBe(200)
  expect(r.body).toMatchObject({ success: true, same: true })
})

test('a new card on an ordinary account is funded the usual way; the funding target says so', async () => {
  const token = await activate()
  const r = await call({ action: 'card-fund-target', address: ME, token })
  expect(r.code).toBe(200)
  expect(r.body).toMatchObject({ success: true, same: true })
})

test('a card withdrawal can take part of the balance and go to the dollar account; a plain one still unloads everything to the wallet', async () => {
  const token = await activate()
  await call({ action: 'card-unload', address: ME, token, pin: '4829', cardId: 'card_mine', attemptId: 'p'.repeat(20), amountUsd: 10, partialUsd: 4, destination: 'usd_account' })
  const first = calls.find(c => c.url.endsWith('/unload'))?.body as Record<string, unknown>
  expect(first.amountUsd).toBe(4); expect(first.destination).toBe('usd_account')
  calls = []
  await call({ action: 'card-unload', address: ME, token, pin: '4829', cardId: 'card_mine', attemptId: 'q'.repeat(20), amountUsd: 10 })
  const plain = calls.find(c => c.url.endsWith('/unload'))?.body as Record<string, unknown>
  expect(plain.amountUsd).toBeUndefined(); expect(plain.destination).toBeUndefined()
})
