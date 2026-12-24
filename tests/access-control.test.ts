import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

const store = new Map<string, unknown>()
const lists = new Map<string, unknown[]>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); lists.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  sadd: async () => 1,
  lpush: async (k: string, v: unknown) => { lists.set(k, [v, ...(lists.get(k) ?? [])]); return 1 },
  ltrim: async () => 'OK',
  lrange: async (k: string) => lists.get(k) ?? [],
  hget: async () => null,
  // Other test files in the same process share this module mock, so it answers the counter and list calls they make too.
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  decr: async (k: string) => { const n = Number(store.get(k) ?? 0) - 1; store.set(k, n); return n },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  rpush: async (k: string, ...v: unknown[]) => { lists.set(k, [...(lists.get(k) ?? []), ...v]); return 1 },
  smembers: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const payments = (await import('../api/payments-data')).default
const community = (await import('../api/community')).default

const ALICE = '0x1111111111111111111111111111111111111111'
const BOB = '0x2222222222222222222222222222222222222222'

function call(handler: (req: never, res: never) => unknown, o: { method?: string; query?: Record<string, string>; body?: unknown; headers?: Record<string, string>; cookie?: string }) {
  const res = { code: 200, body: undefined as Record<string, unknown> | undefined, headers: {} as Record<string, string>, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, end() { return res }, setHeader(k: string, v: string) { res.headers[k] = v } }
  const req = { method: o.method ?? 'GET', query: o.query ?? {}, body: o.body, url: '/', headers: { ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers } }
  return Promise.resolve(handler(req as never, res as never)).then(() => res)
}

beforeEach(() => { store.clear(); lists.clear() })

const inv = (id: string, extra: Record<string, unknown> = {}) => ({ id, businessName: 'Ada Shop', customerName: 'Chi', payToAddress: ALICE, total: 10, amountDue: 10, ...extra })

test('invoices: nobody signed in can save one, and a signed-in person cannot overwrite or delete another person\'s invoice', async () => {
  // signed out
  expect((await call(payments, { method: 'POST', query: { type: 'invoices' }, body: inv('inv-aaaa1111'), headers: { 'x-wallet-address': ALICE } })).code).toBe(401)

  // Alice saves one
  const aliceCookie = signedInCookie(store, [ALICE], 'alice')
  const saved = await call(payments, { method: 'POST', query: { type: 'invoices' }, body: inv('inv-aaaa1111'), headers: { 'x-wallet-address': ALICE }, cookie: aliceCookie })
  expect(saved.code).toBe(200)

  // Bob, signed in with his own wallet, tries to replace it so the money goes to him
  const bobCookie = signedInCookie(store, [BOB], 'bob')
  const takeover = await call(payments, { method: 'POST', query: { type: 'invoices' }, body: inv('inv-aaaa1111', { payToAddress: BOB }), headers: { 'x-wallet-address': BOB }, cookie: bobCookie })
  expect(takeover.code).toBe(403)
  expect((store.get('inv:inv-aaaa1111') as { payToAddress: string }).payToAddress).toBe(ALICE)
  // and cannot delete it
  expect((await call(payments, { method: 'DELETE', query: { type: 'invoices', id: 'inv-aaaa1111' }, headers: { 'x-wallet-address': BOB }, cookie: bobCookie })).code).toBe(403)
  expect(store.has('inv:inv-aaaa1111')).toBe(true)
  // naming Alice's wallet while signed in as Bob is refused too
  expect((await call(payments, { method: 'POST', query: { type: 'invoices' }, body: inv('inv-bbbb2222'), headers: { 'x-wallet-address': ALICE }, cookie: bobCookie })).code).toBe(403)
})

test('invoices: the public pay link shows the invoice but not who owns it or the customer email', async () => {
  const c = signedInCookie(store, [ALICE], 'alice')
  await call(payments, { method: 'POST', query: { type: 'invoices' }, body: inv('inv-cccc3333', { customerEmail: 'chi@example.com' }), headers: { 'x-wallet-address': ALICE, 'x-owner-email': 'forged@example.com' }, cookie: c })
  const pub = await call(payments, { query: { type: 'invoices', id: 'inv-cccc3333' } })
  expect(pub.code).toBe(200)
  const invoice = pub.body?.invoice as Record<string, unknown>
  expect(invoice.payToAddress).toBe(ALICE)
  expect(invoice._owner).toBeUndefined()
  expect(invoice._ownerEmail).toBeUndefined()
  expect(invoice.customerEmail).toBeUndefined()
})

