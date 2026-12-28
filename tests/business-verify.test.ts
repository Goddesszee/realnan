import { expect, test } from 'bun:test'
import { readBusinessCheck } from '../src/hooks/useBusinessVerified'

test('a business is held back until its company check is approved', () => {
  expect(readBusinessCheck({ kyc: { status: 'none' } })).toBe('unverified')
  expect(readBusinessCheck({})).toBe('unverified')
  expect(readBusinessCheck({ kyc: { status: 'rejected' } })).toBe('unverified')
  expect(readBusinessCheck({ kyc: { status: 'pending_review' } })).toBe('pending')
  expect(readBusinessCheck({ kyc: { status: 'submitted' } })).toBe('pending')
  expect(readBusinessCheck({ kyc: { status: 'approved' } })).toBe('verified')
})

test('a business that already has a bank account counts as verified', () => {
  expect(readBusinessCheck({ kyc: { status: 'none' }, accounts: [{ currency: 'USD' }] })).toBe('verified')
})
