import { beforeEach, expect, test } from 'bun:test'

// A tiny stand-in for the browser's storage, so the store can keep its state the way it does on a phone.
const mem = new Map<string, string>()
const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) }, clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size } }
Object.assign(globalThis, { localStorage: storage, sessionStorage: storage })
const { useAppStore } = await import('../src/store/appStore')

const ANA = { email: 'ana@example.com', uid: 'u-ana', walletAddress: '0x1111111111111111111111111111111111111111' }
const BOLA = { email: 'bola@example.com', uid: 'u-bola', walletAddress: '0x2222222222222222222222222222222222222222' }
const st = () => useAppStore.getState()

beforeEach(() => { mem.clear(); st().logout() })

test('another account signing in after the first one signed out starts with nothing of the first one\'s', async () => {
  st().setAuth(ANA)
  st().addContact({ address: '0x3333333333333333333333333333333333333333', name: 'Chidi' })
  expect(st().contacts.length).toBe(1)
  st().logout()
  st().setAuth(BOLA)
  expect(st().contacts.length).toBe(0)
})

test('another account signing in after the session simply ended (no log out) does not see the first one\'s data', async () => {
  st().setAuth(ANA)
  st().addContact({ address: '0x3333333333333333333333333333333333333333', name: 'Chidi' })
  st().setAuth(null)
  expect(st().contacts.length).toBe(1) // kept for its owner
  st().setAuth(BOLA)
  expect(st().contacts.length).toBe(0)
  expect(st().ownerIds).toContain('u-bola')
})

test('the same account signing back in keeps its own data', async () => {
  st().setAuth(ANA)
  st().addContact({ address: '0x3333333333333333333333333333333333333333', name: 'Chidi' })
  st().setAuth(null)
  st().setAuth({ ...ANA, circleWalletAddress: '0x4444444444444444444444444444444444444444' })
  expect(st().contacts.length).toBe(1)
})

test('queued sends, saved recipients and the open workspace of the first account are cleared when another signs in', async () => {
  st().setAuth(ANA)
  mem.set('nan-send-queue-v1', '[{"to":"0xabc"}]'); mem.set('nan_bank_recents', '[{"name":"x"}]'); mem.set('nan_lang', 'fr')
  st().logout()
  await new Promise(r => setTimeout(r, 30))
  expect(mem.has('nan-send-queue-v1')).toBe(false)
  expect(mem.has('nan_bank_recents')).toBe(false)
  expect(mem.get('nan_lang')).toBe('fr') // a phone setting, not the person's
})
