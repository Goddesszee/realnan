import { expect, test } from 'bun:test'
import { parseScanned } from '../src/components/pages/WalletPage'

const ADDR = '0x' + 'ab'.repeat(20)

test('a scanned code gives a wallet address or a Nαn name', () => {
  expect(parseScanned(ADDR)).toBe(ADDR)
  expect(parseScanned(`ethereum:${ADDR}@5042`)).toBe(ADDR)
  expect(parseScanned('@Zara')).toBe('@zara')
})

test('a Nαn pay link gives the name', () => {
  expect(parseScanned('https://nanarc.xyz/@zara')).toBe('@zara')
  expect(parseScanned('https://nanarc.xyz/@Zara?amount=5&note=lunch')).toBe('@zara')
  expect(parseScanned('https://nanarc.xyz/?nanpay=@ada')).toBe('@ada')
})

test('anything else is not accepted', () => {
  expect(parseScanned('https://example.com/@zara')).toBe('')
  expect(parseScanned('hello world')).toBe('')
})
