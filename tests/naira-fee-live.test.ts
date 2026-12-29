import { beforeEach, expect, mock, test } from 'bun:test'

const store = new Map<string, number>()
const sets = new Map<string, Set<string>>()
const plain = new Map<string, string>()
const fakeKv = {
  incrby: async (k: string, n: number) => { store.set(k, (store.get(k) ?? 0) + n); return store.get(k)! },
  sadd: async (k: string, v: string) => { const s = sets.get(k) ?? sets.set(k, new Set()).get(k)!; if (s.has(v)) return 0; s.add(v); return 1 },
  sismember: async (k: string, v: string) => (sets.get(k)?.has(v) ? 1 : 0),
  set: async (k: string, v: string, o?: { nx?: boolean }) => { if (o?.nx && plain.has(k)) return null; plain.set(k, v); return 'OK' },
  lpush: async () => 1,
  ltrim: async () => 'OK',
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { trackNairaFee } = await import('../api/_proxim-offramp')

const order = (phase: string, extra: Record<string, unknown> = {}) => ({
  id: 'ord_1', address: '0x' + 'a'.repeat(40), status: phase, phase, network: 'arc', receiveAddress: '0x' + 'b'.repeat(40), validUntil: '', amountToTransfer: '10',
  amountUsdc: '10', naira: '15000', rate: '1500', institution: '058', bankName: 'GTB', accountLast4: '1234', accountName: 'A', paymentReference: null, createdAt: 1, updatedAt: 1, ...extra,
}) as never
const micro = () => [...store.entries()].filter(([k]) => k.startsWith('nan:feeled:naira_markup:') && k.endsWith(':micro')).reduce((n, [, v]) => n + v, 0)

beforeEach(() => { store.clear(); sets.clear(); plain.clear() })

test('a payout that is waiting for the person to send USDC is not counted', async () => {
  await trackNairaFee(order('awaiting_deposit'))
  expect(micro()).toBe(0)
})

test('the fee shows as soon as the payout is under way, and only once', async () => {
  await trackNairaFee(order('processing'))
  const first = micro()
  expect(first).toBeGreaterThan(0)
  await trackNairaFee(order('processing'))
  await trackNairaFee(order('paid'))
  expect(micro()).toBe(first)
})

test('a payout that then fails or is refunded takes its fee off again, once', async () => {
  await trackNairaFee(order('processing'))
  await trackNairaFee(order('failed'))
  expect(micro()).toBe(0)
  await trackNairaFee(order('refunded'))
  expect(micro()).toBe(0)
})

test('a payout that was never counted is not taken off', async () => {
  await trackNairaFee(order('failed'))
  expect(micro()).toBe(0)
})

test('a payout paid from held money (fee taken first) and test orders are not counted here', async () => {
  await trackNairaFee(order('processing', { receiveAddress: '' }))
  await trackNairaFee(order('processing', { sandbox: true, id: 'ord_2' }))
  expect(micro()).toBe(0)
})
