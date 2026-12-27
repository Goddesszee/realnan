import { beforeEach, expect, mock, test } from 'bun:test'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  sadd: async () => 1, incr: async () => 1, expire: async () => 1, mget: async () => [], smembers: async () => [],
  incrbyfloat: async () => 1, decr: async () => 0, lpush: async () => 1, ltrim: async () => 'OK', lrange: async () => [], getdel: async () => null,
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { saveContact, notifyVerified } = await import('../api/_contacts')
const { verifiedEmail, codeEmail } = await import('../api/_emails')
const { fromAddress } = await import('../api/_mailer')

const W = '0x' + 'a'.repeat(40)
const sent: Array<Record<string, unknown>> = []
const realFetch = globalThis.fetch

beforeEach(() => {
  store.clear(); sent.length = 0
  process.env.RESEND_API_KEY = 'test-key'; process.env.RESEND_FROM = 'hello@nanarc.xyz'
  globalThis.fetch = (async (_url: string, init?: { body?: string }) => { sent.push(JSON.parse(String(init?.body ?? '{}'))); return new Response('{}', { status: 200 }) }) as unknown as typeof fetch
})

test('the sender is named Nαn', () => {
  expect(fromAddress('hello@nanarc.xyz')).toBe('Nαn <hello@nanarc.xyz>')
  expect(fromAddress('Nαn Team <hello@nanarc.xyz>')).toBe('Nαn Team <hello@nanarc.xyz>')
})

test('the verified email has the app look: DM Sans, the Nαn blue, a pill button, no heavy bold', () => {
  const m = verifiedEmail({ email: 'zara@example.com', name: 'Zara Okafor' })
  expect(m.subject).toBe('You are verified on Nαn')
  expect(m.html).toContain('Hi Zara')
  expect(m.html).toContain("'DM Sans'")
  expect(m.html).toContain('#1259F5')
  expect(m.html).toContain('border-radius:28px')
  expect(m.html).not.toMatch(/font-weight:(700|800|900)/)
  expect(m.text).toContain('you are verified')
  expect(codeEmail({ email: 'a@b.co', code: '123456' }).html).not.toMatch(/font-weight:(700|800|900)/)
})

test('a waiting check that becomes verified sends one email from Nαn, and only one', async () => {
  await saveContact(W, { email: 'zara@example.com', fullName: 'Zara Okafor', status: 'pending' })
  expect(sent).toHaveLength(0)
  await saveContact(W, { status: 'verified' })
  expect(sent).toHaveLength(1)
  expect(sent[0].to).toBe('zara@example.com')
  expect(sent[0].from).toBe('Nαn <hello@nanarc.xyz>')
  expect(String(sent[0].subject)).toContain('verified')
  await saveContact(W, { status: 'verified' })
  expect(await notifyVerified(W)).toBe(false)
  expect(sent).toHaveLength(1)
})

test('someone first seen already verified is not emailed, and a person with no email address is skipped', async () => {
  await saveContact(W, { email: 'zara@example.com', status: 'verified' })
  expect(sent).toHaveLength(0)
  const W2 = '0x' + 'b'.repeat(40)
  await saveContact(W2, { status: 'pending' })
  await saveContact(W2, { status: 'verified' })
  expect(sent).toHaveLength(0)
})

test('the email is found from the Nαn account when the identity form had none', async () => {
  const W3 = '0x' + 'c'.repeat(40)
  store.set(`auth:wallet:${W3}`, 'u1'); store.set('auth:user:u1', { uid: 'u1', email: 'ada@example.com' })
  await saveContact(W3, { status: 'pending' })
  await saveContact(W3, { status: 'verified' })
  expect(sent).toHaveLength(1)
  expect(sent[0].to).toBe('ada@example.com')
})

test('when no mail is set up nothing breaks, and the next approval can try again', async () => {
  delete process.env.RESEND_API_KEY; delete process.env.SMTP_HOST
  await saveContact(W, { email: 'zara@example.com', status: 'pending' })
  await saveContact(W, { status: 'verified' })
  expect(sent).toHaveLength(0)
  expect(store.has(`verifmail:${W}`)).toBe(false)
  globalThis.fetch = realFetch
})
