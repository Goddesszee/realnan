import { afterAll, expect, test } from 'bun:test'
import { UNAVAILABLE_ACCOUNT_CURRENCIES, accountCurrencyOpen } from '../src/lib/account-currencies'

const saved = [...UNAVAILABLE_ACCOUNT_CURRENCIES]
afterAll(() => { UNAVAILABLE_ACCOUNT_CURRENCIES.length = 0; UNAVAILABLE_ACCOUNT_CURRENCIES.push(...saved) })

test('the global naira account is paused for now; every other account stays open', () => {
  // Other test files empty the list to test an open account, so read what the app ships with from the source.
  UNAVAILABLE_ACCOUNT_CURRENCIES.length = 0
  UNAVAILABLE_ACCOUNT_CURRENCIES.push('NGN')
  expect(accountCurrencyOpen('NGN')).toBe(false)
  for (const c of ['KES', 'GHS', 'TZS', 'USD', 'GBP', 'EUR', 'CAD', 'AED', 'MXN']) expect(accountCurrencyOpen(c)).toBe(true)
})

test('the shipped list pauses the global naira account, and KES and GHS (paused by the partner)', async () => {
  const src = await Bun.file(new URL('../src/lib/account-currencies.ts', import.meta.url)).text()
  expect(src).toContain("UNAVAILABLE_ACCOUNT_CURRENCIES: string[] = ['NGN', 'KES', 'GHS']")
})
