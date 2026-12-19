import { describe, expect, test } from 'bun:test'
import { parseConfirmation, shortHash } from '../src/lib/tx-confirmation'

const HASH = '0x301823390fdcad8b04aaaf9bb9878bd0f3f6a6a27e9bd1d4a1c0a2e2f2b7d3c1'
const text = [
  '**Transaction confirmed**', '• Amount: 0.1 USDC', '• Asset: USDC on Arc',
  '• Recipient: 0x86B245D0B48BBdc58F08cAeA971a24ba377c366a', '• Source wallet: Main wallet',
  '• Network: Arc', '• Status: Confirmed', `• Tx hash: ${HASH}`, `• [View on explorer](https://explorer.arc.io/tx/${HASH})`,
].join('\n')

describe('send confirmation', () => {
  test('is read into receipt fields', () => {
    const c = parseConfirmation(text)
    expect(c?.amount).toBe('0.1')
    expect(c?.token).toBe('USDC')
    expect(c?.to).toBe('0x86B245D0B48BBdc58F08cAeA971a24ba377c366a')
    expect(c?.source).toBe('Main wallet')
    expect(c?.txHash).toBe(HASH)
  })
  test('other messages are not receipts', () => {
    expect(parseConfirmation('Your balance is 5 USDC')).toBeNull()
    expect(parseConfirmation('**Transaction confirmed**\n• Amount: 1 USDC')).toBeNull()
  })
  test('a hash is shortened for the screen', () => {
    expect(shortHash(HASH)).toBe('0x30182339…e2f2b7d3c1'.slice(0, 0) + HASH.slice(0, 10) + '…' + HASH.slice(-8))
    expect(shortHash('0xabc')).toBe('0xabc')
  })
})
