import { expect, test } from 'bun:test'
import { claimFee, quoteFee, refundFee, spendFee, type FeeKv } from '../api/_card-fee'
import { primaryWallet, useCircleClientForTests } from '../api/_auth'

function fakeKv() {
  const m = new Map<string, unknown>()
  return {
    get: async (k: string) => m.get(k) ?? null,
    set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && m.has(k)) return null; m.set(k, v); return 'OK' },
    del: async (k: string) => { m.delete(k); return 1 },
    incrby: async (k: string, n: number) => { const v = (Number(m.get(k)) || 0) + n; m.set(k, v); return v },
    decrby: async (k: string, n: number) => { const v = (Number(m.get(k)) || 0) - n; m.set(k, v); return v },
    getdel: async (k: string) => { const v = m.get(k) ?? null; m.delete(k); return v },
    lpush: async () => 1, ltrim: async () => 'OK',
  } as unknown as FeeKv & { set: (k: string, v: unknown) => Promise<unknown> }
}
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'

test('a card fee paid for a personal card cannot be spent on a business card, and the reverse', async () => {
  const kv = fakeKv()
  await kv.set(`cardfee:credit:${ME.toLowerCase()}`, 5_000_000)
  const biz = await spendFee(kv, ME, 'load1', 10, 'business')
  expect(biz.ok).toBe(false)
  expect((await spendFee(kv, ME, 'load1', 10)).ok).toBe(true)
  // A refund goes back to the account that paid.
  await refundFee(kv, ME, 'load1')
  expect((await spendFee(kv, ME, 'load2', 10, 'business')).ok).toBe(false)
  expect((await spendFee(kv, ME, 'load2', 10)).ok).toBe(true)
})

test('a fee quote made for one account cannot be claimed for the other', async () => {
  const kv = fakeKv()
  const q = await quoteFee(kv, ME, 10, undefined, 'business')
  const verify = async () => ({ ok: true as const, micro: BigInt(q.payMicro), blockTime: Math.floor(Date.now() / 1000) + 5 })
  const personal = await claimFee(kv, ME, q.quoteId, '0x' + 'a'.repeat(64), verify as never)
  expect(personal.ok).toBe(false)
  const business = await claimFee(kv, ME, q.quoteId, '0x' + 'a'.repeat(64), verify as never, [], 'business')
  expect(business.ok).toBe(true)
})

test('the main wallet is never the business wallet or the agent wallet, whatever order Circle lists them', async () => {
  const wallets = (order: string[]) => order.map(id => ({
    id, address: `0x${id.padEnd(40, '0')}`.slice(0, 42), blockchain: 'ARC', refId: id === 'biz' ? 'nan-business' : id === 'agent' ? 'agent' : undefined,
  }))
  for (const order of [['biz', 'main', 'agent'], ['agent', 'biz', 'main'], ['main', 'biz', 'agent']]) {
    useCircleClientForTests({ listWallets: async () => ({ data: { wallets: wallets(order) } }) })
    expect((await primaryWallet('token'))?.id).toBe('main')
  }
  useCircleClientForTests({ listWallets: async () => ({ data: { wallets: wallets(['biz']) } }) })
  expect(await primaryWallet('token')).toBeNull()
  useCircleClientForTests(null)
})

test('the business wallet an email or Google sign-in registered is one of the person\'s own wallets for the server', async () => {
  const { signedInCookie } = await import('./_signed-in')
  const { getCaller } = await import('../api/_caller')
  const store = new Map<string, unknown>()
  const kv = { get: async (k: string) => store.get(k) ?? null, set: async () => 'OK', del: async () => 1, incr: async () => 1, expire: async () => 1 }
  const BIZ = '0x9999999999999999999999999999999999999999'
  const cookie = signedInCookie(store, [ME], 'biz-owner')
  const req = { headers: { cookie, host: 'nanarc.xyz' } }
  expect((await getCaller(kv as never, req as never))?.wallets).toEqual([ME.toLowerCase()])
  store.set(`bizwallet:${ME.toLowerCase()}`, BIZ)
  expect((await getCaller(kv as never, req as never))?.wallets).toEqual([ME.toLowerCase(), BIZ])
  // Someone else's registration is not theirs.
  const other = { headers: { cookie: signedInCookie(store, ['0x1111111111111111111111111111111111111111'], 'other'), host: 'nanarc.xyz' } }
  expect((await getCaller(kv as never, other as never))?.wallets).toEqual(['0x1111111111111111111111111111111111111111'])
})
