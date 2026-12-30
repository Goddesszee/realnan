import { expect, test } from 'bun:test'
import { sendingPercent } from '../src/components/ui/SendingScreen'

test('the sending percent starts at zero, only goes up, and never reaches 100 by itself', () => {
  expect(sendingPercent(0)).toBe(0)
  let last = 0
  for (const ms of [500, 2000, 5000, 10000, 30000, 120000]) {
    const p = sendingPercent(ms)
    expect(p).toBeGreaterThanOrEqual(last)
    last = p
  }
  expect(sendingPercent(10 * 60_000)).toBeLessThanOrEqual(95)
})
