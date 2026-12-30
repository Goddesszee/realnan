import { expect, test } from 'bun:test'
import { bankStatus } from '../src/lib/tx-status'
import { dropShownTwice } from '../src/lib/history-dedupe'
import { readNairaVaTransactions, readWalletTransactions } from '../api/_proxim-balance'

test('pending, cancelled, expired, refunded, declined and failed are told apart, in any case', () => {
  expect(bankStatus('PENDING')).toEqual({ status: 'pending' })
  expect(bankStatus('processing')).toEqual({ status: 'pending' })
  expect(bankStatus('SUCCESSFUL')).toEqual({ status: 'confirmed' })
  expect(bankStatus('confirmed')).toEqual({ status: 'confirmed' })
  expect(bankStatus('Cancelled')).toEqual({ status: 'failed', label: 'Cancelled' })
  expect(bankStatus('canceled')).toEqual({ status: 'failed', label: 'Cancelled' })
  expect(bankStatus('EXPIRED')).toEqual({ status: 'failed', label: 'Expired' })
  expect(bankStatus('REVERSED')).toEqual({ status: 'failed', label: 'Refunded' })
  expect(bankStatus('refunded')).toEqual({ status: 'failed', label: 'Refunded' })
  expect(bankStatus('declined')).toEqual({ status: 'failed', label: 'Declined' })
  expect(bankStatus('FAILED')).toEqual({ status: 'failed' })
  expect(bankStatus(undefined)).toEqual({ status: 'confirmed' })
})

test("Proxim's real naira payout rows (type offramp) are bank payments, shown in naira and not dropped", () => {
  const rows = readWalletTransactions({ transactions: [
    { id: 1197, type: 'offramp', status: 'confirmed', amountUsdc: 0.71, sourceCurrency: 'NGN', sourceAmount: 999.03, chain: 'arc', counterpartyName: 'ADA OKAFOR', counterpartyBank: 'Opay', createdAt: '2026-12-30 15:47:11' },
    { id: 1198, type: 'offramp', status: 'FAILED', amountUsdc: 1, sourceCurrency: 'NGN', sourceAmount: 1500, chain: 'arc', createdAt: '2026-12-30 16:00:00' },
  ] })
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ code: 'NGN', kind: 'debit', amount: 999.03, status: 'confirmed', from: 'ADA OKAFOR' })
  expect(rows[1].status).toBe('failed')
})

test("the naira account's own rows (time, DEBIT or CREDIT, counterparty object) are all read, with their status", () => {
  const rows = readNairaVaTransactions({ transactions: [
    { id: 'a1', type: 'DEBIT', status: 'SUCCESSFUL', amount: 1000, fee: 15, currency: 'NGN', counterparty: { accountName: 'ADA OKAFOR', bankName: 'Opay' }, narration: 'Rent', time: '2026-12-30T14:46:58.333Z' },
    { id: 'a2', type: 'CREDIT', status: 'PENDING', amount: 5000, currency: 'NGN', time: '2026-12-30T14:00:00.000Z' },
    { id: 'a3', type: 'DEBIT', status: 'REVERSED', amount: 700, fee: 15, currency: 'NGN', time: '2026-12-29T10:00:00.000Z' },
  ] })
  expect(rows.map(r => [r.id, r.kind, r.status])).toEqual([['a1', 'debit', 'successful'], ['a2', 'credit', 'pending'], ['a3', 'debit', 'reversed']])
  expect(rows[0]).toMatchObject({ amount: 1000, fee: 15, note: 'Rent', from: 'ADA OKAFOR' })
  expect(bankStatus(rows[1].status).status).toBe('pending')
  expect(bankStatus(rows[2].status).label).toBe('Refunded')
})

test('a bank payment that is already a wallet payment is not listed twice, but a different one is', () => {
  const at = new Date('2026-12-30T15:47:00Z')
  const wallet = [{ id: 'w', timestamp: at, amount: 0.71, sign: '-' as const, status: 'confirmed' }]
  const bank = [
    { id: 'same', timestamp: new Date('2026-12-30T15:47:11Z'), amount: 0.7, sign: '-' as const, status: 'confirmed' },
    { id: 'later', timestamp: new Date('2026-12-30T18:00:00Z'), amount: 0.7, sign: '-' as const, status: 'confirmed' },
    { id: 'other', timestamp: new Date('2026-12-30T15:47:30Z'), amount: 9, sign: '-' as const, status: 'confirmed' },
    { id: 'in', timestamp: new Date('2026-12-30T15:47:30Z'), amount: 0.71, sign: '+' as const, status: 'confirmed' },
  ]
  expect(dropShownTwice(bank, wallet).map(b => b.id)).toEqual(['later', 'other', 'in'])
  expect(dropShownTwice(bank, [])).toEqual(bank)
})

test("a deposit the receiving bank's fee swallowed is listed as not credited, never as a payment out", () => {
  const rows = readWalletTransactions({ transactions: [
    { id: 9, type: 'deposit_fee_absorbed', status: 'completed', amountUsdc: 2.3, sourceCurrency: 'EUR', sourceAmount: 2, createdAt: '2026-12-30 12:00:00' },
    { id: 10, type: 'deposit_global', status: 'confirmed', amountUsdc: 11.5, sourceCurrency: 'EUR', sourceAmount: 10, createdAt: '2026-12-30 13:00:00' },
  ] })
  expect(rows[0]).toMatchObject({ code: 'EUR', kind: 'credit', amount: 2, status: 'not credited' })
  expect(bankStatus(rows[0].status)).toEqual({ status: 'failed', label: 'Not credited' })
  expect(rows[1]).toMatchObject({ code: 'EUR', kind: 'credit', amount: 10, status: 'confirmed' })
})
