import { describe, expect, test } from 'bun:test'
import { eurcToSwap } from '../src/lib/stable-sources'

describe('eurcToSwap', () => {
  test('does nothing when USDC already covers the payment', () => {
    expect(eurcToSwap(10, { usdc: 10, eurc: 50 })).toBeNull()
    expect(eurcToSwap(10, { usdc: 25, eurc: 0 })).toBeNull()
  })
  test('swaps only the shortfall, with a small buffer for the price move', () => {
    const a = eurcToSwap(10, { usdc: 4, eurc: 50 })
    expect(a).not.toBeNull()
    expect(a!).toBeGreaterThanOrEqual(6)
    expect(a!).toBeLessThan(6.5)
  })
  test('leaves the normal USDC path to report it when EURC cannot cover the shortfall', () => {
    expect(eurcToSwap(10, { usdc: 0, eurc: 3 })).toBeNull()
  })
  test('ignores a rounding-sized gap', () => {
    expect(eurcToSwap(10, { usdc: 9.996, eurc: 50 })).toBeNull()
  })
})

test('a payment of the whole balance is short by the network fee, and one with a few cents spare is not', async () => {
  const { usdcShortfall } = await import('../src/lib/stable-sources')
  expect(usdcShortfall(1, 1)).toBe(0.02)
  expect(usdcShortfall(1, 1.01)).toBe(0.01)
  expect(usdcShortfall(1, 1.02)).toBeNull()
  expect(usdcShortfall(1, 5)).toBeNull()
})

test('EURC covers a shortfall partly when it is all there is, and not at all when it is dust', async () => {
  const { eurcPartialSwap } = await import('../src/lib/stable-sources')
  // needs $10, wallet has $4 USDC and $3 EURC: all $3 is swapped and the rest comes from held money
  expect(eurcPartialSwap(10, { usdc: 4, eurc: 3 })).toBe(3)
  // EURC is more than needed: only what is needed (plus the price-move room) is swapped
  expect(eurcPartialSwap(10, { usdc: 4, eurc: 50 })).toBe(6.19)
  expect(eurcPartialSwap(10, { usdc: 12, eurc: 50 })).toBeNull()
  expect(eurcPartialSwap(10, { usdc: 4, eurc: 0.03 })).toBeNull()
})

test('what a payment can draw on beyond the wallet USDC: EURC and held money worth $5 or more, never naira', async () => {
  const { extraSpendableUsd, HELD_CONVERT_MIN_USD } = await import('../src/lib/stable-sources')
  expect(HELD_CONVERT_MIN_USD).toBe(5)
  // 9.2 EURC at 0.92 EUR per USD is about $10, and a GBP pocket worth $20 counts; a $3 pocket and naira do not
  const x = extraSpendableUsd({ eurc: 9.2, eurPerUsd: 0.92, fiat: [{ currency: 'GBP', usd: 20 }, { currency: 'EUR', usd: 3 }, { currency: 'NGN', usd: 100 }] })
  expect(x).toBeGreaterThan(29); expect(x).toBeLessThan(30)
  expect(extraSpendableUsd({ eurc: 5, fiat: [] })).toBe(0)
  expect(extraSpendableUsd({ eurc: 0, eurPerUsd: 0.92, fiat: [{ currency: 'USD', usd: 5 }] })).toBe(4.95)
})
