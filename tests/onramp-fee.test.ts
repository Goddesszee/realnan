import { beforeEach, expect, test } from 'bun:test'
import { claimPayment, dueMicro, feeForDeposit, feeWalletAddress, MIN_BLOCKING_MICRO, onrampFeeBps, recordDeposit, type OnrampFeeKv } from '../api/_onramp-fee'
import { claimFee, type FeeKv } from '../api/_card-fee'
import { NAN_FEE_WALLET } from '../src/lib/nan-wallet'

const store = new Map<string, unknown>()
const kv: OnrampFeeKv & FeeKv = {
  get: async <T = unknown>(k: string) => (store.get(k) ?? null) as T | null,
  set: async (k, v, o) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async k => { store.delete(k); return 1 },
  incrby: async (k, n) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k, n) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
}

const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const H = (n: number) => '0x' + n.toString(16).padStart(64, '0')
const deposit = (amount: number, from = '0x1111111111111111111111111111111111111111') => async () => ({ verified: true, amount, from })
const payment = (micro: number, ageSec = 0) => async () => ({ ok: true, micro: BigInt(micro), blockTime: Math.floor(Date.now() / 1000) - ageSec })

beforeEach(() => {
  store.clear()
  delete process.env.FEE_ONRAMP_BPS; delete process.env.VITE_FEE_ONRAMP_BPS; delete process.env.FEE_WALLET; delete process.env.VITE_FEE_WALLET
})

test('the fee is 1% and a missing, zero or bad setting never switches it off', () => {
  expect(onrampFeeBps()).toBe(100)
  process.env.FEE_ONRAMP_BPS = '0'; expect(onrampFeeBps()).toBe(100)
  process.env.FEE_ONRAMP_BPS = 'abc'; expect(onrampFeeBps()).toBe(100)
  process.env.FEE_ONRAMP_BPS = '150'; expect(onrampFeeBps()).toBe(150)
})

test('the fee on a deposit is 1%, rounded up, at least one micro-USDC', () => {
  expect(feeForDeposit(100_000_000)).toBe(1_000_000)
  expect(feeForDeposit(123_456_789)).toBe(1_234_568)
  expect(feeForDeposit(1)).toBe(1)
})

test('the fee goes to NAN\'s wallet unless the server names a valid other one', () => {
  expect(feeWalletAddress()).toBe(NAN_FEE_WALLET)
  process.env.FEE_WALLET = 'not an address'; expect(feeWalletAddress()).toBe(NAN_FEE_WALLET)
})

test('a deposit puts a fee due, taken from the amount the chain reports', async () => {
  const r = await recordDeposit(kv, 'u1', ME, H(1), deposit(250))
  expect(r).toEqual({ ok: true, addedMicro: 2_500_000, dueMicro: 2_500_000 })
  expect(await dueMicro(kv, 'u1')).toBe(2_500_000)
})

test('the same deposit counts once, even when reported twice or by someone else', async () => {
  await recordDeposit(kv, 'u1', ME, H(1), deposit(100))
  const again = await recordDeposit(kv, 'u1', ME, H(1), deposit(100))
  expect(again).toMatchObject({ ok: true, addedMicro: 0, dueMicro: 1_000_000 })
  const other = await recordDeposit(kv, 'u2', ME, H(1), deposit(100))
  expect(other).toMatchObject({ ok: false, code: 'deposit_used' })
  expect(await dueMicro(kv, 'u2')).toBe(0)
})

test('a transaction that is not a deposit, or is still unseen, adds nothing', async () => {
  expect(await recordDeposit(kv, 'u1', ME, 'nope', deposit(100))).toMatchObject({ ok: false, code: 'bad_request' })
  expect(await recordDeposit(kv, 'u1', ME, H(2), async () => ({ verified: false, reason: 'no_payment_to_recipient', amount: 0 }))).toMatchObject({ ok: false, code: 'no_deposit' })
  expect(await recordDeposit(kv, 'u1', ME, H(3), async () => ({ verified: false, reason: 'not_found', amount: 0 }))).toMatchObject({ ok: false, code: 'deposit_pending' })
  expect(await recordDeposit(kv, 'u1', ME, H(4), deposit(100, ME))).toMatchObject({ ok: false, code: 'no_deposit' })
  expect(await dueMicro(kv, 'u1')).toBe(0)
})

test('paying the fee clears it, and the same payment never counts twice', async () => {
  await recordDeposit(kv, 'u1', ME, H(1), deposit(100))
  const r = await claimPayment(kv, 'u1', ME, H(10), payment(1_000_000))
  expect(r).toEqual({ ok: true, paidMicro: 1_000_000, dueMicro: 0 })
  const again = await claimPayment(kv, 'u1', ME, H(10), payment(1_000_000))
  expect(again).toMatchObject({ ok: true, paidMicro: 0, dueMicro: 0 })
  expect(await dueMicro(kv, 'u1')).toBe(0)
  const stolen = await claimPayment(kv, 'u2', ME, H(10), payment(1_000_000))
  expect(stolen).toMatchObject({ ok: false, code: 'fee_used' })
})

test('a part payment leaves the rest due, and the gate threshold is one cent', async () => {
  await recordDeposit(kv, 'u1', ME, H(1), deposit(100))
  const r = await claimPayment(kv, 'u1', ME, H(11), payment(400_000))
  expect(r).toMatchObject({ ok: true, dueMicro: 600_000 })
  expect(600_000 >= MIN_BLOCKING_MICRO).toBe(true)
  expect(MIN_BLOCKING_MICRO).toBe(10_000)
})

test('a payment made before the fee was due, or one the chain does not show, pays nothing', async () => {
  await recordDeposit(kv, 'u1', ME, H(1), deposit(100))
  expect(await claimPayment(kv, 'u1', ME, H(12), payment(1_000_000, 3600))).toMatchObject({ ok: false, code: 'fee_not_paid' })
  expect(await claimPayment(kv, 'u1', ME, H(13), async () => ({ ok: false, reason: 'no_transfer', micro: 0n, blockTime: 0 }))).toMatchObject({ ok: false, code: 'fee_not_paid' })
  expect(await claimPayment(kv, 'u1', ME, H(14), async () => ({ ok: false, reason: 'not_found', micro: 0n, blockTime: 0 }))).toMatchObject({ ok: false, code: 'fee_pending' })
  expect(await dueMicro(kv, 'u1')).toBe(1_000_000)
})

test('one payment cannot pay both the card fee and the onramp fee', async () => {
  await recordDeposit(kv, 'u1', ME, H(1), deposit(100))
  // The card fee used this payment first.
  store.set(`cardfee:tx:${H(20)}`, { address: ME.toLowerCase(), micro: 1_000_000 })
  expect(await claimPayment(kv, 'u1', ME, H(20), payment(1_000_000))).toMatchObject({ ok: false, code: 'fee_used' })
  // The onramp fee used this one first, so the card fee must refuse it.
  expect(await claimPayment(kv, 'u1', ME, H(21), payment(1_000_000))).toMatchObject({ ok: true })
  store.set('cardfee:quote:abcdefghijklmnopqrst', { address: ME.toLowerCase(), micro: 100, at: Date.now() - 1000 })
  const card = await claimFee(kv, ME, 'abcdefghijklmnopqrst', H(21), async () => ({ ok: true, micro: 1_000_000n, blockTime: Math.floor(Date.now() / 1000) }))
  expect(card).toMatchObject({ ok: false, code: 'fee_used' })
})
