import { expect, test } from 'bun:test'
import { isOpenFeeWaived, openFeeFreeForAll, waivedEmails } from '../api/_acct-fee-waiver'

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

test('while the fee is off everyone is waived, and the setting brings it back', async () => {
  expect(openFeeFreeForAll(undefined)).toBe(true)
  expect(openFeeFreeForAll('')).toBe(true)
  expect(openFeeFreeForAll('false')).toBe(false)
  expect(openFeeFreeForAll('0')).toBe(false)
  const kv = store({}, {})
  expect(await isOpenFeeWaived(kv, OTHER, '', true)).toBe(true)
})
