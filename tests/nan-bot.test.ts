import { test, expect, beforeEach, afterEach } from 'bun:test'
import { alertError, alertLargeMove, alertProximEvent, alertSignup, botSend, isLargeMove, maskEmail, moveAmount, shortAddr } from '../api/_nan-bot'

const realFetch = globalThis.fetch
let sent: Array<{ url: string; text: string }> = []
let n = 0
const uniq = () => `k${++n}_${Date.now()}`

beforeEach(() => {
  sent = []
  process.env.TELEGRAM_BOT_TOKEN = '123:abc'
  process.env.TELEGRAM_CHAT_ID = '42'
  process.env.NAN_BOT_ACTIVITY = 'off'
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), text: JSON.parse(String(init.body)).text })
    return new Response('{"ok":true}', { status: 200 })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID; delete process.env.NAN_BOT; delete process.env.NAN_BOT_ACTIVITY })
const flush = () => new Promise(r => setTimeout(r, 10))

test('does nothing, and never throws, when Telegram is not set up or switched off', async () => {
  delete process.env.TELEGRAM_BOT_TOKEN
  expect(await botSend('x', ['y'], { key: uniq() })).toBe(false)
  process.env.TELEGRAM_BOT_TOKEN = '123:abc'; process.env.NAN_BOT = 'off'
  expect(await botSend('x', ['y'], { key: uniq() })).toBe(false)
  expect(sent.length).toBe(0)
})

test('a message goes to Telegram under the NAN BOT name', async () => {
  expect(await botSend('Hello', ['line one'], { key: uniq() })).toBe(true)
  expect(sent[0].url).toBe('https://api.telegram.org/bot123:abc/sendMessage')
  expect(sent[0].text).toBe('NAN BOT | Hello\nline one')
})

test('a Telegram outage is swallowed', async () => {
  globalThis.fetch = (async () => { throw new Error('down') }) as unknown as typeof fetch
  expect(await botSend('x', ['y'], { key: uniq() })).toBe(false)
})

test('the same problem is reported once in its quiet period', async () => {
  const key = uniq()
  expect(await botSend('a', ['b'], { key, quietSeconds: 600 })).toBe(true)
  expect(await botSend('a', ['b'], { key, quietSeconds: 600 })).toBe(false)
  expect(sent.length).toBe(1)
})

test('signup alerts hide the email and shorten the wallet', async () => {
  alertSignup('google', `ada${uniq()}@example.com`, '0x1234567890abcdef1234567890abcdef12345678')
  await flush()
  expect(sent.length).toBe(1)
  expect(sent[0].text).toContain('New signup')
  expect(sent[0].text).toContain('a***@example.com')
  expect(sent[0].text).toContain('0x1234...5678')
  expect(sent[0].text).not.toContain('abcdef1234567890abcdef12345678')
  expect(maskEmail('ada@example.com')).toBe('a***@example.com')
  expect(shortAddr('0x1234567890abcdef1234567890abcdef12345678')).toBe('0x1234...5678')
})

test('large moves are named by amount; small ones stay quiet', async () => {
  expect(moveAmount({ amountUsdc: 5000 })).toEqual({ amount: 5000, unit: 'USD' })
  expect(moveAmount({ amountNgn: 2_000_000 })).toEqual({ amount: 2_000_000, unit: 'NGN' })
  expect(moveAmount({ targetAmountMajor: 1500, targetCurrency: 'GBP' })).toEqual({ amount: 1500, unit: 'USD' })
  expect(moveAmount({ nothing: 1 })).toBeNull()
  expect(isLargeMove({ amount: 999, unit: 'USD' })).toBe(false)
  expect(isLargeMove({ amount: 1000, unit: 'USD' })).toBe(true)
  expect(isLargeMove({ amount: 1_499_999, unit: 'NGN' })).toBe(false)
  alertLargeMove('POST /transfers', { userId: -7, amountUsdc: 20 })
  await flush()
  expect(sent.length).toBe(0)
  alertLargeMove('POST /transfers', { userId: -7, amountUsdc: 25_000 + n })
  await flush()
  expect(sent.length).toBe(1)
  expect(sent[0].text).toContain('ALARM large money move')
  expect(sent[0].text).toContain('Account id: -7')
})

test('the large-move limit can be set from the environment', () => {
  process.env.NAN_BOT_BIG_USD = '50'
  expect(isLargeMove({ amount: 60, unit: 'USD' })).toBe(true)
  delete process.env.NAN_BOT_BIG_USD
})

test('errors and partner failure events are reported; a normal event is not', async () => {
  alertError(`where${uniq()}`, 'proxim_timeout', 'took too long')
  await flush()
  expect(sent[0].text).toContain('ALERT error')
  alertProximEvent('payout.failed', { userId: -9, reference: uniq(), reason: 'bank down' })
  await flush()
  expect(sent[1].text).toContain('payout.failed')
  expect(sent[1].text).toContain('bank down')
  alertProximEvent('card.issued', { userId: -9 })
  await flush()
  expect(sent.length).toBe(2)
})

test('a large Proxim money move raises the alarm once it has gone through; a failed one does not', async () => {
  const { proximRequest } = await import('../api/_proxim')
  process.env.PROXIM_API_KEY = 'prx_test_abc123'
  let ok = true
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (String(url).includes('telegram')) { sent.push({ url: String(url), text: JSON.parse(String(init.body)).text }); return new Response('{"ok":true}') }
    return ok ? new Response('{"success":true}', { status: 200, headers: { 'content-type': 'application/json' } }) : new Response('{"success":false,"code":"insufficient_balance","error":"no"}', { status: 400, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  await proximRequest('/transfers', { method: 'POST', body: { fromUserId: -3, toUserId: -4, amountUsdc: 9000 + n } })
  await flush()
  expect(sent.some(s => s.text.includes('ALARM large money move') && s.text.includes('POST /transfers'))).toBe(true)
  const before = sent.length
  ok = false
  await proximRequest('/transfers', { method: 'POST', body: { fromUserId: -3, toUserId: -4, amountUsdc: 88000 + n } }).catch(() => undefined)
  await flush()
  expect(sent.length).toBe(before)
  delete process.env.PROXIM_API_KEY
})

test('with activity on, every event and every money move is reported at once, once, and never carries a name or number', async () => {
  delete process.env.NAN_BOT_ACTIVITY
  const id = `wh_${uniq()}`
  alertProximEvent('card.issued', { userId: -9, cardId: 'card_1', pan: '4111111111111111', senderName: 'ZARA FATOLU' }, id)
  alertProximEvent('card.issued', { userId: -9 }, id) // the same delivery again
  alertProximEvent('deposit.completed', { userId: -9, currency: 'NGN', amount: 5000, rail: 'naira_virtual_account', reference: 'dep_1', senderName: 'ZARA FATOLU' }, `wh_${uniq()}`)
  alertProximEvent('developer.ping', {}, `wh_${uniq()}`)
  alertLargeMove('POST /transfers', { userId: -7, amountUsdc: 3 })
  await flush()
  expect(sent.length).toBe(3)
  expect(sent[0].text).toContain('Activity card.issued')
  expect(sent[1].text).toContain('Activity deposit.completed'); expect(sent[1].text).toContain('NGN 5,000'); expect(sent[1].text).toContain('naira_virtual_account')
  expect(sent[2].text).toContain('Money move'); expect(sent[2].text).toContain('$3')
  expect(sent.map(m => m.text).join('\n')).not.toMatch(/ZARA|4111|card_1/)
})
