import { describe, expect, test } from 'bun:test'
import {
  CANCEL_WINDOW_S, ESCROW_FEE_PERCENT, RELEASE_AFTER_S, REFUND_AFTER_DISPUTE_S,
  decodeSale, encodeSale, fromUnits, mergeOrders, money, orderActions, orderRef, parseOrderRef, toUnits, type ChainOrder,
} from '../src/lib/escrow'

const SELLER = '0x1111111111111111111111111111111111111111'
const BUYER = '0x2222222222222222222222222222222222222222'
const OTHER = '0x3333333333333333333333333333333333333333'

const order = (over: Partial<ChainOrder> = {}): ChainOrder => ({
  id: 1n, buyer: BUYER, merchant: SELLER, amount: 10_000_000n, fee: 100_000n, createdAt: 1_000_000, state: 'held', ...over,
})

describe('USDC units', () => {
  test('converts between display amounts and 6-decimal units', () => {
    expect(toUnits('1')).toBe(1_000_000n)
    expect(toUnits('0.01')).toBe(10_000n)
    expect(fromUnits(1_500_000n)).toBe('1.5')
  })

  test('money() always shows two decimals', () => {
    expect(money(1_000_000n)).toBe('1.00')
    expect(money(123_456_789n)).toBe('123.46')
  })

  test('the seller fee is 1% of the order amount', () => {
    expect(ESCROW_FEE_PERCENT).toBe(1)
    expect(Number(order().fee) / Number(order().amount) * 100).toBe(ESCROW_FEE_PERCENT)
  })
})

describe('order references', () => {
  test('orderRef pads to six digits', () => {
    expect(orderRef(12)).toBe('NAN-000012')
    expect(orderRef(12n)).toBe('NAN-000012')
  })

  test('parseOrderRef accepts the common ways people type it', () => {
    expect(parseOrderRef('NAN-000012')).toBe('12')
    expect(parseOrderRef('nan 12')).toBe('12')
    expect(parseOrderRef('#12')).toBe('12')
    expect(parseOrderRef(' 12 ')).toBe('12')
  })

  test('parseOrderRef rejects anything else', () => {
    expect(parseOrderRef('')).toBeNull()
    expect(parseOrderRef('abc')).toBeNull()
    expect(parseOrderRef('NAN-')).toBeNull()
    expect(parseOrderRef('12 34')).toBeNull()
  })
})

describe('sale links', () => {
  test('round trip keeps every field', () => {
    const sale = { m: SELLER, a: '12.50', d: 'Red sneakers', n: 15000, x: 'Size 42, worn once', v: 'Lagos in 2 days' }
    expect(decodeSale(encodeSale(sale))).toEqual(sale)
  })

  test('optional fields are left out when empty', () => {
    const out = decodeSale(encodeSale({ m: SELLER, a: '1.00', d: 'Pen' }))
    expect(out).toEqual({ m: SELLER, a: '1.00', d: 'Pen' })
  })

  test('rejects a bad seller address', () => {
    expect(decodeSale(encodeSale({ m: '0x123', a: '1', d: 'x' }))).toBeNull()
  })

  test('rejects zero, negative and absurd amounts', () => {
    expect(decodeSale(encodeSale({ m: SELLER, a: '0', d: 'x' }))).toBeNull()
    expect(decodeSale(encodeSale({ m: SELLER, a: '-5', d: 'x' }))).toBeNull()
    expect(decodeSale(encodeSale({ m: SELLER, a: '1000001', d: 'x' }))).toBeNull()
  })

  test('rejects garbage', () => {
    expect(decodeSale('not-base64!!')).toBeNull()
  })

  test('long text is trimmed to the allowed length', () => {
    const out = decodeSale(encodeSale({ m: SELLER, a: '1', d: 'd'.repeat(200), x: 'x'.repeat(500), v: 'v'.repeat(500) }))
    expect(out?.d.length).toBe(80)
    expect(out?.x?.length).toBe(240)
    expect(out?.v?.length).toBe(160)
  })
})

describe('what a person can do with an order', () => {
  const t0 = 1_000_000

  test('buyer can confirm, dispute and cancel inside the first hour', () => {
    const a = orderActions(order(), BUYER, t0 + 60)
    expect(a.confirm).toBe(true)
    expect(a.dispute).toBe(true)
    expect(a.cancel).toBe(true)
    expect(a.release).toBe(false)
  })

  test('cancel is gone after the cancel window', () => {
    expect(orderActions(order(), BUYER, t0 + CANCEL_WINDOW_S).cancel).toBe(false)
  })

  test('seller cannot confirm, dispute or cancel', () => {
    const a = orderActions(order(), SELLER, t0 + 60)
    expect(a.confirm || a.dispute || a.cancel).toBe(false)
  })

  test('either side can release once the release time has passed', () => {
    const late = t0 + RELEASE_AFTER_S
    expect(orderActions(order(), SELLER, late).release).toBe(true)
    expect(orderActions(order(), BUYER, late).release).toBe(true)
    expect(orderActions(order(), OTHER, late).release).toBe(false)
  })

  test('nothing can be released before the release time', () => {
    expect(orderActions(order(), SELLER, t0 + RELEASE_AFTER_S - 1).release).toBe(false)
  })

  test('a disputed order can only be refunded by the buyer after the refund time', () => {
    const disputed = order({ state: 'disputed' })
    expect(orderActions(disputed, BUYER, t0 + REFUND_AFTER_DISPUTE_S - 1).refund).toBe(false)
    expect(orderActions(disputed, BUYER, t0 + REFUND_AFTER_DISPUTE_S).refund).toBe(true)
    expect(orderActions(disputed, SELLER, t0 + REFUND_AFTER_DISPUTE_S).refund).toBe(false)
  })

  test('finished orders offer no actions', () => {
    for (const state of ['released', 'refunded'] as const) {
      const a = orderActions(order({ state }), BUYER, t0 + RELEASE_AFTER_S * 2)
      expect(a.confirm || a.dispute || a.cancel || a.release || a.refund).toBe(false)
    }
  })
})

describe('refreshing a list of orders', () => {
  test('keeps newest first, replaces changed orders and adds new ones', () => {
    const prev = [order({ id: 3n }), order({ id: 2n, state: 'held' }), order({ id: 1n, state: 'released' })]
    const merged = mergeOrders(prev, [order({ id: 4n }), order({ id: 2n, state: 'released' })])
    expect(merged.map(o => o.id)).toEqual([4n, 3n, 2n, 1n])
    expect(merged.find(o => o.id === 2n)?.state).toBe('released')
  })

  test('never grows past the limit', () => {
    const prev = [order({ id: 3n }), order({ id: 2n }), order({ id: 1n })]
    expect(mergeOrders(prev, [order({ id: 4n })], 2).map(o => o.id)).toEqual([4n, 3n])
  })
})
