import { expect, test } from 'bun:test'
import { buildAccounts } from '../src/components/cards/accounts-model'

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

test('the dedicated naira account is kept over a global NGN account', () => {
  const out = buildAccounts(
    { virtualAccount: { bankName: 'Nombank MFB', accountNumber: '0011223344', accountName: 'Zara' } } as never,
    [{ id: '9', currency: 'NGN', bankName: 'NUV', accountNumber: '5566778899', status: 'active' }],
  )
  const ngn = out.filter(a => a.code === 'NGN')
  expect(ngn).toHaveLength(1)
  expect(ngn[0].rows.find(([k]) => k === 'Bank')?.[1]).toBe('Nombank MFB')
})
