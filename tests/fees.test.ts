import { describe, expect, test } from 'bun:test'
import { bpsToPercent, bridgeFee, calcFee, marketplaceFee, onrampFee, sellerNetAmount, swapFee } from '../src/lib/fees'

describe('fees', () => {
  test('calcFee takes basis points of an amount', () => {
    expect(calcFee(100, 100)).toBe(1)
    expect(calcFee(250, 30)).toBe(0.75)
    expect(calcFee(0, 100)).toBe(0)
  })

  test('default schedule: onramp 1%, marketplace 1%, swap 0.3%', () => {
    expect(onrampFee(200)).toBe(2)
    expect(marketplaceFee(200)).toBe(2)
    expect(swapFee(1000)).toBe(3)
  })

  test('bridge fee is never below the minimum floor', () => {
    expect(bridgeFee(1000)).toBeGreaterThanOrEqual(5)
    expect(bridgeFee(0)).toBeGreaterThanOrEqual(0)
  })

  test('seller keeps the amount minus the marketplace fee', () => {
    expect(sellerNetAmount(100)).toBe(99)
  })

  test('bpsToPercent formats whole and fractional percents', () => {
    expect(bpsToPercent(100)).toBe('1%')
    expect(bpsToPercent(30)).toBe('0.3%')
    expect(bpsToPercent(50)).toBe('0.5%')
  })
})
