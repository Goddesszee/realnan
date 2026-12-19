import { describe, expect, test } from 'bun:test'
import { grossForNet, formatUsdc } from '../src/lib/ramp-math'
import { phaseOf } from '../api/_paycrest'
import { phaseLabel, isFinalPhase } from '../src/lib/naira-ramp'

describe('bridging enough for the payout order', () => {
  test('what arrives is never less than what the order asks for', () => {
    for (const net of [5, 10.1234, 99.99, 250]) {
      for (const cost of [{ bps: 1.3, forwardFee: 0.2 }, { bps: 0, forwardFee: 0.05 }, { bps: 14, forwardFee: 0.35 }]) {
        const gross = grossForNet(net, cost)
        const arrives = gross - gross * cost.bps / 10_000 - cost.forwardFee
        expect(arrives).toBeGreaterThanOrEqual(net)
        expect(arrives - net).toBeLessThan(0.0001)
      }
    }
  })
  test('formats with six decimals', () => {
    expect(formatUsdc(10.1)).toBe('10.100000')
  })
})

describe('payout status', () => {
  test('partner statuses become a few plain states', () => {
    expect(phaseOf('initiated')).toBe('awaiting_deposit')
    expect(phaseOf('pending')).toBe('processing')
    expect(phaseOf('validated')).toBe('paid')
    expect(phaseOf('settled')).toBe('paid')
    expect(phaseOf('refunded')).toBe('refunded')
    expect(phaseOf('expired')).toBe('expired')
  })
  test('only finished orders stop being followed', () => {
    expect(isFinalPhase('paid')).toBe(true)
    expect(isFinalPhase('processing')).toBe(false)
    expect(phaseLabel('paid')).toContain('Paid')
  })
})
