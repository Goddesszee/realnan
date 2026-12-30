import { expect, test } from 'bun:test'
import { heldLines, ngnHeld, valueHeld, type Pocket } from '../src/lib/held-pockets'

const p = (currency: string, available: number, accountRail?: string, accountType = 'personal', pending = 0): Pocket => ({ currency, available, pending, accountRail, accountType })

test('the dedicated naira account counts once, and a global naira account adds to it', () => {
  // the naira-rail pocket and nairaVaBalanceNgn are the same account
  expect(ngnHeld([p('NGN', 5000, 'naira_only')], 5000)).toBe(5000)
  // the pocket lags behind the account's own figure: the account's figure stands
  expect(ngnHeld([p('NGN', 4000, 'naira_va')], 5000)).toBe(5000)
  // a global naira account is a different account: it is added, not hidden behind the larger figure
  expect(ngnHeld([p('NGN', 100, 'global')], 500)).toBe(600)
  expect(ngnHeld([p('NGN', 100, 'global'), p('NGN', 5000, 'naira_only')], 5000)).toBe(5100)
  // a zero pocket never hides held naira, and no naira is no naira
  expect(ngnHeld([p('NGN', 0, 'global')], 4900)).toBe(4900)
  expect(ngnHeld([], undefined)).toBe(0)
})

test('each account that holds a currency is one line, with the naira account named', () => {
  const pockets = [p('NGN', 100, 'global'), p('USD', 20, 'global'), p('USD', 7, 'global', 'business', 3), p('EUR', 0, 'global')]
  expect(heldLines('NGN', pockets, 500).map(l => [l.label, l.amount])).toEqual([['Naira account', 500], ['Global naira account', 100]])
  expect(heldLines('USD', pockets).map(l => [l.label, l.amount, l.pending])).toEqual([['USD account', 20, 0], ['Business USD account', 7, 3]])
  expect(heldLines('EUR', pockets)).toEqual([])
  // the account's own figure replaces a lagging pocket instead of adding a second line
  expect(heldLines('NGN', [p('NGN', 400, 'naira_only')], 500).map(l => [l.label, l.amount])).toEqual([['Naira account', 500]])
})

test('a currency with no exchange rate is named, never silently dropped; naira falls back to Proxim\'s own rate', () => {
  const v = valueHeld({ USD: 10, EUR: 20, KES: 5000, NGN: 150_000 }, { USD: 1, EUR: 0.9 }, 1500)
  expect(v.usd).toBeCloseTo(10 + 20 / 0.9 + 100, 6)
  expect(v.unpriced).toEqual(['KES'])
  expect(valueHeld({ NGN: 1500 }, {}, undefined)).toEqual({ usd: 0, unpriced: ['NGN'] })
  expect(valueHeld({ NGN2: 3000 }, {}, 1500)).toEqual({ usd: 2, unpriced: [] })
  expect(valueHeld({ USD: 0 }, { USD: 1 })).toEqual({ usd: 0, unpriced: [] })
})
