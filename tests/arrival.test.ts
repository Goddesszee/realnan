import { expect, test } from 'bun:test'
import { arrivedWhileAway, isOwnSwapOutput, readLastOpen, stampLastOpen } from '../src/lib/arrival'

const now = Date.UTC(2026, 11, 31, 10, 0, 0)
const at = (minAgo: number) => new Date(now - minAgo * 60_000)

test('a payment older than the last time the app was open is history, not news', () => {
  const lastOpen = now - 30 * 60_000
  expect(arrivedWhileAway({ timestamp: at(4 * 60), amount: 0.01 }, lastOpen, [])).toBe(false)
  expect(arrivedWhileAway({ timestamp: at(10), amount: 5 }, lastOpen, [])).toBe(true)
  // landed a minute before the app closed: still told
  expect(arrivedWhileAway({ timestamp: at(31), amount: 5 }, lastOpen, [])).toBe(true)
})

test('a new phone or cleared browser (never opened here) tells nothing', () => {
  expect(arrivedWhileAway({ timestamp: at(1), amount: 5 }, 0, [])).toBe(false)
})

test('the money coming out of the person\'s own swap is not "received"', () => {
  const saved = [{ type: 'swap', amount: 0.01, timestamp: at(9) }]
  expect(isOwnSwapOutput({ timestamp: at(10), amount: 0.01 }, saved)).toBe(true)
  expect(arrivedWhileAway({ timestamp: at(10), amount: 0.01 }, now - 60 * 60_000, saved)).toBe(false)
  // a different amount, or a plain payment, is still news
  expect(arrivedWhileAway({ timestamp: at(10), amount: 7 }, now - 60 * 60_000, saved)).toBe(true)
  expect(arrivedWhileAway({ timestamp: at(10), amount: 0.01 }, now - 60 * 60_000, [{ type: 'sent', amount: 0.01, timestamp: at(9) }])).toBe(true)
})

test('the last-open time is kept per wallet', () => {
  const store = new Map<string, string>()
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  expect(readLastOpen('0xAbC', s)).toBe(0)
  stampLastOpen('0xAbC', 12345, s)
  expect(readLastOpen('0xabc', s)).toBe(12345)
  expect(readLastOpen('0xdef', s)).toBe(0)
})
