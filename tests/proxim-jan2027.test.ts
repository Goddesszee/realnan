import { expect, test } from 'bun:test'
import { accountCurrencyOpen, accountUnavailableText, UNAVAILABLE_ACCOUNT_CURRENCIES } from '../src/lib/account-currencies'
import { corridorNotice, isFinalPayout, payoutPhase, phaseText, readCorridorStatus } from '../src/lib/proxim-payouts'
import { phaseOf } from '../api/_proxim-offramp'
import { buildAccounts } from '../src/components/cards/accounts-model'
import { isFinalPhase, phaseLabel } from '../src/lib/naira-ramp'

test('account availability follows Proxim: KES and GHS paused, MXN business only, USD individual only', () => {
  const was = UNAVAILABLE_ACCOUNT_CURRENCIES.splice(0, UNAVAILABLE_ACCOUNT_CURRENCIES.length, 'NGN', 'KES', 'GHS')
  try { availability() } finally { UNAVAILABLE_ACCOUNT_CURRENCIES.splice(0, UNAVAILABLE_ACCOUNT_CURRENCIES.length, ...was) }
})

function availability() {
  expect(accountCurrencyOpen('KES')).toBe(false); expect(accountCurrencyOpen('GHS', 'business')).toBe(false)
  expect(accountCurrencyOpen('MXN', 'personal')).toBe(false); expect(accountCurrencyOpen('MXN', 'business')).toBe(true)
  expect(accountCurrencyOpen('USD', 'business')).toBe(false); expect(accountCurrencyOpen('USD', 'personal')).toBe(true)
  for (const c of ['EUR', 'GBP', 'CAD', 'TZS', 'AED']) { expect(accountCurrencyOpen(c, 'personal')).toBe(true); expect(accountCurrencyOpen(c, 'business')).toBe(true) }
  // without an account kind only the pause list applies
  expect(accountCurrencyOpen('MXN')).toBe(true); expect(accountCurrencyOpen('USD')).toBe(true)
  expect(accountUnavailableText('USD', 'business')).toContain('individuals only')
  expect(accountUnavailableText('MXN', 'personal')).toContain('businesses only')
  expect(accountUnavailableText('KES', 'personal')).toContain('not available right now')
}

test('the partner corridor status is read only when it says plainly up or down', () => {
  const s = readCorridorStatus({ success: true, corridors: [{ currency: 'GBP', available: true }, { currency: 'AED', available: false, retryAfterSeconds: 600 }, { currency: 'EUR', status: 'paused', retry_after: 90 }, { currency: 'CAD', status: 'operational' }, { currency: 'MXN', foo: 1 }] })
  expect(s.GBP).toEqual({ available: true }); expect(s.AED).toEqual({ available: false, retryAfterSeconds: 600 })
  expect(s.EUR).toEqual({ available: false, retryAfterSeconds: 90 }); expect(s.CAD).toEqual({ available: true })
  expect(s.MXN).toBeUndefined()
  expect(readCorridorStatus({ USD: true, KES: { paused: true } })).toEqual({ USD: { available: true }, KES: { available: false } })
  expect(readCorridorStatus(null)).toEqual({}); expect(readCorridorStatus('nope')).toEqual({})
  expect(corridorNotice('AED', s.AED)).toContain('about 10 minutes'); expect(corridorNotice('GBP', s.GBP)).toBe(''); expect(corridorNotice('GBP', undefined)).toBe('')
  expect(corridorNotice('EUR', { available: false })).toContain('try again later')
})

test('a payment cancelled before processing is its own state, not a failure, and is final', () => {
  expect(payoutPhase({ status: 'cancelled_before_processing' })).toBe('cancelled')
  expect(payoutPhase({ status: 'failed' })).toBe('failed')
  expect(isFinalPayout('cancelled')).toBe(true)
  expect(phaseText.cancelled).toContain('did not leave your account')
  expect(phaseOf('cancelled_before_processing')).toBe('cancelled'); expect(phaseOf('failed')).toBe('failed'); expect(phaseOf('refunded')).toBe('refunded')
  expect(isFinalPhase('cancelled')).toBe(true); expect(phaseLabel('cancelled')).toContain('Contact support')
})

test('an account the bank is still reviewing shows no coordinates, even when some came back', () => {
  const pending = { currency: 'GBP', status: 'pending_identity_review', accountNumber: '12345678', sortCode: '20-00-00' } as never
  const active = { currency: 'EUR', status: 'active', iban: 'DE89370400440532013000', bankName: 'Partner Bank' } as never
  const out = buildAccounts(null, [pending, active])
  const gbp = out.find(a => a.code === 'GBP')!, eur = out.find(a => a.code === 'EUR')!
  expect(gbp.pending).toBe(true); expect(gbp.rows).toEqual([])
  expect(eur.pending).toBeUndefined(); expect(eur.rows.some(([k]) => /iban/i.test(k))).toBe(true)
})
