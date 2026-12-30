import { expect, test } from 'bun:test'
import { isOpenFeeWaived, accountFeesOff, waivedEmails } from '../api/_acct-fee-waiver'

const WALLET = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const OTHER = '0x1111111111111111111111111111111111111111'
const LIST = 'Friend@Example.com'

const store = (users: Record<string, { email: string; legacy?: boolean }>, wallets: Record<string, string>) => ({
  get: async <T,>(k: string) => {
    if (k.startsWith('auth:wallet:')) return (wallets[k.slice(12)] ?? null) as T | null
    if (k.startsWith('auth:user:')) return (users[k.slice(10)] ?? null) as T | null
    return null
  },
})

test('the list is read from the setting, lower-cased, and an empty one waives nobody', () => {
  expect(waivedEmails(' Friend@Example.com , other@x.io;bad ')).toEqual(['friend@example.com', 'other@x.io'])
  expect(waivedEmails('')).toEqual([])
  expect(waivedEmails(undefined)).toEqual([])
})

test('only the listed verified email has the opening fee waived', async () => {
  const kv = store({ u1: { email: 'friend@example.com' }, u2: { email: 'someone@else.com' } }, { [WALLET.toLowerCase()]: 'u1', [OTHER]: 'u2' })
  expect(await isOpenFeeWaived(kv, WALLET, LIST, false)).toBe(true)
  expect(await isOpenFeeWaived(kv, OTHER, LIST, false)).toBe(false)
  expect(await isOpenFeeWaived(kv, '0x2222222222222222222222222222222222222222', LIST, false)).toBe(false)
  expect(await isOpenFeeWaived(kv, WALLET, '', false)).toBe(false)
})

test('an email that is not verified yet is never waived', async () => {
  const kv = store({ u1: { email: 'friend@example.com', legacy: true } }, { [WALLET.toLowerCase()]: 'u1' })
  expect(await isOpenFeeWaived(kv, WALLET, LIST, false)).toBe(false)
})

test('a failed lookup never waives', async () => {
  const kv = { get: async () => { throw new Error('down') } }
  expect(await isOpenFeeWaived(kv as never, WALLET, LIST, false)).toBe(false)
})

test('fees are off until the set time and come back on their own, and the setting can override both ways', async () => {
  const before = Date.parse('2026-12-28T10:00:00Z'), after = Date.parse('2026-12-30T11:00:00Z')
  expect(accountFeesOff(before, {})).toBe(true)
  expect(accountFeesOff(after, {})).toBe(false)
  expect(accountFeesOff(Date.now(), {})).toBe(false)
  expect(accountFeesOff(before, { off: 'false' })).toBe(false)
  expect(accountFeesOff(after, { until: '2027-01-05T09:00:00Z' })).toBe(true)
  expect(accountFeesOff(after, { until: 'garbage' })).toBe(false)
  const kv = store({}, {})
  expect(await isOpenFeeWaived(kv, OTHER, '', true)).toBe(true)
})

test('while fees are off the monthly run charges and warns nobody, and skips the month that came due', async () => {
  const { newSub, runAcctFees, saveSub, getSub } = await import('../api/_acct-fees')
  const m = new Map<string, unknown>()
  const kv = {
    get: async <T,>(k: string) => (m.get(k) as T) ?? null,
    set: async (k: string, v: unknown) => { m.set(k, v); return 'OK' },
    sadd: async (k: string, ...v: string[]) => { const s = (m.get(k) as Set<string>) ?? new Set<string>(); v.forEach(x => s.add(x)); m.set(k, s); return v.length },
    smembers: async <T,>(k: string) => [...((m.get(k) as Set<string>) ?? [])] as T[],
  }
  await saveSub(kv, newSub({ gid: 1, address: WALLET, kind: 'personal', currency: 'MXN', now: Date.parse('2027-01-10T10:00:00Z') }))
  let calls = 0
  const r = await runAcctFees({ kv, now: Date.parse('2027-02-01T10:00:00Z'), feesOff: true, charge: async () => { calls++; return 'paid' }, notify: async () => { calls++ } })
  expect(calls).toBe(0)
  expect(r.charged).toBe(0)
  const s = await getSub(kv, 1, 'MXN', 'personal')
  expect(s?.status).toBe('active')
  expect(s!.nextChargeAt).toBeGreaterThan(Date.parse('2027-02-01T10:00:00Z'))
})
