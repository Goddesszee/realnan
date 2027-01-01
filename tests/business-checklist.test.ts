import { expect, test } from 'bun:test'
import { buildChecklist, checklistProgress } from '../src/lib/business-checklist'

const base = { canHaveWallet: true, hasWallet: false, check: 'unverified' as const, hasBankAccount: false, hasReceived: false }

test('a new business has only its PIN done', () => {
  const items = buildChecklist(base)
  expect(items.filter(i => i.done).map(i => i.id)).toEqual(['pin'])
  expect(checklistProgress(items)).toBe(20)
})

test('the wallet step is left out for a sign-in that cannot have a wallet', () => {
  expect(buildChecklist({ ...base, canHaveWallet: false }).some(i => i.id === 'wallet')).toBe(false)
})

test('an approved company with a wallet, a bank account and a payment is 100%', () => {
  const items = buildChecklist({ canHaveWallet: true, hasWallet: true, check: 'verified', hasBankAccount: true, hasReceived: true })
  expect(items.every(i => i.done)).toBe(true)
  expect(checklistProgress(items)).toBe(100)
})

test('a company still being checked is not done and says so', () => {
  const v = buildChecklist({ ...base, check: 'pending' }).find(i => i.id === 'verify')
  expect(v?.done).toBe(false)
  expect(v?.sub).toContain('checking')
})

test('the first payment step points at invoices until the business is paid', () => {
  expect(buildChecklist(base).find(i => i.id === 'first-payment')?.view).toBe('invoices')
  expect(buildChecklist({ ...base, hasReceived: true }).find(i => i.id === 'first-payment')?.view).toBeUndefined()
})
