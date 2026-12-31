import { expect, test } from 'bun:test'
import { pressKey } from '../src/components/pages/RequestMoneyFlow'

const type = (keys: string) => [...keys].reduce((v, k) => pressKey(v, k === 'b' ? 'back' : k), '')

test('the number pad builds an amount with at most two decimals', () => {
  expect(type('50')).toBe('50')
  expect(type('12.345')).toBe('12.34')
  expect(type('.5')).toBe('0.5')
  expect(type('1.2.3')).toBe('1.23')
  expect(type('007')).toBe('7')
  expect(type('123b')).toBe('12')
  expect(type('b')).toBe('')
})

test('the amount stops at ten digits', () => {
  expect(type('123456789012')).toBe('1234567890')
})
