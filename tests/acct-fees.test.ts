import { expect, test } from 'bun:test'
import { ACCT_MONTHLY_FEE_MICRO, ACCT_OPEN_FEE_MICRO, NOTICE_DAYS, allSubs, chargeDateText, cycleOf, getSub, isChargeDue, isNoticeDue, newSub, nextChargeAfter, runAcctFees, saveSub, type AcctSub, type SubKv } from '../api/_acct-fees'

const mem = () => {
  const m = new Map<string, unknown>()
  const kv: SubKv = {
    get: async <T,>(k: string) => (m.get(k) as T) ?? null,
    set: async (k, v) => { m.set(k, v); return 'OK' },
    sadd: async (k, ...v) => { const s = (m.get(k) as Set<string>) ?? new Set<string>(); v.forEach(x => s.add(x)); m.set(k, s); return v.length },
    smembers: async <T,>(k: string) => [...((m.get(k) as Set<string>) ?? [])] as T[],
  }
  return kv
}
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
// Nigeria is UTC+1: 12:00am on the 1st there is 23:00 UTC on the last day of the month before.
const at = (iso: string) => Date.parse(iso)

test('the prices are $2 to open and $3 a month', () => {
  expect(ACCT_OPEN_FEE_MICRO).toBe(2_000_000)
  expect(ACCT_MONTHLY_FEE_MICRO).toBe(3_000_000)
  expect(NOTICE_DAYS).toBe(2)
})

test('the monthly charge is at 12:00am on the 1st, Nigerian time', () => {
  expect(new Date(nextChargeAfter(at('2027-01-15T10:00:00Z'))).toISOString()).toBe('2027-01-31T23:00:00.000Z')
  // After the 1st has started in Nigeria (23:30 UTC on the 31st), the next one is a month on
  expect(new Date(nextChargeAfter(at('2027-01-31T23:30:00Z'))).toISOString()).toBe('2027-02-28T23:00:00.000Z')
  expect(new Date(nextChargeAfter(at('2027-12-20T00:00:00Z'))).toISOString()).toBe('2027-12-31T23:00:00.000Z')
  expect(cycleOf(nextChargeAfter(at('2027-01-15T10:00:00Z')))).toBe('2027-02')
  expect(chargeDateText(nextChargeAfter(at('2027-01-15T10:00:00Z')))).toBe('1 February 2027')
})

test('a notice is due from two days before the charge, once, and the charge is due on the day', () => {
  const s = newSub({ gid: -5, address: ME, kind: 'personal', currency: 'usd', now: at('2027-01-10T00:00:00Z') })
  expect(s.currency).toBe('USD')
  const due = s.nextChargeAt
  expect(isNoticeDue(s, due - 3 * 86_400_000)).toBe(false)
  expect(isNoticeDue(s, due - 2 * 86_400_000)).toBe(true)
  expect(isNoticeDue({ ...s, noticeFor: cycleOf(due) }, due - 3600_000)).toBe(false)
  expect(isChargeDue(s, due - 1)).toBe(false)
  expect(isChargeDue(s, due)).toBe(true)
  expect(isChargeDue({ ...s, status: 'closed' }, due)).toBe(false)
})

test('the run warns, charges once a month, and never charges a closed account', async () => {
  const kv = mem()
  const s = newSub({ gid: -5, address: ME, kind: 'personal', currency: 'EUR', now: at('2027-01-10T00:00:00Z') })
  await saveSub(kv, s)
  const told: string[] = []; let charges = 0
  const deps = (now: number) => ({ kv, now, charge: async () => { charges++; return 'paid' as const }, balance: async () => 50, notify: async (_s: AcctSub, k: string) => { told.push(k) } })
  expect(await runAcctFees(deps(s.nextChargeAt - 5 * 86_400_000))).toMatchObject({ notified: 0, charged: 0 })
  expect(await runAcctFees(deps(s.nextChargeAt - 2 * 86_400_000))).toMatchObject({ notified: 1, charged: 0 })
  // told once only
  expect(await runAcctFees(deps(s.nextChargeAt - 86_400_000))).toMatchObject({ notified: 0 })
  expect(await runAcctFees(deps(s.nextChargeAt + 60_000))).toMatchObject({ charged: 1 })
  expect(charges).toBe(1)
  const after = (await getSub(kv, -5, 'EUR', 'personal'))!
  expect(after.lastChargedCycle).toBe('2027-02')
  expect(after.nextChargeAt).toBe(nextChargeAfter(s.nextChargeAt + 60_000))
  // the same moment again charges nothing more
  expect(await runAcctFees(deps(s.nextChargeAt + 120_000))).toMatchObject({ charged: 0 })
  expect(charges).toBe(1)
  expect(told).toEqual(['notice', 'charged'])
})

test('an account that cannot be charged and holds no money is closed; one with money stays past due and is tried again', async () => {
  const kv = mem()
  const empty = newSub({ gid: -5, address: ME, kind: 'personal', currency: 'GBP', now: at('2027-01-10T00:00:00Z') })
  const funded = newSub({ gid: -6, address: ME, kind: 'personal', currency: 'USD', now: at('2027-01-10T00:00:00Z') })
  await saveSub(kv, empty); await saveSub(kv, funded)
  const told: string[] = []
  const now = empty.nextChargeAt + 60_000
  const r = await runAcctFees({ kv, now, charge: async () => 'failed', balance: async s => (s.currency === 'GBP' ? 0 : 25), notify: async (s, k) => { told.push(`${s.currency}:${k}`) } })
  expect(r).toMatchObject({ failed: 2, closed: 1 })
  expect((await getSub(kv, -5, 'GBP', 'personal'))?.status).toBe('closed')
  expect((await getSub(kv, -5, 'GBP', 'personal'))?.closedReason).toBe('unpaid')
  expect((await getSub(kv, -6, 'USD', 'personal'))?.status).toBe('past_due')
  expect(told.sort()).toEqual(['GBP:closed', 'USD:failed'])
  // a balance that could not be read never closes an account
  const kv2 = mem(); await saveSub(kv2, empty)
  await runAcctFees({ kv: kv2, now, charge: async () => 'failed', balance: async () => null, notify: async () => undefined })
  expect((await getSub(kv2, -5, 'GBP', 'personal'))?.status).toBe('past_due')
  // a conversion still settling is neither paid nor missed
  const kv3 = mem(); await saveSub(kv3, empty)
  await runAcctFees({ kv: kv3, now, charge: async () => 'pending', balance: async () => 0, notify: async () => undefined })
  expect((await getSub(kv3, -5, 'GBP', 'personal'))?.status).toBe('active')
  expect((await allSubs(kv3)).length).toBe(1)
})
