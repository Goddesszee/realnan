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
