import { signedInCookie } from './_signed-in'
import { afterEach, beforeEach, expect, mock, test } from 'bun:test'

const store = new Map<string, unknown>()
// A full enough fake that other test files sharing this process are not hurt by the module mock.
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  decr: async (k: string) => { const n = Number(store.get(k) ?? 0) - 1; store.set(k, n); return n },
  expire: async () => 1,
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  lpush: async () => 1,
  ltrim: async () => 'OK',
  lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleProximCustomer } = await import('../api/_proxim-customer')

const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const PERSONAL_ARC = '0x2222222222222222222222222222222222222222'
const BUSINESS_ARC = '0x3333333333333333333333333333333333333333'
/** What Proxim says about the company check of the business customer. */
let kybStatus = 'under_review'
let calls: Array<{ method: string; url: string; headers: Record<string, string>; body?: Record<string, unknown> }> = []

beforeEach(() => {
  store.clear(); calls = []; kybStatus = 'under_review'
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url, headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/wallets')) {
      const biz = String(JSON.parse(String(init?.body)).externalId).startsWith('nanb_')
      return json({ success: true, userId: biz ? -888 : -777, addresses: { arc: biz ? BUSINESS_ARC : PERSONAL_ARC } }, 201)
    }
    if (url.endsWith('/global/kyb/-888')) return json({ success: true, status: kybStatus, onboardingProgress: { missingDocuments: ['certificate_of_incorporation'] } })
    if (url.endsWith('/global/cards/-777')) return json({ success: true, cards: [{ cardId: 'personal_card' }] })
    if (url.endsWith('/global/cards/-888')) return json({ success: true, cards: [{ cardId: 'business_card' }] })
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

function call(body: Record<string, unknown>) {
  const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  return handleProximCustomer({ method: 'POST', body, headers: { cookie: signedInCookie(store, [ME]) } } as never, res as never).then(() => res)
}
const setup = async () => {
  const token = (await call({ action: 'activate', address: ME, pin: '4829' })).body?.token as string
  return token
}
const openBusiness = async (token: string) => call({ action: 'activate', address: ME, token, accountKind: 'business', pin: '1357' })

test('a business account is a second wallet with its own PIN, opened with the personal device token, and it returns no new token', async () => {
  const token = await setup()
  const r = await openBusiness(token)
  expect(r.code).toBe(200)
  expect(r.body?.token).toBe('')
  expect(r.body?.arcAddress).toBe(BUSINESS_ARC)
  const made = calls.filter(c => c.url.endsWith('/wallets'))
  expect(made[1].body).toMatchObject({ pin: '1357' })
  expect(String(made[1].body?.externalId).startsWith('nanb_')).toBe(true)
  expect(made[0].body?.externalId).not.toBe(made[1].body?.externalId)
  expect((await openBusiness(token)).code).toBe(409)
})

test('a business account cannot be opened without the personal account or with the wrong token', async () => {
  expect((await openBusiness('a'.repeat(64))).code).toBe(401)
  const token = await setup()
  expect((await openBusiness('b'.repeat(64))).code).toBe(401)
  expect((await openBusiness(token)).code).toBe(200)
})

test('before the business account is opened, business calls say so and never fall back to the personal account', async () => {
  const token = await setup()
  const r = await call({ action: 'cards', address: ME, token, accountKind: 'business' })
  expect(r.code).toBe(404); expect(r.body?.code).toBe('business_not_set_up')
  expect(calls.some(c => c.url.includes('/global/cards/'))).toBe(false)
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body?.business).toBe(false)
})

test('each account reads its own wallet, and the browser cannot pick the wallet', async () => {
  const token = await setup(); await openBusiness(token)
  const p = await call({ action: 'cards', address: ME, token })
  const b = await call({ action: 'cards', address: ME, token, accountKind: 'business', userId: -777 })
  expect(JSON.stringify(p.body)).toContain('personal_card')
  expect(JSON.stringify(b.body)).toContain('business_card')
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body?.business).toBe(true)
})

test('a business is checked as a company, and has no BVN or naira flow', async () => {
  const token = await setup(); await openBusiness(token)
  const st = await call({ action: 'global-status', address: ME, token, accountKind: 'business' })
  expect(calls.some(c => c.url.endsWith('/global/kyb/-888'))).toBe(true)
  expect(String((st.body?.kyc as Record<string, unknown>).status)).toBe('under_review')
  for (const action of ['naira-kyc-start', 'naira-account']) expect((await call({ action, address: ME, token, accountKind: 'business', idType: 'BVN', idNumber: '12345678901' })).code).toBe(400)
  // Nothing is opened before the company check is approved. NGN is then allowed for a business (through the global route), and not for a person.
  expect((await call({ action: 'global-account-open', address: ME, token, accountKind: 'business', currency: 'NGN' })).body?.code).toBe('kyb_required')
  kybStatus = 'approved'
  expect((await call({ action: 'global-account-open', address: ME, token, accountKind: 'business', currency: 'NGN' })).code).toBe(200)
  expect(calls.at(-1)?.body).toMatchObject({ userId: -888, currency: 'NGN' })
  expect((await call({ action: 'global-account-open', address: ME, token, currency: 'NGN' })).code).toBe(400)
})

