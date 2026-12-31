import { expect, test } from 'bun:test'
import crypto from 'crypto'
import { renewSession, sessionSecondsLeft, sha256, SESSION_MAX_SEC, SESSION_RENEW_AFTER_MS, SESSION_TTL_SEC, type SessionRec } from '../api/_auth-core'
import { noSessionCause } from '../api/_account-watch'

const DAY = 86_400_000
const SID = crypto.randomBytes(32).toString('base64url')
const rec = (over: Partial<SessionRec> = {}): SessionRec & { sidHash: string } => ({ uid: 'u1', method: 'circle', createdAt: Date.now() - 2 * DAY, ipHash: 'x', sidHash: sha256(SID), ...over })

function harness() {
  const writes: Array<{ key: string; value: SessionRec; ex?: number }> = []
  const kv = { set: async (key: string, value: SessionRec, o?: { ex?: number }) => { writes.push({ key, value, ex: o?.ex }); return 'OK' } }
  const headers: Record<string, string> = {}
  const req = { headers: { cookie: `nan_sid=${SID}`, host: 'localhost:3001' } }
  const res = { setHeader: (k: string, v: string) => { headers[k] = v } }
  return { kv, req, res, writes, headers }
}

test('a session lasts 30 days from its last visit, never past 180 days from the start', () => {
  const now = Date.now()
  expect(sessionSecondsLeft({ createdAt: now }, now)).toBe(SESSION_TTL_SEC)
  expect(sessionSecondsLeft({ createdAt: now - 10 * DAY, renewedAt: now - DAY }, now)).toBe(SESSION_TTL_SEC - 86_400)
  // 170 days in, renewed just now: only the 10 days up to the hard end remain
  expect(sessionSecondsLeft({ createdAt: now - 170 * DAY, renewedAt: now }, now)).toBe(10 * 86_400)
  expect(SESSION_MAX_SEC).toBe(180 * 86_400)
})

test('opening the app renews the session and its cookie, but at most every 12 hours', async () => {
  const h = harness()
  const s = rec()
  expect(await renewSession(h.kv as never, h.req as never, h.res as never, s)).toBe(true)
  expect(h.writes[0].key).toBe(`auth:sess:${sha256(SID)}`)
  expect(h.writes[0].value.renewedAt).toBeGreaterThan(Date.now() - 5000)
  expect(h.writes[0].ex).toBeGreaterThan(SESSION_TTL_SEC - 60)
  expect(h.headers['Set-Cookie']).toContain(`nan_sid=${SID}`)
  expect(h.headers['Set-Cookie']).toContain('HttpOnly')
  // just renewed: nothing more to do
  expect(await renewSession(h.kv as never, h.req as never, h.res as never, { ...s, renewedAt: Date.now() - SESSION_RENEW_AFTER_MS + 60_000 })).toBe(false)
})

test('a locked session or one past its hard end is not renewed', async () => {
  const h = harness()
  expect(await renewSession(h.kv as never, h.req as never, h.res as never, rec({ locked: true }))).toBe(false)
  expect(await renewSession(h.kv as never, h.req as never, h.res as never, rec({ createdAt: Date.now() - 181 * DAY }))).toBe(false)
  expect(h.writes.length).toBe(0)
})

test('the alert tells a sign-in that never saved a wallet session from one that lost it', () => {
  expect(noSessionCause(['passkey'])).toContain('never completed')
  expect(noSessionCause(['google'])).toContain('not a lost session')
  expect(noSessionCause(['google', 'circle'])).toContain('signed in with an email code or Google before')
})
