import { expect, test } from 'bun:test'
import { compute, keypadNumber, tidy } from '../src/components/ui/AmountKeypad'

test('the keypad calculator adds, subtracts, multiplies and divides', () => {
  expect(compute(12.5, '+', 7.5)).toBe(20)
  expect(compute(100, '−', 30)).toBe(70)
  expect(compute(12, '×', 2.5)).toBe(30)
  expect(compute(10, '÷', 4)).toBe(2.5)
})

test('a result is a clean amount: six decimals at most, never negative, never from dividing by zero', () => {
  expect(tidy(compute(1, '÷', 3))).toBe('0.333333')
  expect(tidy(compute(5, '−', 9))).toBe('')
  expect(tidy(compute(5, '÷', 0))).toBe('')
  expect(tidy(20)).toBe('20')
  expect(tidy(0.1 + 0.2)).toBe('0.3')
})

test('an empty or broken value reads as zero', () => {
  expect(keypadNumber('')).toBe(0)
  expect(keypadNumber('0.')).toBe(0)
  expect(keypadNumber('12.5')).toBe(12.5)
})
