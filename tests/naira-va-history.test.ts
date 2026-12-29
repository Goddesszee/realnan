import { expect, test } from 'bun:test'
import { readNairaVaTransactions } from '../api/_proxim-balance'

test('naira account deposits with no direction word are read as deposits in naira', () => {
  const rows = readNairaVaTransactions({ transactions: [{ id: 'd1', amount: 1500, createdAt: '2026-12-22T20:42:00Z', status: 'completed', senderName: 'ZARA FATOLU' }] })
  expect(rows).toEqual([{ id: 'd1', code: 'NGN', at: '2026-12-22T20:42:00Z', kind: 'credit', amount: 1500, fee: 0, status: 'completed', note: 'Naira deposit', from: 'ZARA FATOLU' }])
})

test('a payout row is a debit, and rows with no date, no amount or another currency are dropped', () => {
  const rows = readNairaVaTransactions([
    { reference: 'p1', amountNgn: 2003, type: 'payout', date: '2026-12-22T20:40:00Z' },
    { id: 'x', amount: 5, createdAt: 'not a date' },
    { id: 'y', amount: 0, createdAt: '2026-12-22T20:40:00Z' },
    { id: 'z', amount: 10, currency: 'USD', createdAt: '2026-12-22T20:40:00Z' },
  ])
  expect(rows.length).toBe(1)
  expect(rows[0].kind).toBe('debit')
  expect(rows[0].note).toBe('Naira payout')
})

test('an unreadable reply gives nothing, never a guess', () => {
  expect(readNairaVaTransactions(null)).toEqual([])
  expect(readNairaVaTransactions({ transactions: 'oops' })).toEqual([])
})

test('a naira deposit already turned into USDC stays in History as naira, from its source amount', () => {
  const rows = readNairaVaTransactions({ transactions: [{ id: 'd9', currency: 'USDC', amountUsdc: 0.66, sourceCurrency: 'NGN', sourceAmount: 1000, createdAt: '2026-12-29T10:00:00Z', status: 'completed', type: 'deposit' }] })
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ code: 'NGN', kind: 'credit', amount: 1000 })
})