test('payment requests, recurring payments and group requests of a wallet are private to its owner', async () => {
  const alice = signedInCookie(store, [ALICE], 'alice')
  const bob = signedInCookie(store, [BOB], 'bob')
  for (const [type, path] of [['payment-requests', { title: 'Rent', amount: 5, currency: 'USDC' }], ['recurring-tasks', { name: 'Rent', recipient: BOB, amount: '5' }]] as const) {
    expect((await call(payments, { method: 'POST', query: { type }, body: path, headers: { 'x-wallet-address': ALICE }, cookie: alice })).code).toBe(200)
    // nobody signed in
    expect((await call(payments, { query: { type }, headers: { 'x-wallet-address': ALICE } })).code).toBe(401)
    // Bob asks for Alice's list
    expect((await call(payments, { query: { type }, headers: { 'x-wallet-address': ALICE }, cookie: bob })).code).toBe(403)
    // Bob cannot write into Alice's list either
    expect((await call(payments, { method: 'POST', query: { type }, body: path, headers: { 'x-wallet-address': ALICE }, cookie: bob })).code).toBe(403)
    // Alice reads her own
    expect((await call(payments, { query: { type }, headers: { 'x-wallet-address': ALICE }, cookie: alice })).code).toBe(200)
  }
})

test('an update can change only the allowed fields, never the id or where a recurring payment goes unless it is the owner asking', async () => {
  const alice = signedInCookie(store, [ALICE], 'alice')
  const made = await call(payments, { method: 'POST', query: { type: 'payment-requests' }, body: { title: 'Rent', amount: 5, currency: 'USDC', id: 'pr-1' }, headers: { 'x-wallet-address': ALICE }, cookie: alice })
  expect(made.code).toBe(200)
  const r = await call(payments, { method: 'PATCH', query: { type: 'payment-requests', id: 'pr-1' }, body: { status: 'paid', creatorAddress: BOB, id: 'other' }, headers: { 'x-wallet-address': ALICE }, cookie: alice })
  const updated = r.body?.request as { id: string; status: string; creatorAddress: string }
  expect(updated.status).toBe('paid')
  expect(updated.id).toBe('pr-1')
  expect(updated.creatorAddress).toBe(ALICE.toLowerCase())
})

test('a made-up login token, or an email or wallet wrapped in base64, is nobody: notifications and support stay closed', async () => {
  const forged = Buffer.from('victim@example.com:1').toString('base64')
  const jwt = `x.${Buffer.from(JSON.stringify({ sub: 'victim@example.com' })).toString('base64url')}.y`
  for (const token of [forged, jwt, 'whatever']) {
    expect((await call(community, { query: { route: 'notifications' }, headers: { authorization: `Bearer ${token}` } })).code).toBe(401)
    expect((await call(community, { query: { route: 'support/tickets' }, headers: { authorization: `Bearer ${token}`, 'x-wallet-address': ALICE } })).code).toBe(401)
    expect((await call(community, { query: { route: 'suggestions' }, headers: { authorization: `Bearer ${token}` } })).code).toBe(401)
  }
  // a wallet address in a header is not an identity either
  expect((await call(community, { query: { route: 'support/tickets' }, headers: { 'x-wallet-address': ALICE } })).code).toBe(401)
})

test('support tickets belong to the signed-in account', async () => {
  const alice = signedInCookie(store, [ALICE], 'alice')
  const made = await call(community, { method: 'POST', query: { route: 'support/tickets' }, body: { subject: 'Help', message: 'Something is wrong' }, cookie: alice })
  expect(made.code).toBe(200)
  const ticketId = String((made.body?.ticket as { id: string }).id)
  const bob = signedInCookie(store, [BOB], 'bob')
  expect((await call(community, { query: { route: 'support/tickets/item', _id: ticketId }, cookie: bob })).code).toBe(403)
  expect((await call(community, { query: { route: 'support/tickets/item', _id: ticketId }, cookie: alice })).code).toBe(200)
  const list = await call(community, { query: { route: 'support/tickets' }, cookie: bob })
  expect((list.body?.tickets as unknown[]).length).toBe(0)
})

test('a profile and the spending ledger are tied to the signed-in account, not to an address in the request', async () => {
  // nobody signed in: no profile read or write
  expect((await call(community, { query: { route: 'account/profile', address: ALICE } })).code).toBe(401)
  const alice = signedInCookie(store, [ALICE], 'alice')
  expect((await call(community, { method: 'PATCH', query: { route: 'account/profile' }, body: { displayName: 'Alice', address: ALICE }, cookie: alice })).code).toBe(200)
  // Bob names Alice's address: it is ignored, and he gets his own (empty) profile, not hers
  const bob = signedInCookie(store, [BOB], 'bob')
  const bobsView = await call(community, { query: { route: 'account/profile', address: ALICE }, cookie: bob })
  expect((bobsView.body?.profile as { displayName?: string } | null)?.displayName).toBeUndefined()
  // spending guard: signed out is refused, and a wallet's ledger belongs to the first account that uses it
  const wid = '11111111-2222-3333-4444-555555555555'
  expect((await call(community, { method: 'POST', query: { route: 'spending-guard' }, body: { action: 'check', walletId: wid, amount: 1 } })).code).toBe(401)
  expect((await call(community, { method: 'POST', query: { route: 'spending-guard' }, body: { action: 'check', walletId: wid, amount: 1 }, cookie: alice })).code).toBe(200)
  expect((await call(community, { method: 'POST', query: { route: 'spending-guard' }, body: { action: 'record', walletId: wid, amount: 999999 }, cookie: bob })).code).toBe(403)
})

