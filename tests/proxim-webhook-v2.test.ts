import { test, expect, beforeEach, afterEach } from 'bun:test'
import crypto from 'crypto'
import { verifyProximWebhookV2 } from '../api/_proxim'

const KEY = 'prx_test_abc123'
beforeEach(() => { process.env.PROXIM_API_KEY = KEY })
afterEach(() => { delete process.env.PROXIM_API_KEY; delete process.env.PROXIM_WEBHOOK_SECRET })

const secretOf = (key: string) => crypto.createHash('sha256').update(key.trim()).digest('hex')
const v2 = (raw: string, t: number, key = KEY) => `t=${t},v1=${crypto.createHmac('sha256', secretOf(key)).update(`${t}.${raw}`).digest('hex')}`
const now = () => Math.floor(Date.now() / 1000)
const raw = '{"event":"deposit.completed","data":{"reference":"r1"}}'

test('V2 signature: a fresh, correctly signed delivery is accepted', () => {
  expect(verifyProximWebhookV2(Buffer.from(raw), v2(raw, now()))).toBe('ok')
  expect(verifyProximWebhookV2(raw, v2(raw, now()))).toBe('ok')
})

test('V2 signature: a tampered body, the wrong key, a missing or malformed header are refused', () => {
  const t = now()
  expect(verifyProximWebhookV2(Buffer.from(raw + ' '), v2(raw, t))).toBe('bad')
  expect(verifyProximWebhookV2(Buffer.from(raw), v2(raw, t, 'prx_test_other'))).toBe('bad')
  expect(verifyProximWebhookV2(Buffer.from(raw), undefined)).toBe('bad')
  expect(verifyProximWebhookV2(Buffer.from(raw), 'garbage')).toBe('bad')
  expect(verifyProximWebhookV2(Buffer.from(raw), `t=${t},v1=zz`)).toBe('bad')
})

test('V2 signature: the timestamp is covered by the signature (swapping it breaks it)', () => {
  const t = now()
  const good = v2(raw, t - 1000)
  expect(verifyProximWebhookV2(Buffer.from(raw), good.replace(`t=${t - 1000}`, `t=${t}`))).toBe('bad')
})

test('V2 signature: a captured delivery older than 5 minutes is stale, whatever the attempt number', () => {
  expect(verifyProximWebhookV2(Buffer.from(raw), v2(raw, now() - 301))).toBe('stale')
  expect(verifyProximWebhookV2(Buffer.from(raw), v2(raw, now() - 299))).toBe('ok')
  expect(verifyProximWebhookV2(Buffer.from(raw), v2(raw, now() + 301))).toBe('stale')
})

test('V2 signature: a rotated whsec_ secret works, and so does the default key after rotation', () => {
  process.env.PROXIM_WEBHOOK_SECRET = 'whsec_rotated123'
  const t = now()
  const viaSecret = `t=${t},v1=${crypto.createHmac('sha256', 'whsec_rotated123').update(`${t}.${raw}`).digest('hex')}`
  expect(verifyProximWebhookV2(Buffer.from(raw), viaSecret)).toBe('ok')
  expect(verifyProximWebhookV2(Buffer.from(raw), v2(raw, t))).toBe('ok')
})
