import { describe, expect, test } from 'bun:test'
import { describeShape, isFinalPayout, normalizeCorridors, parseQuote, payoutPhase, payoutReference } from '../src/lib/proxim-payouts'

test('reads a list of currencies with their rails and required fields', () => {
  const out = normalizeCorridors({ success: true, corridors: [
    { currency: 'GBP', rails: [{ railKey: 'gbp_fps', name: 'Faster Payments', requiredFields: ['account_holder_name', 'sort_code', 'account_number'] }] },
    { currency: 'KES', rails: [{ railKey: 'kes_mpesa', requiredFields: [{ key: 'phone_number', label: 'M-Pesa number' }] }] },
  ] })
  expect(out.map(c => c.code)).toEqual(['GBP', 'KES'])
  expect(out[0].rails[0].fields.map(f => f.key)).toEqual(['account_holder_name', 'sort_code', 'account_number'])
  expect(out[0].rails[0].fields[1].label).toBe('Sort code')
  expect(out[1].rails[0].fields[0].label).toBe('M-Pesa number')
})

test('also accepts one flat row per rail and snake_case names, and groups them by currency', () => {
  const out = normalizeCorridors({ rails: [
    { target_currency: 'eur', rail_key: 'eur_sepa', required_fields: [{ name: 'iban' }] },
    { target_currency: 'EUR', rail_key: 'eur_swift', required_fields: [{ name: 'swift_code' }, { name: 'iban' }] },
  ] })
  expect(out).toHaveLength(1)
  expect(out[0].rails.map(r => r.railKey)).toEqual(['eur_sepa', 'eur_swift'])
})

test('accepts a map keyed by currency, drops fields the app sends itself, and ignores junk', () => {
  const out = normalizeCorridors({ currencies: { USD: { rails: [{ key: 'usd_ach', fields: { amount: 'number', routing_number: 'text', account_number: { label: 'Account number' } } }] }, '??': {} } })
  expect(out).toHaveLength(1)
  expect(out[0].rails[0].fields.map(f => f.key)).toEqual(['routing_number', 'account_number'])
  expect(normalizeCorridors(null)).toEqual([])
  expect(normalizeCorridors({ corridors: 'x' })).toEqual([])
})

test('reads a quote, a reference and the payout phase', () => {
  expect(parseQuote({ success: true, quote: { quoteId: 'q1', transferAmountUsd: 66.98, transferFeeUsd: 7.37, totalDebitUsd: 74.35, effectiveRate: 0.6725 } })).toMatchObject({ totalDebitUsd: 74.35, transferFeeUsd: 7.37 })
  expect(parseQuote({ quote: {} })).toBeNull()
  expect(payoutReference({ success: true, payout: { reference: 'pay_123' } })).toBe('pay_123')
  expect(payoutReference({ reference: 'pay_9' })).toBe('pay_9')
  expect(payoutPhase({ status: 'funding_in_transit' })).toBe('sending')
  expect(payoutPhase({ status: 'dispatched' })).toBe('on_the_way')
  expect(payoutPhase({ status: 'completed' })).toBe('done')
  expect(payoutPhase({ payout: { status: 'refunded' } })).toBe('refunded')
  expect(isFinalPayout('on_the_way')).toBe(false)
  expect(isFinalPayout('failed')).toBe(true)
})

describe('corridors in unusual shapes', () => {
  test('rails keyed by their rail key, under a currency map', () => {
    const l = normalizeCorridors({ success: true, corridors: { GBP: { rails: { gbp_fps: { name: 'Faster Payments', requiredFields: ['accountNumber', 'sortCode'] } } }, EUR: { rails: { eur_sepa: { requiredFields: ['iban'] } } } } })
    expect(l.map(c => c.code)).toEqual(['EUR', 'GBP'])
    expect(l.find(c => c.code === 'GBP')?.rails[0]?.railKey).toBe('gbp_fps')
  })
  test('a flat list of rails with no currency field takes the currency from the rail key', () => {
    const l = normalizeCorridors({ success: true, data: { rails: [{ railKey: 'kes_mpesa', requiredFields: ['phone'] }, { railKey: 'usd_ach', requiredFields: ['accountNumber'] }] } })
    expect(l.map(c => c.code)).toEqual(['KES', 'USD'])
  })
  test('describes a reply without leaking values', () => {
    expect(describeShape({ success: true, secret: 'x', list: [1, 2] })).toBe('{success:boolean,secret:string,list:array(2)}')
  })
})
