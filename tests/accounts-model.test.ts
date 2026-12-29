import { expect, test } from 'bun:test'
import { buildAccounts, offerCodes } from '../src/components/cards/accounts-model'

test('a pending account is marked, and never replaces an account that has details', () => {
  const out = buildAccounts(null, [
    { id: '1', currency: 'USD', status: 'pending' },
    { id: '2', currency: 'NGN', bankName: 'NUV', accountNumber: '1234567890', status: 'active' },
    { id: '3', currency: 'NGN', status: 'pending' },
  ])
  const usd = out.find(a => a.code === 'USD')
  expect(usd?.pending).toBe(true)
  expect(usd?.rows.some(([k]) => k === 'Account number')).toBe(false)
  const ngn = out.filter(a => a.code === 'NGN')
  expect(ngn).toHaveLength(1)
  expect(ngn[0].rows.find(([k]) => k === 'Account number')?.[1]).toBe('1234567890')
})

test('the dedicated naira account and the global NGN account are two accounts from two providers, and both are listed', () => {
  const out = buildAccounts(
    { virtualAccount: { bankName: 'Nombank MFB', accountNumber: '0011223344', accountName: 'Zara' } } as never,
    [{ id: '9', currency: 'NGN', bankName: 'NUV', accountNumber: '5566778899', status: 'active' }],
  )
  const dedicated = out.find(a => a.code === 'NGN')
  const full = out.find(a => a.code === 'NGN2')
  expect(dedicated?.rows.find(([k]) => k === 'Bank')?.[1]).toBe('Nombank MFB')
  expect(full?.rows.find(([k]) => k === 'Bank')?.[1]).toBe('NUV')
  expect(full?.rows.find(([k]) => k === 'Account number')?.[1]).toBe('5566778899')
  // with only the global account, it is the naira account under the usual NGN code
  const only = buildAccounts(null, [{ id: '9', currency: 'NGN', bankName: 'NUV', accountNumber: '5566778899', status: 'active' }])
  expect(only.map(a => a.code)).toEqual(['NGN'])
})

test('one naira account per person: the second kind of naira account is not offered once either exists, but an account already held stays', () => {
  const codes = ['NGN2', 'KES', 'USD']
  // nothing yet: both ways to a naira account are open to them
  expect(offerCodes(codes, {})).toEqual(['NGN2', 'KES', 'USD'])
  // the dedicated naira account (BVN or NIN), or the global one when it is the only one, are both listed as NGN: NGN2 is hidden
  expect(offerCodes(codes, { NGN: {} })).toEqual(['KES', 'USD'])
  // a person who already holds both keeps seeing both
  expect(offerCodes(codes, { NGN: {}, NGN2: {} })).toEqual(['NGN2', 'KES', 'USD'])
  // and the lists agree: the global NGN account alone is listed as NGN, never NGN2
  const only = buildAccounts(null, [{ id: '1', currency: 'NGN', accountNumber: '1234567890', status: 'active' }])
  expect(only.map(a => a.code)).toEqual(['NGN'])
})