const misc = (await import('../api/misc')).default

test('activity history, referrals and payment alerts are for the owner of the wallet only', async () => {
  const alice = signedInCookie(store, [ALICE], 'alice')
  const bob = signedInCookie(store, [BOB], 'bob')
  lists.set(`activity:${ALICE}`, [{ id: '1', type: 'sent', description: 'Rent', amount: 5, timestamp: 'x' }])
  expect((await call(misc, { query: { route: 'activity-feed', address: ALICE } })).code).toBe(401)
  expect((await call(misc, { query: { route: 'activity-feed', address: ALICE }, cookie: bob })).code).toBe(403)
  expect((await call(misc, { query: { route: 'activity-feed', address: ALICE }, cookie: alice })).code).toBe(200)
  // referral: Bob cannot create or read Alice's entry, and nobody signed in gets nothing
  expect((await call(misc, { query: { route: 'referral', wallet: ALICE } })).code).toBe(401)
  expect((await call(misc, { query: { route: 'referral', wallet: ALICE }, cookie: bob })).code).toBe(403)
  expect((await call(misc, { query: { route: 'rewards-balance', wallet: ALICE }, cookie: bob })).code).toBe(403)
  expect((await call(misc, { method: 'POST', query: { route: 'rewards-claim' }, body: { wallet: ALICE }, cookie: bob })).code).toBe(403)
  // push alerts: only for your own wallet, and only to a real browser push service
  const sub = (endpoint: string) => ({ address: ALICE, subscription: { endpoint } })
  expect((await call(misc, { method: 'POST', query: { route: 'push-subscribe' }, body: sub('https://fcm.googleapis.com/fcm/send/abc'), cookie: bob })).code).toBe(403)
  expect((await call(misc, { method: 'POST', query: { route: 'push-subscribe' }, body: sub('https://evil.example.com/x'), cookie: alice })).code).toBe(400)
  expect((await call(misc, { method: 'POST', query: { route: 'push-subscribe' }, body: sub('https://fcm.googleapis.com/fcm/send/abc'), cookie: alice })).code).toBe(200)
  // the scan only runs for the scheduler that holds the secret
  delete process.env.CRON_SECRET
  expect((await call(misc, { query: { route: 'push-scan' } })).code).toBe(503)
})

test('an email code is gone after five wrong guesses', async () => {
  const email = 'ada@example.com'
  const sent = await call(misc, { method: 'POST', query: { route: 'otp' }, body: { email, action: 'send' } })
  const code = String(sent.body?.code ?? '')
  expect(code).toMatch(/^\d{6}$/)
  const wrong = code === '000000' ? '111111' : '000000'
  for (let i = 0; i < 4; i++) expect((await call(misc, { method: 'POST', query: { route: 'otp' }, body: { email, action: 'verify', code: wrong } })).code).toBe(400)
  expect((await call(misc, { method: 'POST', query: { route: 'otp' }, body: { email, action: 'verify', code: wrong } })).code).toBe(429)
  // the right code no longer works either
  expect((await call(misc, { method: 'POST', query: { route: 'otp' }, body: { email, action: 'verify', code } })).code).toBe(400)
})

test('the registry, the assistant and the paid services need a signed-in person', async () => {
  const registry = (await import('../api/agent-registry')).default
  const chat = (await import('../api/chat')).default
  const exec = (await import('../api/agent-execute')).default
  const agent = { name: 'Bot', description: 'd', provider: 'p', endpoint: 'https://bot.example.com', capabilities: [{ name: 'x' }] }
  expect((await call(registry, { method: 'POST', body: agent })).code).toBe(401)
  expect((await call(registry, { method: 'PATCH', body: { agent_id: 'agent-1', status: 'active', verification_status: 'trusted' }, headers: { 'x-admin-token': 'forged.token' } })).code).toBe(401)
  const alice = signedInCookie(store, [ALICE], 'alice')
  const reg = await call(registry, { method: 'POST', body: agent, cookie: alice })
  expect(reg.code).toBe(201)
  // a new agent waits for approval and is not listed
  const list = await call(registry, { method: 'GET' })
  expect((list.body?.agents as { agent_id: string }[]).some(a => a.agent_id === (reg.body?.agent as { agent_id: string }).agent_id)).toBe(false)
  expect((await call(chat, { method: 'POST', body: { message: 'hi' } })).code).toBe(401)
  expect((await call(exec, { method: 'POST', body: { service_id: 'openai-completion', query: 'hi' } })).code).toBe(401)
})
