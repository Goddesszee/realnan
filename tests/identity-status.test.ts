import { describe, expect, test } from 'bun:test'
import { isApprovedStatus, needsIdentity, readIdentity } from '../src/lib/identity-status'

describe('reading the identity check', () => {
  test('approved words count, and so does any opened account', () => {
    for (const s of ['approved', 'verified', 'active', 'completed', 'APPROVED']) expect(readIdentity({ kyc: { status: s } })).toBe('verified')
    expect(readIdentity({ kyc: { status: 'none' }, accounts: [{}] })).toBe('verified')
  })

  test('words that only contain an approved word do not count as verified', () => {
    for (const s of ['unverified', 'not_verified', 'not approved', 'inactive', 'unapproved']) {
      expect(isApprovedStatus(s)).toBe(false)
      expect(readIdentity({ kyc: { status: s } })).toBe('none')
    }
  })

  test('a lookup that failed is unknown, never "not verified"', () => {
    expect(readIdentity({ kyc: { status: 'none' }, kycUnavailable: true })).toBe('unknown')
    expect(readIdentity(null)).toBe('unknown')
    expect(readIdentity(undefined)).toBe('unknown')
  })

  test('an account or approval still wins when the lookup blipped', () => {
    expect(readIdentity({ kyc: { status: 'approved' }, kycUnavailable: true })).toBe('verified')
    expect(readIdentity({ kycUnavailable: true, accounts: [{}] })).toBe('verified')
  })

  test('a check under review is pending; nothing sent, or a refusal, is none', () => {
    for (const s of ['pending', 'in_review', 'submitted', 'in progress']) expect(readIdentity({ kyc: { status: s } })).toBe('pending')
    for (const s of ['none', '', 'rejected', 'declined']) expect(readIdentity({ kyc: { status: s } })).toBe('none')
    expect(readIdentity({})).toBe('none')
  })
})

describe('when an error really means the person must verify', () => {
  test("the partner's own codes and sentence do", () => {
    expect(needsIdentity({ code: 'kyc_required' })).toBe(true)
    expect(needsIdentity({ code: 'user_kyc_required', message: 'x' })).toBe(true)
    expect(needsIdentity({ code: 'compliance_hold' })).toBe(true)
    expect(needsIdentity({ code: 'not_verified' })).toBe(true)
    expect(needsIdentity({ message: 'Identity verification is needed first.' })).toBe(true)
  })

  test('other text that merely mentions verifying does not', () => {
    expect(needsIdentity({ code: 'wrong_pin', message: 'We could not verify your PIN. Try again.' })).toBe(false)
    expect(needsIdentity({ code: 'bad_request', message: 'Check the account details you entered and verify the name.' })).toBe(false)
    expect(needsIdentity({ message: 'Your verified balance is too low.' })).toBe(false)
    expect(needsIdentity(null)).toBe(false)
  })
})
