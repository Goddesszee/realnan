import { beforeEach, expect, test } from 'bun:test'

// A tiny localStorage, because the tests run outside a browser.
const mem = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) },
  clear: () => mem.clear(), key: () => null, length: 0,
} as Storage
const { getKind, setKind, subscribeKind } = await import('../src/lib/proxim-customer')

const A = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const B = '0x00000000000000000000000000000000000000aa'
beforeEach(() => { setKind(A, 'personal'); setKind(B, 'personal'); mem.clear() })

test('everyone starts on the personal workspace', () => {
  expect(getKind(A)).toBe('personal')
})

test('switching changes the open workspace for that wallet only, and tells every screen', () => {
  let heard = 0
  const off = subscribeKind(() => { heard++ })
  setKind(A, 'business')
  expect(getKind(A)).toBe('business')
  expect(getKind(B)).toBe('personal')
  expect(getKind(A.toUpperCase().replace('0X', '0x'))).toBe('business')
  setKind(A, 'personal')
  expect(getKind(A)).toBe('personal')
  expect(heard).toBe(2)
  off()
})

test('the choice is saved on this device, so a reload stays in the same workspace', () => {
  setKind(A, 'business')
  expect(mem.get(`nan_workspace:${A.toLowerCase()}`)).toBe('business')
  setKind(A, 'personal')
  expect(mem.has(`nan_workspace:${A.toLowerCase()}`)).toBe(false)
})
