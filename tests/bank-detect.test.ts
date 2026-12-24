import { expect, test } from 'bun:test'
import { accountFromText, banksByPopularity } from '../src/lib/bank-detect'

test('the account number is found in whatever was copied, and only when it is unambiguous', () => {
  expect(accountFromText('0123456789')).toBe('0123456789')
  expect(accountFromText('0123 456 789')).toBe('0123456789')
  expect(accountFromText('Ada Okafor, 0123456789 (GTBank)')).toBe('0123456789')
  expect(accountFromText('0123456789 and 9876543210')).toBe('')
  expect(accountFromText('call 08012345678')).toBe('')
  expect(accountFromText('hello')).toBe('')
})

test('the most used banks are tried first, the rest keep their order', () => {
  const names = ['Aaa Bank', 'Zenith Bank', 'OPay Digital', 'Zzz Bank', 'Kuda MFB'].map((name, i) => ({ name, code: String(i) }))
  expect(banksByPopularity(names).map(b => b.name)).toEqual(['OPay Digital', 'Kuda MFB', 'Zenith Bank', 'Aaa Bank', 'Zzz Bank'])
})
