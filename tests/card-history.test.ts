import { expect, test } from 'bun:test'
import { readCardTransactions } from '../api/_proxim-balance'
import { settleCardTopup } from '../api/_proxim-card-events'
import { txStatus } from '../src/components/cards/CardSheets'

// The real shape of Proxim's card transaction (bank ledger): amounts in cents, `created` in ms.
const purchase = { _id: 'tx1', amount: 100, currency: 'USD', unique_reference: 'r1', status: 'successful', sub_status: 'successful', type: 'outflow', payment_type: 'card-debit', narration: 'Reversible test payment to GOOGLE', recipient: { name: 'GOOGLE *TEMPORARY HOLD' }, meta: { debit_amount: 0, debit_currency: 'USD' }, created: 1798316710564 }

test("Proxim's card ledger rows are read: dollars from cents, the merchant and the date", () => {
  const [t] = readCardTransactions({ success: true, transactions: [purchase] })
  expect(t).toMatchObject({ id: 'tx1', merchant: 'GOOGLE *TEMPORARY HOLD', amountUsd: 1, status: 'completed', kind: 'purchase', sign: '-' })
  expect(t.createdAt).toBe(new Date(1798316710564).toISOString())
})

test('pending, declined (with the reason), reversed and refunded card payments say so', () => {
  const rows = readCardTransactions({ transactions: [
    { ...purchase, _id: 'p', status: 'pending', sub_status: 'authorised', created: 1798316710000 },
    { ...purchase, _id: 'd', status: 'failed', sub_status: 'declined', status_reason: 'Insufficient funds on the card', created: 1798316711000 },
    { ...purchase, _id: 'v', status: 'reversed', created: 1798316712000 },
    { ...purchase, _id: 'r', type: 'inflow', payment_type: 'card-credit', narration: 'Refund from GOOGLE', status: 'successful', created: 1798316713000 },
  ] })
  const by = Object.fromEntries(rows.map(r => [r.id, r]))
  expect(by.p.status).toBe('pending')
  expect(by.d).toMatchObject({ status: 'declined', reason: 'Insufficient funds on the card' })
  expect(by.v.status).toBe('reversed')
  expect(by.r).toMatchObject({ kind: 'refund', sign: '+', status: 'completed' })
  expect(rows.map(r => r.id)).toEqual(['r', 'v', 'd', 'p'])
})

test('a payment in another currency keeps its own currency, and the simple shape is read too', () => {
  const [fx] = readCardTransactions({ transactions: [{ ...purchase, _id: 'fx', currency: 'EUR', amount: 1050 }] })
  expect(fx).toMatchObject({ currency: 'EUR', amount: 10.5 })
  expect(fx.amountUsd).toBeUndefined()
  const [simple] = readCardTransactions([{ id: 's', merchant: 'Shop', amountUsd: 7.5, status: 'completed', createdAt: '2026-12-30T10:00:00Z' }])
  expect(simple).toMatchObject({ id: 's', merchant: 'Shop', amountUsd: 7.5, kind: 'purchase' })
  expect(readCardTransactions({ transactions: [{ _id: 'x', amount: 5 }] })).toEqual([])
  expect(readCardTransactions(null)).toEqual([])
})

test('the card screen words: Completed, Pending, Declined, Failed, Reversed, Refunded, Cancelled', () => {
  expect(txStatus('completed').text).toBe('Completed')
  expect(txStatus('PENDING').text).toBe('Pending')
  expect(txStatus('declined').text).toBe('Declined')
  expect(txStatus('failed').text).toBe('Failed')
  expect(txStatus('reversed').text).toBe('Reversed')
  expect(txStatus('refunded').text).toBe('Refunded')
  expect(txStatus('cancelled').text).toBe('Cancelled')
})

test('"card.topup.completed" turns the pending top-up of that amount into a done one, and only that one', async () => {
  const key = 'cardlog:-5:card1'
  let list = [
    JSON.stringify({ id: 'topup_b', type: 'topup', amountUsd: 20, at: '2026-12-30T12:00:00Z', status: 'pending' }),
    JSON.stringify({ id: 'topup_a', type: 'topup', amountUsd: 10, at: '2026-12-30T10:00:00Z', status: 'pending' }),
    JSON.stringify({ id: 'issue', type: 'issue', amountUsd: 5, at: '2026-12-29T10:00:00Z' }),
  ]
  const kv = { lrange: async () => list, del: async () => { list = []; return 1 }, rpush: async (_k: string, ...v: string[]) => { list = [...list, ...v]; return list.length } }
  expect(key).toContain('card1')
  expect(await settleCardTopup(kv as never, -5, 'card1', 10)).toBe(true)
  const after = list.map(r => JSON.parse(r))
  expect(after.map(e => [e.id, e.status])).toEqual([['topup_b', 'pending'], ['topup_a', undefined], ['issue', undefined]])
  expect(await settleCardTopup(kv as never, -5, 'card1', 99)).toBe(false)
})

import { cardLoadEntries } from '../api/_proxim-balance'

test('earlier top-ups and the card being made are read from Proxim history, once, and not twice when Nαn already logged them', () => {
  const raw = { transactions: [
    { id: 1090, type: 'card_load', status: 'confirmed', amountUsdc: 2.25, narration: 'Topped up card: A B', createdAt: '2026-12-24 13:18:29' },
    { id: 1081, type: 'card_load', status: 'confirmed', amountUsdc: 2.25, narration: 'Topped up card: A B', createdAt: '2026-12-24 07:16:58' },
    { id: 1067, type: 'card_load', status: 'confirmed', amountUsdc: 4.5, narration: 'Issued virtual card: A B', createdAt: '2026-12-22 23:07:55' },
    { id: 1100, type: 'card_load', status: 'failed', amountUsdc: 3, narration: 'Topped up card: A B', createdAt: '2026-12-25 10:00:00' },
    { id: 1101, type: 'deposit_naira', status: 'confirmed', amountUsdc: 9, createdAt: '2026-12-25 11:00:00' },
  ] }
  const out = cardLoadEntries(raw, [{ amountUsd: 2.25, at: '2026-12-24T13:20:00.000Z' }])
  expect(out.map(e => [e.id, e.type, e.amountUsd, e.status])).toEqual([['h_1081', 'topup', 2.25, undefined], ['h_1067', 'issue', 4.5, undefined], ['h_1100', 'topup', 3, 'failed']])
  expect(out[0].at).toBe('2026-12-24T07:16:58.000Z')
  expect(cardLoadEntries(null, [])).toEqual([])
})
