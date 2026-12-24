import { expect, test } from 'bun:test'
import { accountFromText, banksByPopularity } from '../src/lib/bank-detect'

test('the account number is found in whatever was copied, and only when it is unambiguous', () => {
  expect(accountFromText('0123456789')).toBe('0123456789')
  expect(accountFromText('0123 456 789')).toBe('0123456789')
  expect(accountFromText('Ada Okafor, 0123456789 (GTBank)')).toBe('0123456789')
  expect(accountFromText('0123456789 and 9876543210')).toBe('')
  expect(accountFromText('call 08012345678')).toBe('')
  // A phone number is an account number only when asked for (OPay and PalmPay use it without the leading 0).
  expect(accountFromText('08012345678', true)).toBe('8012345678')
  expect(accountFromText('+234 801 234 5678', true)).toBe('8012345678')
  expect(accountFromText('0123456789 and 9876543210', true)).toBe('')
  expect(accountFromText('hello')).toBe('')
})

test('the most used banks are tried first, the rest keep their order', () => {
  const names = ['Aaa Bank', 'Zenith Bank', 'OPay Digital', 'Zzz Bank', 'Kuda MFB'].map((name, i) => ({ name, code: String(i) }))
  expect(banksByPopularity(names).map(b => b.name)).toEqual(['OPay Digital', 'Kuda MFB', 'Zenith Bank', 'Aaa Bank', 'Zzz Bank'])
})