test('the business check sends the company and director to Proxim for the business wallet, and refuses a half-filled form', async () => {
  const token = await setup(); await openBusiness(token)
  const form = {
    action: 'business-kyb-submit', address: ME, token, accountKind: 'business', incorporationCountry: 'NG', legalName: 'Zichi Ltd', registrationNumber: 'RC123456', email: 'hi@zichi.co', phoneNumber: '+2348012345678',
    incorporationYear: 2020, incorporationMonth: 4, address2: { line1: '1 Marina', city: 'Lagos', state: 'Lagos' },
    officer: { firstName: 'Ada', lastName: 'Obi', email: 'ada@zichi.co', phoneNumber: '+2348012345679', dateOfBirth: '1990-02-03', jobTitle: 'Director', ownershipPercentage: 100 },
  }
  expect((await call({ ...form, legalName: '' })).code).toBe(400)
  expect((await call({ ...form, accountKind: 'personal' })).code).toBe(400)
  expect((await call(form)).code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/global/kyb')).at(-1)
  expect(sent?.body).toMatchObject({ userId: -888, legalName: 'Zichi Ltd', registrationNumber: 'RC123456', incorporationYear: 2020, officer: { ownershipPercentage: 100 } })
  const doc = await call({ action: 'business-kyb-doc', address: ME, token, accountKind: 'business', key: 'certificate_of_incorporation', fileType: 'application/pdf', fileBase64: 'QUJD', submit: true })
  expect(doc.code).toBe(200)
  expect(calls.at(-1)?.body).toMatchObject({ userId: -888, key: 'certificate_of_incorporation', submit: true })
  expect((await call({ action: 'business-kyb-doc', address: ME, token, accountKind: 'business', key: 'made_up', fileType: 'application/pdf', fileBase64: 'QUJD' })).code).toBe(400)
})

test('moving money goes from the open account to the other account by its user id (no address), converting held fiat if needed, with one key per attempt', async () => {
  const token = await setup(); await openBusiness(token)
  const attemptId = 'a1b2c3d4e5f60718'
  const r = await call({ action: 'move', address: ME, token, accountKind: 'personal', amountUsdc: 25, pin: '4829', attemptId })
  expect(r.code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/transfers')).at(-1)
  expect(sent?.body).toMatchObject({ fromUserId: -777, toUserId: -888, amountUsdc: 25, autoConvert: true })
  expect(sent?.headers['Idempotency-Key']).toBe('move_nan_-777_a1b2c3d4e5f60718')
  const back = await call({ action: 'move', address: ME, token, accountKind: 'business', amountUsdc: 5, pin: '1357', attemptId: 'ffffffffffffffff' })
  expect(back.code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/transfers')).at(-1)?.body).toMatchObject({ fromUserId: -888, toUserId: -777 })
  expect((await call({ action: 'move', address: ME, token, amountUsdc: 0.1, pin: '4829', attemptId })).code).toBe(400)
})

test('moving money needs the other account to exist', async () => {
  const token = await setup()
  const r = await call({ action: 'move', address: ME, token, amountUsdc: 5, pin: '4829', attemptId: 'a1b2c3d4e5f60718' })
  expect(r.code).toBe(404); expect(r.body?.code).toBe('other_not_set_up')
})

test('the company name is kept after the business check and shown by the workspace switch, and a person with no business account sees none', async () => {
  const token = await setup()
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body).toMatchObject({ personal: true, business: false })
  await openBusiness(token)
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body).toMatchObject({ business: true })
  const form = {
    action: 'business-kyb-submit', address: ME, token, accountKind: 'business', incorporationCountry: 'NG', legalName: 'Zichi Ltd', registrationNumber: 'RC123456', email: 'office@zichi.example', phoneNumber: '+2348012345678',
    incorporationYear: 2020, incorporationMonth: 4, address2: { line1: '1 Marina', city: 'Lagos', state: 'Lagos' },
    officer: { firstName: 'Ada', lastName: 'Obi', email: 'office@zichi.example', phoneNumber: '+2348012345678', dateOfBirth: '1990-02-03', jobTitle: 'Director', ownershipPercentage: 100 },
  }
  expect((await call(form)).code).toBe(200)
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body).toMatchObject({ business: true, businessName: 'Zichi Ltd' })
})

