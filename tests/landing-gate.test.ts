import { expect, test } from 'bun:test'
import { hasSavedAccount, viewAfterLanding } from '../src/lib/landing-gate'

test('only a person with a saved account skips the landing page; logging out clears it', () => {
  expect(hasSavedAccount({ uid: 'u_1' })).toBe(true)
  expect(hasSavedAccount(null)).toBe(false)
  expect(hasSavedAccount({})).toBe(false)
})

test('after the landing page is skipped the person opens where they were, never back on a sign-in page', () => {
  expect(viewAfterLanding('cards')).toBe('cards')
  expect(viewAfterLanding('')).toBe('home')
  expect(viewAfterLanding(null)).toBe('home')
  expect(viewAfterLanding('landing')).toBe('home')
  expect(viewAfterLanding('login')).toBe('home')
  expect(viewAfterLanding('admin')).toBe('home')
})
