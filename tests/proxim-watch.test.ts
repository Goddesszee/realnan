import { expect, mock, test } from 'bun:test'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const sent: Array<{ title: string; lines: string[] }> = []
mock.module('../api/_nan-bot', () => ({ botSend: async (title: string, lines: string[]) => { sent.push({ title, lines }); return true } }))
const { diffSnapshots, eventsOf, flattenFees, operationsOf, watchProxim } = await import('../api/_proxim-watch')

const snap = (over: Partial<Awaited<ReturnType<typeof import('../api/_proxim-watch').takeSnapshot>>> = {}) => ({
  at: 1, version: '1.2.0', ops: ['GET /fees', 'POST /wallets'], events: ['deposit.completed'], fees: { 'rails[global_payouts].bps': '60' }, docs: { 'full.md': 'aaa' }, ...over,
})

test('operations, webhook events and fees are read from Proxim\'s public pages', () => {
  expect(operationsOf({ paths: { '/api/v1/wallets': { post: {}, get: {}, parameters: [] }, '/api/v1/fees': { get: {} } } })).toEqual(['GET /fees', 'GET /wallets', 'POST /wallets'])
  expect(operationsOf(null)).toEqual([])
  expect(eventsOf('| `deposit.completed` | x | `payout.failed` and `kyc.naira.verified` and `not.an.event` and `deposit.completed` |')).toEqual(['deposit.completed', 'kyc.naira.verified', 'payout.failed'])
  expect(flattenFees({ rails: [{ id: 'cards', bps: 75, minUsd: 0.25 }], model: 'x' })).toEqual({ 'rails[cards].id': 'cards', 'rails[cards].bps': '75', 'rails[cards].minUsd': '0.25', model: 'x' })
})

test('a change names what is new, what is gone and which price moved; no change says nothing', () => {
  expect(diffSnapshots(snap(), snap())).toEqual([])
  const lines = diffSnapshots(snap(), snap({ version: '1.3.0', ops: ['GET /fees', 'POST /wallets', 'POST /new/thing'], events: [], fees: { 'rails[global_payouts].bps': '70' }, docs: { 'full.md': 'bbb', 'new.md': 'c' } })).join('\n')
  expect(lines).toContain('API version: 1.2.0 -> 1.3.0')
  expect(lines).toContain('New API calls (1): POST /new/thing')
  expect(lines).toContain('Removed webhook events (1): deposit.completed')
  expect(lines).toContain('rails[global_payouts].bps: 60 -> 70')
  expect(lines).toContain('Guides edited (1): full.md')
  expect(lines).toContain('New guides (1): new.md')
})

test('the first look only saves; a later look tells the owner once when something changed, and at most once an hour', async () => {
  store.clear(); sent.length = 0
  expect(await watchProxim({ snap: async () => snap() })).toBe('saved')
  expect(sent).toHaveLength(0)
  // within the hour: skipped
  expect(await watchProxim({ snap: async () => snap({ ops: ['GET /fees'] }) })).toBe('skipped')
  // forced (as after an hour): nothing differs
  expect(await watchProxim({ force: true, snap: async () => snap() })).toBe('same')
  expect(sent).toHaveLength(0)
  expect(await watchProxim({ force: true, snap: async () => snap({ ops: ['GET /fees', 'POST /wallets', 'POST /cards/v2'] }) })).toBe('changed')
  expect(sent).toHaveLength(1)
  expect(sent[0].title).toBe('Proxim changed')
  expect(sent[0].lines.join('\n')).toContain('POST /cards/v2')
  // the new snapshot is the baseline now
  expect(await watchProxim({ force: true, snap: async () => snap({ ops: ['GET /fees', 'POST /wallets', 'POST /cards/v2'] }) })).toBe('same')
})

test('a Proxim page that cannot be read never looks like a removal: the check fails quietly', async () => {
  store.clear(); sent.length = 0
  expect(await watchProxim({ force: true, snap: async () => { throw new Error('HTTP 503') } })).toBe('failed')
  expect(sent).toHaveLength(0)
})
