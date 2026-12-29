import { expect, test } from 'bun:test'
import { isSignInAgainMessage } from '../src/lib/session-lost'
import { DEVICE_CHANGED_MSG, SESSION_EXPIRED_MSG } from '../src/lib/circle-session'

test('every message that asks for a new sign-in brings up the reminder', () => {
  expect(isSignInAgainMessage(SESSION_EXPIRED_MSG)).toBe(true)
  expect(isSignInAgainMessage(DEVICE_CHANGED_MSG)).toBe(true)
  expect(isSignInAgainMessage('Please sign in again to continue. Your money is safe and nothing was sent.')).toBe(true)
})

test('other errors do not', () => {
  expect(isSignInAgainMessage('The payment did not go through.')).toBe(false)
  expect(isSignInAgainMessage(undefined)).toBe(false)
  expect(isSignInAgainMessage('')).toBe(false)
})
