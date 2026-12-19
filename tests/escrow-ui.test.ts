import { describe, expect, test } from 'bun:test'
import { RELEASE_AFTER_S, type ChainOrder } from '../src/lib/escrow'
import { needsAction, orderStatus, orderTimeline, roleOf } from '../src/lib/escrow-ui'

const SELLER = '0x1111111111111111111111111111111111111111'
const BUYER = '0x2222222222222222222222222222222222222222'
const T0 = 1_000_000
const order = (over: Partial<ChainOrder> = {}): ChainOrder => ({
  id: 7n, buyer: BUYER, merchant: SELLER, amount: 5_000_000n, fee: 50_000n, createdAt: T0, state: 'held', ...over,
})

describe('roles', () => {
  test('is found from the wallet address, case-insensitively', () => {
    expect(roleOf(order(), BUYER.toUpperCase().replace('0X', '0x'))).toBe('buyer')
    expect(roleOf(order(), SELLER)).toBe('seller')
    expect(roleOf(order(), '0x9999999999999999999999999999999999999999')).toBe('viewer')
    expect(roleOf(order(), undefined)).toBe('viewer')
  })
})

describe('status labels come from the chain state', () => {
  test('held funds', () => {
    expect(orderStatus(order(), 'buyer', T0 + 60).label).toBe('Funds held securely')
    expect(orderStatus(order(), 'seller', T0 + 60).tone).toBe('blue')
  })

  test('held funds past the release time are ready to release', () => {
    expect(orderStatus(order(), 'seller', T0 + RELEASE_AFTER_S).label).toBe('Ready to release')
  })

  test('released, disputed and refunded', () => {
    expect(orderStatus(order({ state: 'released' }), 'seller').label).toBe('Payment released')
    expect(orderStatus(order({ state: 'released' }), 'seller').tone).toBe('green')
    expect(orderStatus(order({ state: 'disputed' }), 'buyer').label).toBe('Disputed')
    expect(orderStatus(order({ state: 'disputed' }), 'buyer').tone).toBe('red')
    expect(orderStatus(order({ state: 'refunded' }), 'buyer').label).toBe('Refunded')
  })
})

describe('needsAction', () => {
  test('buyer with held funds has something to do, a stranger does not', () => {
    expect(needsAction(order(), BUYER, T0 + 60)).toBe(true)
    expect(needsAction(order(), '0x9999999999999999999999999999999999999999', T0 + 60)).toBe(false)
    expect(needsAction(order(), undefined, T0 + 60)).toBe(false)
  })
  test('seller has nothing to do until release time', () => {
    expect(needsAction(order(), SELLER, T0 + 60)).toBe(false)
    expect(needsAction(order(), SELLER, T0 + RELEASE_AFTER_S)).toBe(true)
  })
})

describe('timeline never claims more than the chain shows', () => {
  test('held order: paid and escrow are done, delivery is current, release is upcoming', () => {
    const steps = orderTimeline(order(), T0 + 60)
    expect(steps.map(s => s.state)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming'])
  })

  test('released order is complete', () => {
    const steps = orderTimeline(order({ state: 'released' }), T0 + 60)
    expect(steps.every(s => s.state === 'done')).toBe(true)
  })

  test('disputed order stops at the review step', () => {
    const steps = orderTimeline(order({ state: 'disputed' }))
    expect(steps.some(s => s.title === 'Payment released')).toBe(false)
    expect(steps.some(s => s.title === 'Problem reported')).toBe(true)
  })

  test('delivery step says NAN does not track delivery', () => {
    const delivery = orderTimeline(order()).find(s => s.title === 'Delivery')
    expect(delivery?.detail).toContain('does not track delivery')
  })
})
