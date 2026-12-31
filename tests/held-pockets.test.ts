import { expect, test } from 'bun:test'
import { readFiatPockets } from '../api/_proxim-balance'
import { heldLines, ngnHeld, proximRates, valueHeld, type Pocket } from '../src/lib/held-pockets'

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

test("held money is valued at Proxim's own rate, worked out from its pockets", () => {
  // your live account: ₦18,456.50 is $12.50 and $0.75 is $0.75
  const pockets: Pocket[] = [{ ...p('NGN', 18456.5, 'naira_only'), usdEquivalent: 12.5 }, { ...p('USD', 0.75, 'global', 'business'), usdEquivalent: 0.75 }, p('EUR', 5, 'global')]
  const r = proximRates(pockets)
  expect(r.NGN).toBeCloseTo(1476.52, 2)
  expect(r.USD).toBe(1)
  expect(r.EUR).toBeUndefined()
  // the total is then exactly Proxim's: $12.50 + $0.75
  expect(valueHeld({ NGN: 18456.5, USD: 0.75 }, { NGN: 1500, ...r }).usd).toBeCloseTo(13.25, 6)
  expect(proximRates([p('NGN', 0, 'naira_only'), { ...p('USD', 5, 'global'), usdEquivalent: 0 }])).toEqual({})
})

test("Proxim's real balance reply keeps each pocket's dollar value all the way to the rates", () => {
  // the shape of a live reply: a business USD account and the personal naira account
  const reply = [
    { currency: 'USD', available: 0.75, pending: 0, accountType: 'business', accountRail: 'global', usdEquivalent: 0.75, ngnEquivalent: 1108 },
    { currency: 'NGN', available: 18456.5, pending: 0, accountType: 'personal', accountRail: 'naira_only', usdEquivalent: 12.5, ngnEquivalent: 18457 },
  ]
  const pockets = readFiatPockets(reply)
  expect(pockets.map(x => x.usdEquivalent)).toEqual([0.75, 12.5])
  expect(valueHeld({ NGN: 18456.5, USD: 0.75 }, { NGN: 1470, ...proximRates(pockets) }).usd).toBeCloseTo(13.25, 6)
  expect(readFiatPockets([{ currency: 'EUR', available: 1, pending: 0 }])[0]).not.toHaveProperty('usdEquivalent')
})

import { cardFundingFromPockets } from '../src/lib/held-pockets'

test('a card can be paid from global accounts in dollars, euros and the rest, valued at Proxim\'s figure, but not from the dedicated naira account', () => {
  const f = cardFundingFromPockets([
    { currency: 'USD', available: 0.75, pending: 0, accountRail: 'global', usdEquivalent: 0.75 },
    { currency: 'EUR', available: 10, pending: 0, accountRail: 'global', usdEquivalent: 11.7 },
    { currency: 'NGN', available: 18456.5, pending: 0, accountRail: 'naira_only', usdEquivalent: 12.5 },
    { currency: 'GBP', available: 5, pending: 0, accountRail: 'global' },
    { currency: 'KES', available: 900, pending: 0, accountRail: 'global', usdEquivalent: 7 },
  ], { GBP: 0.8 })
  // EUR 11.70 + USD 0.75 + GBP 5 / 0.8 = 6.25; the naira account and Kenyan shillings are not card sources
  expect(f.usd).toBe(18.7)
  expect(f.parts.map(p => p.code)).toEqual(['EUR', 'GBP', 'USD'])
  // no figure and no rate: the pocket is left out, never guessed
  expect(cardFundingFromPockets([{ currency: 'AED', available: 40, pending: 0, accountRail: 'global' }], {}).usd).toBe(0)
})
