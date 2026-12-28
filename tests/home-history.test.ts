import { expect, test } from 'bun:test'
import { flowBars } from '../src/components/home/HomeHistoryPanel'
import type { ActivityItem } from '../src/store/appStore'

const NOW = new Date(2026, 11, 28, 12, 0, 0).getTime()
const item = (daysAgo: number, amount: number, sign: '+' | '-', status: ActivityItem['status'] = 'confirmed'): ActivityItem =>
  ({ id: `${daysAgo}${sign}${amount}`, type: 'send', description: 'x', amount, sign, timestamp: new Date(NOW - daysAgo * 86_400_000), status } as ActivityItem)

test('the history chart counts confirmed money in and out for each day of the week', () => {
  const bars = flowBars([item(0, 10, '+'), item(0, 4, '-'), item(2, 7, '-'), item(1, 99, '+', 'pending'), item(1, 50, '-', 'failed'), item(9, 5, '+')], '7D', NOW)
  expect(bars.length).toBe(7)
  expect(bars[6]).toMatchObject({ in: 10, out: 4 })
  expect(bars[4]).toMatchObject({ in: 0, out: 7 })
  // Pending and failed payments are not history, and a payment older than the week is not in it.
  expect(bars[5]).toMatchObject({ in: 0, out: 0 })
  expect(bars.reduce((s, b) => s + b.in, 0)).toBe(10)
})

test('30 days and 6 months give six parts that hold everything in range', () => {
  const list = [item(0, 3, '+'), item(12, 8, '-'), item(100, 20, '+')]
  const month = flowBars(list, '30D', NOW)
  expect(month.length).toBe(6)
  expect(month.reduce((s, b) => s + b.in, 0)).toBe(3)
  expect(month.reduce((s, b) => s + b.out, 0)).toBe(8)
  const half = flowBars(list, '6M', NOW)
  expect(half.length).toBe(6)
  expect(half.reduce((s, b) => s + b.in, 0)).toBe(23)
  expect(flowBars([], '7D', NOW).every(b => b.in === 0 && b.out === 0)).toBe(true)
})
