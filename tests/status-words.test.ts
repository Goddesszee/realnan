import { expect, test } from 'bun:test'
import { phaseOf as onramp } from '../api/_proxim-onramp'
import { phaseOf as offramp } from '../api/_proxim-offramp'

test('words that only contain a paid word are not treated as paid', () => {
  for (const s of ['unpaid', 'partially_paid', 'incomplete', 'not_paid']) {
    expect(onramp(s)).toBe('awaiting_payment')
    expect(offramp(s)).toBe('awaiting_deposit')
  }
})

test('real paid and failed words still map correctly', () => {
  expect(onramp('paid')).toBe('paid'); expect(onramp('completed')).toBe('paid'); expect(onramp('expired')).toBe('expired')
  expect(offramp('paid')).toBe('paid'); expect(offramp('completed')).toBe('paid'); expect(offramp('failed')).toBe('failed')
})