test('a business send on Arc leaves the business wallet with the business PIN, one key per attempt, and never the personal wallet', async () => {
  kybStatus = 'approved'
  const token = await setup(); await openBusiness(token)
  const dest = '0x4444444444444444444444444444444444444444'
  const send = (extra: Record<string, unknown> = {}) => call({ action: 'net-withdraw', address: ME, token, accountKind: 'business', chain: 'Arc', destinationAddress: dest, amountUsdc: 12.5, pin: '1357', attemptId: 'a'.repeat(20), ...extra })
  expect((await send()).code).toBe(200)
  const t = calls.filter(c => c.url.endsWith('/transfers')).at(-1)
  expect(t?.body).toMatchObject({ fromUserId: -888, toAddress: dest, amountUsdc: 12.5 })
  expect(t?.headers['Idempotency-Key'] ?? t?.headers['idempotency-key']).toBe(`xfer_nan_-888_${'a'.repeat(20)}`)
  expect((await send({ amountUsdc: 0.1 })).code).toBe(400)
  expect((await send({ destinationAddress: 'nope' })).code).toBe(400)
})

test('a business can pay a whole payroll: more than ten sends in an hour, each with its own key, every one needing the PIN', async () => {
  kybStatus = 'approved'
  const token = await setup(); await openBusiness(token)
  const dest = '0x4444444444444444444444444444444444444444'
  const send = (i: number, pin = '1357') => call({ action: 'net-withdraw', address: ME, token, accountKind: 'business', chain: 'Arc', destinationAddress: dest, amountUsdc: 1, pin, attemptId: `p${String(i).padStart(19, '0')}` })
  for (let i = 0; i < 15; i++) expect((await send(i)).code).toBe(200)
  const keys = calls.filter(c => c.url.endsWith('/transfers')).map(c => c.headers['Idempotency-Key'] ?? c.headers['idempotency-key'])
  expect(new Set(keys).size).toBe(15)
  expect((await send(99, 'abc')).code).toBe(400)
})

test('a business account opened before the name was kept gets its name from the company check, once', async () => {
  const token = await setup(); await openBusiness(token)
  const inner = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/global/kyb/-888')) return new Response(JSON.stringify({ success: true, status: 'approved', data: { business: { legalName: 'Imperial Ltd' } } }), { status: 200, headers: { 'content-type': 'application/json' } })
    return inner(url, init)
  }) as unknown as typeof fetch
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body).toMatchObject({ business: true, businessName: 'Imperial Ltd' })
  const reads = calls.filter(c => c.url.endsWith('/global/kyb/-888')).length
  expect((await call({ action: 'kinds', address: ME, token, accountKind: 'personal' })).body).toMatchObject({ businessName: 'Imperial Ltd' })
  expect(calls.filter(c => c.url.endsWith('/global/kyb/-888')).length).toBe(reads)
})

test('a verified owner opens the business workspace with no company check, and its accounts open on the owner account; anyone else is still checked', async () => {
  const token = await setup(); await openBusiness(token)
  const status = async () => ((await call({ action: 'global-status', address: ME, token, accountKind: 'business' })).body?.kyc as { status?: string }).status
  // An ordinary person: the company check is still needed.
  expect(await status()).not.toBe('approved')
  // The owner: the personal record is the owner's own Proxim account, and Proxim says the business is approved.
  const key = [...store.keys()].find(k => k.startsWith('proxim:cust:') && !k.endsWith(':business') && !k.includes(':rl:')) as string
  store.set(key, JSON.stringify({ ...JSON.parse(String(store.get(key))), owner: true, externalId: 'owner-link', userId: -2430174323 }))
  const inner = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/auth/me')) return new Response(JSON.stringify({ success: true, compliance: { businessKybStatus: 'approved' } }), { status: 200, headers: { 'content-type': 'application/json' } })
    return inner(url, init)
  }) as unknown as typeof fetch
  expect(await status()).toBe('approved')
  calls = []
  expect((await call({ action: 'global-account-open', address: ME, token, accountKind: 'business', currency: 'GBP' })).code).toBe(200)
  expect(calls.find(c => c.url.endsWith('/global/accounts') && c.method === 'POST')?.body).toEqual({ userId: -2430174323, currency: 'GBP', accountType: 'business' })
})

test('a business that has not passed its company check cannot send money out, pay a bank, or make cards, and nothing reaches Proxim', async () => {
  const token = await setup(); await openBusiness(token)
  const dest = '0x4444444444444444444444444444444444444444'
  const before = calls.length
  for (const body of [
    { action: 'net-withdraw', chain: 'Arc', destinationAddress: dest, amountUsdc: 12.5, pin: '1357', attemptId: 'a'.repeat(20) },
    { action: 'naira-payout', institution: '058', accountIdentifier: '0123456789', amountNgn: 15000, pin: '1357', attemptId: 'b'.repeat(20) },
    { action: 'card-issue', amountUsd: 5, pin: '1357', attemptId: 'c'.repeat(20) },
  ]) {
    const r = await call({ address: ME, token, accountKind: 'business', ...body })
    expect(r.code).toBe(403); expect(r.body?.code).toBe('kyb_required')
  }
  expect(calls.slice(before).some(c => /\/(transfers|offramp|global\/cards\/issue|payouts)/.test(c.url))).toBe(false)
  // The personal account is not held back by the company check.
  expect((await call({ action: 'net-withdraw', address: ME, token, chain: 'Arc', destinationAddress: dest, amountUsdc: 12.5, pin: '4829', attemptId: 'd'.repeat(20) })).code).toBe(200)
})

