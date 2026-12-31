import { expect, test } from 'bun:test'
import { matchInvoice, matchRequest, matchSplit, settles, usedHashes } from '../src/lib/pay-match'
import { amountIn, minNote, orderAccounts, sendText } from '../src/lib/pay-in'
import { nanPayUrl } from '../src/components/pay/PayWithNan'

const t0 = '2026-12-31T08:00:00.000Z'
const later = '2026-12-31T09:00:00.000Z'
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const group = { id: 'g1', title: 'Dinner', currency: 'USDC', status: 'active', createdAt: t0, creatorAddress: ME, splits: [
  { id: 's1', name: 'Ada', amount: 10, status: 'pending' }, { id: 's2', name: 'Bayo', amount: 10, status: 'pending' }, { id: 's3', name: 'Chi', amount: 12.5, status: 'pending' },
] }

test('a payment of a split share marks one open share paid, in order, and a payment is never used twice', () => {
  const pay = { amount: 10, token: 'USDC', txHash: '0xaaa', timestamp: later }
  expect(matchSplit([group], pay, new Set(), ME)).toEqual({ groupId: 'g1', splitId: 's1', name: 'Ada' })
  // the first share is now paid: the next 10 goes to the next share
  const after = { ...group, splits: group.splits.map(s => (s.id === 's1' ? { ...s, status: 'paid', paidTxHash: '0xaaa' } : s)) }
  expect(matchSplit([after], { ...pay, txHash: '0xbbb' }, usedHashes([], [after]), ME)?.splitId).toBe('s2')
  // the same transaction again matches nothing
  expect(matchSplit([after], pay, usedHashes([], [after]), ME)).toBeNull()
})

test('a payment that fits no open share, or is the wrong coin or from before the split, marks nothing', () => {
  expect(matchSplit([group], { amount: 11, token: 'USDC', txHash: '0x1', timestamp: later }, new Set(), ME)).toBeNull()
  expect(matchSplit([group], { amount: 10, token: 'EURC', txHash: '0x2', timestamp: later }, new Set(), ME)).toBeNull()
  expect(matchSplit([group], { amount: 10, token: 'USDC', txHash: '0x3', timestamp: '2026-12-31T06:00:00.000Z' }, new Set(), ME)).toBeNull()
  expect(matchSplit([{ ...group, creatorAddress: '0x0000000000000000000000000000000000000001' }], { amount: 10, token: 'USDC', txHash: '0x4', timestamp: later }, new Set(), ME)).toBeNull()
  expect(matchSplit([group], { amount: 10, token: 'USDC', timestamp: later }, new Set(), ME)).toBeNull()
})

test('a payment request is marked paid by a payment of its amount (a hair short is fine), oldest first, never an invoice', () => {
  const reqs = [
    { id: 'pr-2', amount: 25, currency: 'USDC', status: 'pending', createdAt: '2026-12-31T08:30:00.000Z', creatorAddress: ME },
    { id: 'pr-1', amount: 25, currency: 'USDC', status: 'viewed', createdAt: t0, creatorAddress: ME },
    { id: 'inv-9', amount: 25, currency: 'USDC', status: 'pending', createdAt: t0, creatorAddress: ME },
    { id: 'pr-3', amount: 40, currency: 'USDC', status: 'paid', createdAt: t0, creatorAddress: ME },
  ]
  expect(matchRequest(reqs, { amount: 24.8, token: 'USDC', txHash: '0xa', timestamp: later }, new Set(), ME)?.id).toBe('pr-1')
  expect(matchRequest(reqs, { amount: 20, token: 'USDC', txHash: '0xb', timestamp: later }, new Set(), ME)).toBeNull()
  expect(matchRequest(reqs, { amount: 25, token: 'USDC', txHash: '0xa', timestamp: later }, new Set(['0xa']), ME)).toBeNull()
})

