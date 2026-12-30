import { describe, expect, test } from 'bun:test'
import { INBOUND_FEES, inboundFeeOf, isFeeAbsorbed, parseInboundFees } from '../src/lib/inbound-fees'
import { creditReasons } from '../src/lib/credit-reasons'
import { depositAlert } from '../api/_proxim-webhook'

describe('receiving-bank fees', () => {
  test("Proxim's table: EUR 5 flat, USD 2 flat, naira 0.20% with a 50 minimum", () => {
    expect(inboundFeeOf(INBOUND_FEES, 'EUR', 2)).toBe(5)
    expect(inboundFeeOf(INBOUND_FEES, 'USD', 100)).toBe(2)
    expect(inboundFeeOf(INBOUND_FEES, 'NGN', 10_000)).toBe(50)
    expect(inboundFeeOf(INBOUND_FEES, 'NGN', 100_000)).toBe(200)
    expect(inboundFeeOf(INBOUND_FEES, 'XXX', 100)).toBe(0)
  })
  test('the live table is read safely and gaps fall back to the built-in one', () => {
    const t = parseInboundFees({ EUR: { type: 'flat', flatAmount: 6, percentBps: 0, minFeeAmount: 6, minDepositAmount: 7, recommendedMinDeposit: 12, formatted: '€6.00 flat', warning: 'w' }, JUNK: 1, GBP: { type: 'flat' } })
    expect(t.EUR?.flatAmount).toBe(6)
    expect(t.GBP?.flatAmount).toBe(5)
    expect(t.JUNK).toBeUndefined()
    expect(parseInboundFees(null).USD?.flatAmount).toBe(2)
  })
  test('a deposit the bank fee swallowed is recognised', () => {
    expect(isFeeAbsorbed({ status: 'fee_absorbed' })).toBe(true)
    expect(isFeeAbsorbed({ netAmount: 0, grossAmount: 2 })).toBe(true)
    expect(isFeeAbsorbed({ amount: 10, grossAmount: 15, netAmount: 10 })).toBe(false)
    expect(isFeeAbsorbed({ amount: 10 })).toBe(false)
  })
  test('the alert says the deposit was not credited and why', () => {
    const a = depositAlert({ status: 'fee_absorbed', currency: 'EUR', amount: 0, grossAmount: 2, netAmount: 0, partnerFee: 5 }, 'personal')
    expect(a?.title).toContain('was not credited')
    expect(a?.body).toContain('receiving fee')
    expect(depositAlert({ currency: 'EUR', amount: 20, grossAmount: 25 }, 'personal')?.title).toContain('You received')
  })
})

describe('why money is not here', () => {
  const base = { held: [], pending: [], conversions: [], absorbed: [] }
  test('an absorbed deposit is named, with the fee and what to send next time', () => {
    const r = creditReasons({ ...base, absorbed: [{ code: 'EUR', gross: 2, fee: 5 }] })
    expect(r[0]?.tone).toBe('lost')
    expect(r[0]?.text).toContain('€5.00')
  })
  test('money under the $5 conversion minimum is explained, money over it is not', () => {
    expect(creditReasons({ ...base, held: [{ code: 'EUR', amount: 3, usd: 3.2 }] })[0]?.id).toBe('min:EUR')
    expect(creditReasons({ ...base, held: [{ code: 'EUR', amount: 20, usd: 21 }] })).toHaveLength(0)
  })
  test('a conversion in review waits, one that needs an answer asks for it', () => {
    const r = creditReasons({ ...base, conversions: [{ currency: 'EUR', inReview: true, actionNeeded: false }, { currency: 'GBP', inReview: true, actionNeeded: true, rfiDescription: 'Source of funds.' }] })
    expect(r.map(x => x.tone)).toEqual(['wait', 'act'])
    expect(r[1]?.text).toContain('Source of funds.')
  })
  test('nothing to explain gives nothing', () => { expect(creditReasons(base)).toEqual([]) })
})
