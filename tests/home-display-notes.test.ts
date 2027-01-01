import { expect, test } from 'bun:test'
import { CONVERT_MIN_USD, belowMinimumNote } from '../src/lib/held-pockets'

test('money held under the partner\'s $5 minimum is explained, and nothing else is', () => {
  expect(CONVERT_MIN_USD).toBe(5)
  expect(belowMinimumNote('GBP', 3.2)).toContain('once it reaches $5')
  expect(belowMinimumNote('GBP', 5)).toBe('')
  expect(belowMinimumNote('EUR', 40)).toBe('')
  expect(belowMinimumNote('EUR', 0)).toBe('')
  // naira can also be paid straight to a bank, so it is never told to wait
  expect(belowMinimumNote('NGN', 1)).toBe('')
})
