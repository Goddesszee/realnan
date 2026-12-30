import { beforeEach, expect, mock, test } from 'bun:test'
import { buildMotion, motionFor, movingCount, needsAnswer } from '../src/lib/money-motion'

const NOW = Date.parse('2026-12-30T12:00:00Z')
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString()

test('money still clearing at the bank is listed per account, in its own currency', () => {
  const m = buildMotion({ now: NOW, fiatBalances: [{ currency: 'EUR', pending: 25 }, { currency: 'USD', pending: 0 }, { currency: 'NGN', pending: 0 }] })
  expect(m).toHaveLength(1)
  expect(m[0]).toMatchObject({ kind: 'clearing', code: 'EUR', amount: 25, tone: 'wait' })
  expect(m[0].title).toBe('€25.00 is still clearing')
})

test('a conversion is converting, in review, or waiting for the person, and only the last asks for an answer', () => {
  const m = buildMotion({ now: NOW, conversions: [
    { currency: 'NGN', amountMajor: 50_000, inReview: false, actionNeeded: false },
    { currency: 'USD', amountMajor: 40, inReview: true, actionNeeded: false },
    { currency: 'AED', amountMajor: 200, inReview: false, actionNeeded: true, rfiDescription: 'Please upload a proof of address.' },
  ] })
  expect(m.map(x => x.kind)).toEqual(['converting', 'review', 'action'])
  expect(m[2].tone).toBe('act')
  expect(m[2].text).toContain('proof of address')
  expect(needsAnswer(m)).toBe(true)
  expect(needsAnswer(m.slice(0, 2))).toBe(false)
  expect(movingCount(m)).toBe(3)
})

test('a payout that has left but is not confirmed is "on its way"; old, confirmed and incoming rows are not', () => {
  const m = buildMotion({ now: NOW, transactions: [
    { id: 'a', code: 'NGN', kind: 'debit', amount: 5000, status: 'processing', note: 'Rent', at: ago(1) },
    { id: 'b', code: 'NGN', kind: 'debit', amount: 100, status: 'processing', at: ago(24 * 10) },
    { id: 'c', code: 'NGN', kind: 'debit', amount: 100, status: 'completed', at: ago(1) },
    { id: 'd', code: 'NGN', kind: 'credit', amount: 100, status: 'pending', at: ago(1) },
  ] })
  expect(m).toHaveLength(1)
  expect(m[0]).toMatchObject({ kind: 'sending', code: 'NGN', amount: 5000 })
  expect(m[0].text).toContain('comes straight back')
})

test('refunds are finished: listed, not counted as moving, shown once, and dropped after two weeks', () => {
  const m = buildMotion({ now: NOW,
    refunds: [
      { code: 'NGN', amount: 5000, what: 'withdrawal', at: ago(2), ref: 'w1' },
      { code: 'USD', amount: 12, what: 'card', at: ago(3), ref: 'c1', merchant: 'Netflix' },
      { code: 'EUR', amount: 9, what: 'payout', at: ago(24 * 30), ref: 'old' },
    ],
    // the same naira refund also shows up in the bank history: it counts once
    transactions: [{ id: 'tx9', code: 'NGN', kind: 'credit', amount: 5000, status: 'reversed', at: ago(2) }],
  })
  expect(m.map(x => x.kind)).toEqual(['refund', 'refund'])
  expect(m.every(x => x.tone === 'done')).toBe(true)
  expect(movingCount(m)).toBe(0)
  expect(m[1].text).toContain('Netflix')
  expect(m[0].title).toBe('₦5,000.00 refunded')
})

test('a refund seen only in the bank history is still shown', () => {
  const m = buildMotion({ now: NOW, transactions: [{ id: 't1', code: 'USD', kind: 'credit', amount: 3, status: 'completed', note: 'Card refund', at: ago(5) }] })
  expect(m).toHaveLength(1)
  expect(m[0]).toMatchObject({ kind: 'refund', code: 'USD' })
})

test('items are found per account, and nothing in gives nothing out', () => {
  const m = buildMotion({ now: NOW, fiatBalances: [{ currency: 'EUR', pending: 5 }, { currency: 'GBP', pending: 2 }] })
  expect(motionFor(m, 'GBP')).toHaveLength(1)
  expect(motionFor(m, 'USD')).toHaveLength(0)
  expect(buildMotion({ now: NOW })).toEqual([])
})

// ── server: refunds Proxim reports ─────────────────────────────────────────────
const store = new Map<string, unknown>()
const fakeKv = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' }, del: async () => 1 }
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { refundFromEvent, recordRefund, readRefunds, refundAlert } = await import('../api/_proxim-refunds')
beforeEach(() => store.clear())
const T = new Date('2026-12-30T12:00:00Z')

test('a failed payout that was refunded, a reversed withdrawal and a refunded card purchase are refunds; nothing else is', () => {
  expect(refundFromEvent('payout.failed', { userId: -1, reference: 'r1', currency: 'USD', amount: 50, refunded: true, refundCurrency: 'USD', refundAmount: 50.5, reason: 'bank rejected' }, T))
    .toMatchObject({ code: 'USD', amount: 50.5, what: 'payout', ref: 'r1', reason: 'bank rejected' })
  expect(refundFromEvent('payout.failed', { reference: 'r2', currency: 'EUR', amount: 10, refunded: false }, T)).toBeNull()
  expect(refundFromEvent('withdrawal.updated', { withdrawalId: 'w1', status: 'REVERSED', amountNgn: 20000 }, T)).toMatchObject({ code: 'NGN', amount: 20000, what: 'withdrawal' })
  expect(refundFromEvent('withdrawal.updated', { withdrawalId: 'w2', status: 'COMPLETED', amountNgn: 20000 }, T)).toBeNull()
  expect(refundFromEvent('card.transaction', { cardId: 'c1', status: 'refunded', transactionType: 'refund', amountUsd: 12, merchant: 'Netflix' }, T)).toMatchObject({ code: 'USD', amount: 12, what: 'card', merchant: 'Netflix' })
  expect(refundFromEvent('card.transaction', { cardId: 'c1', status: 'completed', transactionType: 'debit', amountUsd: 12 }, T)).toBeNull()
  expect(refundFromEvent('deposit.completed', { amount: 5, currency: 'USD' }, T)).toBeNull()
  expect(refundFromEvent('payout.failed', null, T)).toBeNull()
})

test('a refund is kept once per reference, newest first, and ten at most', async () => {
  const r = (ref: string) => ({ code: 'USD', amount: 1, what: 'payout' as const, at: T.toISOString(), ref })
  expect(await recordRefund(-5, r('a'))).toBe(true)
  expect(await recordRefund(-5, r('a'))).toBe(false)
  for (let i = 0; i < 12; i++) await recordRefund(-5, r(`n${i}`))
  const list = await readRefunds(-5)
  expect(list).toHaveLength(10)
  expect(list[0].ref).toBe('n11')
  expect(await recordRefund('not-an-id', r('z'))).toBe(false)
})

test('the phone alert names the amount, what came back and the account', () => {
  expect(refundAlert({ code: 'NGN', amount: 20000, what: 'withdrawal', at: T.toISOString(), ref: 'w' })).toEqual({ title: '₦20,000.00 refunded', body: 'A naira withdrawal that did not go through was returned to your naira account.' })
  expect(refundAlert({ code: 'USD', amount: 12, what: 'card', at: T.toISOString(), ref: 'c', merchant: 'Netflix' }).body).toContain('at Netflix')
})