test('pay by bank transfer: the recipient\'s currencies come in a friendly order, with the exact amount to send in each', () => {
  const acc = (code: string) => ({ code, title: code, rows: [['Account number', '1']] as Array<[string, string]> })
  expect(orderAccounts([acc('EUR'), acc('KES'), acc('NGN'), acc('USD'), acc('NGN')]).map(a => a.code)).toEqual(['NGN', 'USD', 'EUR', 'KES'])
  const rates = { NGN: 1500, EUR: 0.9, GBP: 0.8 }
  expect(amountIn('NGN', 10, 'USDC', rates)).toBe(15000)
  expect(amountIn('USD', 10, 'USDC', rates)).toBe(10)
  expect(amountIn('EUR', 10, 'USDC', rates)).toBe(9)
  expect(amountIn('EUR', 9, 'EURC', rates)).toBe(9)
  expect(amountIn('USD', 9, 'EURC', rates)).toBe(10)
  expect(amountIn('KES', 10, 'USDC', rates)).toBeNull()
  expect(sendText('NGN', 15000)).toBe('₦15,000')
  expect(sendText('EUR', 9)).toBe('€9.00')
  expect(minNote('USD', 3, 'USDC', rates)).toContain('small amount')
  expect(minNote('USD', 30, 'USDC', rates)).toBe('')
  expect(minNote('NGN', 1, 'USDC', rates)).toBe('')
})

test('the "Pay with my Nαn account" link is filled in, and a bad name or address gives no link', () => {
  expect(nanPayUrl({ handle: 'zara', amount: 5, note: 'Dinner' })).toBe('https://nanarc.xyz/@zara?amount=5&note=Dinner')
  expect(nanPayUrl({ to: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e', amount: 5, currency: 'EURC' })).toContain('send=1&to=0x742d35Cc6634C0532925a3b844Bc454e4438f44e&amount=5&currency=EURC')
  expect(nanPayUrl({ handle: 'a b', amount: 5 })).toBe('')
  expect(nanPayUrl({ to: '0xnope', amount: 5 })).toBe('')
})

const inv = (over: Record<string, unknown> = {}) => ({ id: 'i1', amountDue: 100, currency: 'USDC', status: 'sent', createdAt: t0, payToAddress: ME, payments: [], ...over })

test('an invoice is marked paid by money reaching its wallet, even a card fee short, oldest first, once', () => {
  const pay = { amount: 98.5, token: 'USDC', txHash: '0xc1', timestamp: later }
  expect(matchInvoice([inv()], pay, new Set(), ME)?.id).toBe('i1')
  expect(matchInvoice([inv({ id: 'i2', createdAt: '2026-12-31T08:30:00.000Z' }), inv()], { ...pay, amount: 100 }, new Set(), ME)?.id).toBe('i1')
  expect(matchInvoice([inv()], { ...pay, amount: 97 }, new Set(), ME)).toBeNull()
  expect(matchInvoice([inv()], pay, new Set(['0xc1']), ME)).toBeNull()
  expect(usedHashes([], [], [inv({ payments: [{ txHash: '0xC1' }] })]).has('0xc1')).toBe(true)
})

test('an invoice is not marked by the wrong wallet, coin, time or status', () => {
  const pay = { amount: 100, token: 'USDC', txHash: '0xc2', timestamp: later }
  expect(matchInvoice([inv({ payToAddress: '0x0000000000000000000000000000000000000001' })], pay, new Set(), ME)).toBeNull()
  expect(matchInvoice([inv()], { ...pay, token: 'EURC' }, new Set(), ME)).toBeNull()
  expect(matchInvoice([inv()], { ...pay, timestamp: '2026-12-31T06:00:00.000Z' }, new Set(), ME)).toBeNull()
  expect(matchInvoice([inv({ status: 'paid' }), inv({ id: 'd', status: 'draft' })], pay, new Set(), ME)).toBeNull()
  expect(matchInvoice([inv({ payToAddress: undefined })], pay, new Set(), ME)).toBeNull()
  expect(settles(98, 100)).toBe(true)
  expect(settles(97.9, 100)).toBe(false)
})