test('the business account refuses the steps that belong to the person: card-to-wallet, converting into the personal wallet, and the personal identity check', async () => {
  const token = await setup(); await openBusiness(token)
  for (const action of ['onramp-create', 'link-remove', 'global-kyc-submit', 'global-kyc-doc', 'global-kyc-patch']) {
    const r = await call({ action, address: ME, token, accountKind: 'business' })
    expect(r.code).toBe(400); expect(r.body?.code).toBe('personal_only')
  }
})

test('an attempt id belongs to one amount: the same id with another amount is refused, and the same request again is fine', async () => {
  kybStatus = 'approved'
  const token = await setup(); await openBusiness(token)
  const move = (amountUsdc: number) => call({ action: 'move', address: ME, token, accountKind: 'business', amountUsdc, pin: '1357', attemptId: 'm'.repeat(20) })
  expect((await move(5)).code).toBe(200)
  expect((await move(5)).code).toBe(200)
  const changed = await move(50)
  expect(changed.code).toBe(409); expect(changed.body?.code).toBe('attempt_reused')
  const moves = calls.filter(c => c.url.endsWith('/transfers') && c.body?.toUserId)
  expect(moves.every(m => m.body?.amountUsdc === 5)).toBe(true)
})

test('converting held money in the business account lands in the business wallet, never the personal one, and needs that wallet', async () => {
  const token = await setup(); await openBusiness(token)
  const BIZ_WALLET = '0x9999999999999999999999999999999999999999'
  const convert = () => call({ action: 'fiat-to-wallet', address: ME, token, accountKind: 'business', amountUsdc: 5, currency: 'USD', amountMajor: 5, pin: '1357', attemptId: 'f'.repeat(20) })
  const none = await convert()
  expect(none.code).toBe(400); expect(none.body?.code).toBe('no_business_wallet')
  store.set(`bizwallet:${ME.toLowerCase()}`, BIZ_WALLET)
  expect((await convert()).code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/transfers')).at(-1)
  expect(sent?.body).toMatchObject({ fromUserId: -888, toAddress: BIZ_WALLET })
  expect(sent?.body?.toAddress).not.toBe(ME)
})

test('the business wallet cannot be the main wallet or the Agent Wallet, is claimed once, and is not changed afterwards', async () => {
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || 'test-secret-business-wallet'
  const { saveBizCircleCreds, saveAgentCircleCreds } = await import('../api/_auth-core')
  const token = await setup(); await openBusiness(token)
  const creds = (address: string) => ({ userToken: 'u'.repeat(30), walletId: `w-${address.slice(2, 6)}`, address })
  const register = () => call({ action: 'register-biz-wallet', address: ME, token, accountKind: 'business' })
  const BIZ = '0x9999999999999999999999999999999999999999', BIZ2 = '0x8888888888888888888888888888888888888888'
  // The main wallet is not a business wallet.
  await saveBizCircleCreds(fakeKv as never, 'test-user', creds(ME))
  const same = await register()
  expect(same.code).toBe(409); expect(same.body?.code).toBe('same_wallet')
  // The Agent Wallet is not a business wallet.
  await saveAgentCircleCreds(fakeKv as never, 'test-user', creds(BIZ))
  await saveBizCircleCreds(fakeKv as never, 'test-user', creds(BIZ))
  const agent = await register()
  expect(agent.code).toBe(409); expect(agent.body?.code).toBe('same_wallet')
  // A different wallet is registered, and claimed for this person.
  await saveBizCircleCreds(fakeKv as never, 'test-user', creds(BIZ2))
  expect((await register()).code).toBe(200)
  expect(store.get(`bizwallet:${ME.toLowerCase()}`)).toBe(BIZ2)
  expect(store.get(`auth:walletowner:${BIZ2}`)).toBe('test-user')
  // It cannot be swapped for another one afterwards.
  await saveBizCircleCreds(fakeKv as never, 'test-user', creds('0x7777777777777777777777777777777777777777'))
  const changed = await register()
  expect(changed.code).toBe(403); expect(changed.body?.code).toBe('business_wallet_set')
  expect(store.get(`bizwallet:${ME.toLowerCase()}`)).toBe(BIZ2)
})
