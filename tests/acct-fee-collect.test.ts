import { test, expect, beforeEach, afterEach } from 'bun:test'
import { collectDueFees, chargeSub } from '../api/_acct-fee-collect'
import { getSub, newSub, saveSub } from '../api/_acct-fees'

// These tests cover collecting the monthly fee, which is switched off for everyone by default (api/_acct-fee-waiver.ts).
process.env.ACCT_FEES_OFF = 'false'

const store = new Map<string, unknown>()
const kv = {
  get: async <T,>(k: string) => (store.get(k) as T) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  sadd: async (k: string, ...v: string[]) => { const s = (store.get(k) as Set<string>) ?? new Set<string>(); v.forEach(x => s.add(x)); store.set(k, s); return v.length },
  smembers: async <T,>(k: string) => [...((store.get(k) as Set<string>) ?? [])] as T[],
}
const realFetch = globalThis.fetch
let transfers: Array<Record<string, unknown>> = []
let refuse = false
beforeEach(() => {
  store.clear(); transfers = []; refuse = false
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (String(url).endsWith('/transfers')) {
      if (refuse) return new Response(JSON.stringify({ success: false, code: 'insufficient_balance', error: 'insufficient balance' }), { status: 400, headers: { 'content-type': 'application/json' } })
      transfers.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 404 })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const at = (iso: string) => Date.parse(iso)
const open = async (currency: string, monthlyMicro = 2_500_000) => {
  const s = newSub({ gid: -5, address: ME, kind: 'personal', currency, now: at('2027-01-10T00:00:00Z'), monthlyMicro })
  await saveSub(kv, s)
  return s
}

test('a fee that is due is taken out of money that arrives, once, and the account is paid up', async () => {
  const s = await open('USD')
  const now = s.nextChargeAt + 60_000
  const r = await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 10_000_000, now })
  expect(r).toMatchObject({ takenMicro: 2_500_000, paid: ['USD'] })
  expect(transfers).toHaveLength(1)
  expect(transfers[0]).toMatchObject({ fromUserId: -5, amountUsdc: 2.5 })
  const after = (await getSub(kv, -5, 'USD', 'personal'))!
  expect(after.status).toBe('active')
  expect(after.lastChargedCycle).toBe('2027-02')
  // the same money again takes nothing more
  expect(await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 10_000_000, now: now + 1000 })).toMatchObject({ takenMicro: 0, paid: [] })
  expect(transfers).toHaveLength(1)
})

test('an unpaid account is paid from the next money that arrives', async () => {
  const s = await open('GBP', 3_050_000)
  await saveSub(kv, { ...s, status: 'past_due', fails: 3 })
  const r = await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 5_000_000, now: s.nextChargeAt + 10 * 86_400_000 })
  expect(r.paid).toEqual(['GBP'])
  expect((await getSub(kv, -5, 'GBP', 'personal'))?.status).toBe('active')
})

test('money that does not cover the fee is left alone, and nothing is asked of the partner', async () => {
  const s = await open('USD')
  const r = await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 1_000_000, now: s.nextChargeAt + 60_000 })
  expect(r).toMatchObject({ takenMicro: 0, paid: [] })
  expect(transfers).toHaveLength(0)
  expect((await getSub(kv, -5, 'USD', 'personal'))?.status).toBe('active')
})

test('an account that is not due yet, and a closed one, are never charged', async () => {
  const s = await open('EUR')
  expect(await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 9_000_000, now: s.nextChargeAt - 86_400_000 })).toMatchObject({ takenMicro: 0 })
  await saveSub(kv, { ...s, status: 'closed' })
  expect(await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 9_000_000, now: s.nextChargeAt + 86_400_000 })).toMatchObject({ takenMicro: 0 })
  expect(transfers).toHaveLength(0)
})

test('money paid ahead from the wallet is used first and takes nothing from the account', async () => {
  const s = await open('USD')
  store.set(`cardfee:credit:${ME.toLowerCase()}:acct`, 5_000_000)
  const r = await chargeSub(kv, s, '2027-02')
  expect(r).toEqual({ outcome: 'paid', takenFromAccountMicro: 0 })
  expect(transfers).toHaveLength(0)
  expect(store.get(`cardfee:credit:${ME.toLowerCase()}:acct`)).toBe(2_500_000)
})

test('a charge the partner refuses is a miss, never a payment', async () => {
  const s = await open('USD')
  refuse = true
  expect((await chargeSub(kv, s, '2027-02')).outcome).toBe('failed')
  const r = await collectDueFees(kv, { gid: -5, kind: 'personal', availableMicro: 10_000_000, now: s.nextChargeAt + 60_000 })
  expect(r).toMatchObject({ takenMicro: 0, paid: [] })
  expect((await getSub(kv, -5, 'USD', 'personal'))?.status).toBe('active')
})
