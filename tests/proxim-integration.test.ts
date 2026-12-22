import { expect, test } from 'bun:test'
import crypto from 'crypto'
import { isMoneyMoving, verifyProximWebhook } from '../api/_proxim'
import { candidateIds } from '../api/_proxim-webhook'

test('every money-moving call Proxim lists carries an idempotency key', () => {
  const paths = ['/transfers', '/offramp/bank-transfer', '/global/accounts', '/global/payouts', '/global/cards/issue', '/global/cards/c_1/topup',
    '/bridge/transfer', '/checkout/sessions', '/invoices', '/naira/virtual-account']
  for (const p of paths) expect(isMoneyMoving('POST', p)).toBe(true)
  expect(isMoneyMoving('GET', '/global/accounts')).toBe(false)
})

test('webhook signature: keyed by the SHA-256 of the key, exact raw body, constant-time', () => {
  const key = '  prx_test_abc123  '
  const body = Buffer.from('{"event":"payout.ngn.completed","orderId":"ord_12345"}')
  const keyHash = crypto.createHash('sha256').update(key.trim()).digest('hex')
  const sig = crypto.createHmac('sha256', keyHash).update(body).digest('hex')
  expect(verifyProximWebhook(body, sig, key)).toBe(true)
  expect(verifyProximWebhook(body, `sha256=${sig.toUpperCase()}`, key)).toBe(true)
  expect(verifyProximWebhook(Buffer.from('{"event":"x"}'), sig, key)).toBe(false)
  expect(verifyProximWebhook(body, sig.slice(0, -2), key)).toBe(false)
  expect(verifyProximWebhook(body, undefined, key)).toBe(false)
})

test('a webhook body only names which orders to re-read', () => {
  const ids = candidateIds({ event: 'deposit.naira.completed', data: { orderId: 'ord_12345', note: 'hello world', nested: { reference: 'REF-99887' } } })
  expect(ids).toContain('ord_12345'); expect(ids).toContain('REF-99887')
  expect(ids).not.toContain('hello world')
  expect(candidateIds({ a: 'x'.repeat(500) })).toEqual([])
})

