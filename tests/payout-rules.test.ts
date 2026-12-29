import { expect, test } from 'bun:test'
import { amountRuleError, recipientRuleError, railNotForBusiness, WHOLE_UNIT_CURRENCIES } from '../src/lib/payout-rules'

test('KES and TZS payouts must be whole shillings; other currencies may have cents', () => {
  expect(WHOLE_UNIT_CURRENCIES).toEqual(['KES', 'TZS'])
  expect(amountRuleError('KES', 'kes_momo', 1500)).toBe('')
  expect(amountRuleError('kes', 'kes_momo', 1500.5)).toContain('whole shillings')
  expect(amountRuleError('TZS', 'tzs_momo', 2500.01)).toContain('whole shillings')
  expect(amountRuleError('GBP', 'gbp_fps', 50.25)).toBe('')
  expect(amountRuleError('KES', 'kes_momo', 0)).toBe('')
})

test('Zelle is $1 to $100,000 and Alipay starts at 0.01 CNY', () => {
  expect(amountRuleError('USD', 'usd_zelle', 0.5)).toContain('$1')
  expect(amountRuleError('USD', 'usd_zelle', 1)).toBe('')
  expect(amountRuleError('USD', 'usd_zelle', 100_000)).toBe('')
  expect(amountRuleError('USD', 'usd_zelle', 100_000.01)).toContain('100,000')
  expect(amountRuleError('USD', 'usd_ach', 0.5)).toBe('')
  expect(amountRuleError('CNY', 'cny_alipay', 0.005)).toContain('CNY 0.01')
  expect(amountRuleError('CNY', 'cny_alipay', 0.01)).toBe('')
})

test('recipient formats: Zelle email or +1 phone, Alipay +861 phone and ID type N or P; empty fields are left to Proxim', () => {
  expect(recipientRuleError('usd_zelle', { wallet_identifier_type: 'email', wallet_identifier: 'jane@example.com' })).toBe('')
  expect(recipientRuleError('usd_zelle', { wallet_identifier_type: 'email', wallet_identifier: 'jane' })).toContain('email')
  expect(recipientRuleError('usd_zelle', { wallet_identifier_type: 'phone', wallet_identifier: '+12025550123' })).toBe('')
  expect(recipientRuleError('usd_zelle', { wallet_identifier_type: 'phone', wallet_identifier: '2025550123' })).toContain('+1')
  expect(recipientRuleError('usd_zelle', {})).toBe('')
  expect(recipientRuleError('cny_alipay', { phone_number: '+8613812345678', id_type: 'N', id_number: '1' })).toBe('')
  expect(recipientRuleError('cny_alipay', { phone_number: '+8613812', id_type: 'N' })).toContain('+861')
  expect(recipientRuleError('cny_alipay', { phone_number: '+8613812345678', id_type: 'X' })).toContain('N (national ID) or P')
  expect(recipientRuleError('gbp_fps', { sort_code: 'x' })).toBe('')
})

test('Alipay is for individuals only', () => {
  expect(railNotForBusiness('cny_alipay')).toBe(true)
  expect(railNotForBusiness('usd_zelle')).toBe(false)
})
