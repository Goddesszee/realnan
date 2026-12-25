import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  expire: async () => 1,
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleFileLink } = await import('../api/_file-link')

const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const pdf = Buffer.from('%PDF-1.4\nhello').toString('base64')

function call(req: Record<string, unknown>) {
  const out = { status: 0, body: undefined as unknown, headers: {} as Record<string, string> }
  const res = {
    setHeader(k: string, v: string) { out.headers[k] = v },
    status(n: number) { out.status = n; return this },
    json(b: unknown) { out.body = b; return this },
    send(b: unknown) { out.body = b; return this },
  } as never
  return handleFileLink(req as never, res).then(() => out)
}
const post = (body: Record<string, unknown>, signedIn = true) => call({ method: 'POST', body, query: {}, headers: { host: 'nanarc.xyz', origin: 'https://nanarc.xyz', ...(signedIn ? { cookie: signedInCookie(store, [ME]) } : {}) } })
const get = (id: string, extra: Record<string, string> = {}) => call({ method: 'GET', query: { id, ...extra }, headers: { host: 'nanarc.xyz' } })

beforeEach(() => store.clear())

test('a signed-in person gets a link for their PDF, and it opens or downloads', async () => {
  const made = await post({ filename: 'nan-statement.pdf', type: 'application/pdf', data: pdf })
  expect(made.status).toBe(200)
  const id = (made.body as { id: string }).id
  expect(id).toMatch(/^[a-f0-9]{32}$/)
  const open = await get(id)
  expect(open.status).toBe(200)
  expect(open.headers['Content-Type']).toBe('application/pdf')
  expect(open.headers['Content-Disposition']).toBe('inline; filename="nan-statement.pdf"')
  expect(open.headers['Cache-Control']).toBe('no-store')
  expect(open.headers['X-Content-Type-Options']).toBe('nosniff')
  expect(String((open.body as Buffer).subarray(0, 5))).toBe('%PDF-')
  expect((await get(id, { dl: '1' })).headers['Content-Disposition']).toStartWith('attachment')
})

test('a signed-out caller, a page and a file that is not what it says are all refused', async () => {
  expect((await post({ filename: 'a.pdf', type: 'application/pdf', data: pdf }, false)).status).toBe(401)
  expect((await post({ filename: 'a.html', type: 'text/html', data: Buffer.from('<script>1</script>').toString('base64') })).status).toBe(400)
  expect((await post({ filename: 'a.pdf', type: 'application/pdf', data: Buffer.from('<html>').toString('base64') })).status).toBe(400)
  expect((await post({ filename: 'a.pdf', type: 'application/pdf', data: 'A'.repeat(900_000) })).status).toBe(400)
})

test('a guessed, malformed or expired id gives nothing', async () => {
  expect((await get('not-an-id')).status).toBe(404)
  expect((await get('a'.repeat(32))).status).toBe(404)
})

test('a link stops working after too many reads', async () => {
  const id = ((await post({ filename: 'a.csv', type: 'text/csv', data: Buffer.from('a,b\n1,2').toString('base64') })).body as { id: string }).id
  for (let i = 0; i < 12; i++) expect((await get(id)).status).toBe(200)
  expect((await get(id)).status).toBe(404)
})

test('the file name cannot carry a path or odd characters', async () => {
  const id = ((await post({ filename: '../../etc/pass"wd.pdf', type: 'application/pdf', data: pdf })).body as { id: string }).id
  expect((await get(id)).headers['Content-Disposition']).toBe('inline; filename="._._etc_pass_wd.pdf"')
})
