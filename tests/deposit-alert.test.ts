import { expect, test } from 'bun:test'

const store = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) },
  clear: () => store.clear(), key: () => null, get length() { return store.size },
} as Storage
const { depositAlert } = await import('../api/_proxim-webhook')
const { notifyNewDeposits } = await import('../src/lib/notify')
const { useAppStore } = await import('../src/store/appStore')

test('a deposit alert names the amount in its own currency, the sender and the account, and a business one says so', () => {
  const a = depositAlert({ currency: 'usd', amount: 250, senderName: 'Acme Ltd', senderBank: 'Chase' }, 'personal')
  expect(a?.title).toBe('You received $250.00')
  expect(a?.body).toContain('Deposit into your USD account')
  expect(a?.body).toContain('Acme Ltd, Chase')
  expect(depositAlert({ currency: 'NGN', amount: 5000 }, 'business')?.title).toMatch(/^Business: You received/)
  expect(depositAlert({ currency: 'USD', amount: 0 }, 'personal')).toBeNull()
  expect(depositAlert({ amount: 5 }, 'personal')).toBeNull()
})

test('new bank deposits are told once; what was already there when first seen is not', () => {
  const addr = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
  const count = () => useAppStore.getState().notifications.length
  const before = count()
  const row = (id: string, status = 'completed') => ({ id, code: 'EUR', kind: 'credit' as const, amount: 40, status, from: 'Anna' })
  notifyNewDeposits(addr, 'personal', [row('a'), row('b')])
  expect(count()).toBe(before) // the first look only remembers
  notifyNewDeposits(addr, 'personal', [row('a'), row('b'), row('c'), row('d', 'pending')])
  expect(count()).toBe(before + 1) // c is new; d is still pending
  notifyNewDeposits(addr, 'personal', [row('a'), row('b'), row('c'), row('d')])
  expect(count()).toBe(before + 2) // d landed
  notifyNewDeposits(addr, 'personal', [row('a'), row('b'), row('c'), row('d')])
  expect(count()).toBe(before + 2) // nothing new
  const n = useAppStore.getState().notifications[0]
  expect(n.workspace).toBe('personal')
  expect(n.title).toBe('You received €40.00')
  // The business keeps its own list.
  notifyNewDeposits(addr, 'business', [row('a')])
  notifyNewDeposits(addr, 'business', [row('a'), row('z')])
  expect(useAppStore.getState().notifications[0].workspace).toBe('business')
})
