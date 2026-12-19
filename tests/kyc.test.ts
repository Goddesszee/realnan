import { describe, expect, test } from 'bun:test'
import { adultBirthDate, cleanPhone, kycFreeUsdc, kycNeeded } from '../api/_kyc'

describe('identity check rules', () => {
  test('everyone needs the check by default; an allowance can let small payouts through', () => {
    delete process.env.RAMP_KYC_FREE_USDC
    expect(kycFreeUsdc()).toBe(0)
    expect(kycNeeded(0, 1)).toBe(true)
    process.env.RAMP_KYC_FREE_USDC = '200'
    expect(kycNeeded(0, 150)).toBe(false)
    expect(kycNeeded(0, 200)).toBe(false)
    expect(kycNeeded(0, 201)).toBe(true)
    expect(kycNeeded(150, 60)).toBe(true)
    delete process.env.RAMP_KYC_FREE_USDC
  })
  test('the allowance can be changed, or the check turned on for everyone', () => {
    process.env.RAMP_KYC_FREE_USDC = '0'
    expect(kycNeeded(0, 1)).toBe(true)
    process.env.RAMP_KYC_FREE_USDC = '1000000'
    expect(kycNeeded(0, 50_000)).toBe(false)
    delete process.env.RAMP_KYC_FREE_USDC
  })
  test('phone numbers are tidied into one form', () => {
    expect(cleanPhone('0803 123 4567')).toBe('+2348031234567')
    expect(cleanPhone('2348031234567')).toBe('+2348031234567')
    expect(cleanPhone('+234 803 123 4567')).toBe('+2348031234567')
    expect(cleanPhone('12345')).toBeNull()
  })
  test('date of birth must be real and 18 or over', () => {
    const now = new Date('2026-12-19T00:00:00Z')
    expect(adultBirthDate('1990-04-12', now)).toBe('1990-04-12')
    expect(adultBirthDate('2008-12-19', now)).toBe('2008-12-19')
    expect(adultBirthDate('2008-12-20', now)).toBeNull()
    expect(adultBirthDate('1990-02-31', now)).toBeNull()
    expect(adultBirthDate('12/04/1990', now)).toBeNull()
  })
})
