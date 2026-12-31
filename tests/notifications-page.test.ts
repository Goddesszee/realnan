import { expect, test } from 'bun:test'
import { stamp, tabOf } from '../src/components/pages/NotificationsPage'

test('each notification sits under the right tab', () => {
  expect(tabOf({ type: 'payment' })).toBe('transactions')
  expect(tabOf({ type: 'invoice_paid' })).toBe('transactions')
  expect(tabOf({ type: 'invoice_claimed' })).toBe('transactions')
  expect(tabOf({ type: 'support_reply' })).toBe('services')
  expect(tabOf({ type: 'support' })).toBe('services')
  expect(tabOf({ type: 'system' })).toBe('activities')
})

test('the time reads Today, Yesterday, or the date, with seconds', () => {
  const now = new Date(2026, 11, 31, 19, 0, 0)
  expect(stamp(new Date(2026, 11, 31, 18, 39, 24).toISOString(), now)).toBe('Today 18:39:24')
  expect(stamp(new Date(2026, 11, 30, 9, 5, 10).toISOString(), now)).toBe('Yesterday 09:05:10')
  expect(stamp(new Date(2026, 11, 20, 14, 2, 31).toISOString(), now)).toMatch(/^Dec 20, 14:02:31$/)
  expect(stamp(new Date(2025, 11, 20, 14, 2, 31).toISOString(), now)).toContain('2025')
  expect(stamp('not a date', now)).toBe('')
})
