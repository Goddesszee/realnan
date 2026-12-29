import { expect, test } from 'bun:test'
import { FEE_KINDS } from '../api/_fee-ledger'
import { ALL_KINDS, FEE_CATEGORIES } from '../src/components/pages/admin-fees/categories'

test('every fee the server counts shows on the admin page, on exactly one line', () => {
  const shown = FEE_CATEGORIES.flatMap(c => c.kinds)
  expect([...new Set(shown)].sort()).toEqual([...FEE_KINDS].sort())
  expect(shown.length).toBe(new Set(shown).size)
  expect([...ALL_KINDS].sort()).toEqual([...FEE_KINDS].sort())
})

test('cards, account opening, monthly account fees, deposits and payouts are separate lines', () => {
  const line = (kind: string) => FEE_CATEGORIES.find(c => c.kinds.includes(kind))?.id
  const ids = ['card', 'acct_open', 'acct_monthly', 'naira_deposit', 'naira_markup', 'naira_first'].map(line)
  expect(new Set(ids).size).toBe(6)
})
