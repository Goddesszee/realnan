import { afterEach, expect, test } from 'bun:test'
import { monthlyFeeMicro, monthlyPrices, proximMonthlyUsd } from '../api/_acct-prices'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

test('the monthly price is Proxim\'s charge for the currency plus $0.50, rounded up to the cent', async () => {
  // Proxim's schedule may be unreachable here: the last published rates are used
  expect((await monthlyFeeMicro('USD')).micro).toBe(2_500_000)
  expect((await monthlyFeeMicro('USD')).proximMicro).toBe(2_000_000)
  // a currency Proxim lists with its own dollar figure uses that figure
  expect((await monthlyFeeMicro('GBP')).micro).toBe(3_050_000)
  expect((await monthlyFeeMicro('AED')).micro).toBe(3_220_000)
  expect(await proximMonthlyUsd('CAD')).toBeCloseTo(1.45, 2)
})

test('every currency that can be opened has a price, one that Proxim does not list gets the standard rate', async () => {
  const p = await monthlyPrices(['USD', 'KES', 'TZS', 'MXN'])
  expect(Object.keys(p)).toEqual(['USD', 'KES', 'TZS', 'MXN'])
  expect(p.KES.usd).toBe(2.5)
  for (const v of Object.values(p)) { expect(v.usd).toBeGreaterThan(v.proximUsd); expect(Math.round((v.usd - v.proximUsd) * 100) / 100).toBeGreaterThanOrEqual(0.5) }
})
