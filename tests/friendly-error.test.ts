import { describe, expect, test } from 'bun:test'
import { humanizeError } from '../src/lib/friendly-error'

describe('humanizeError', () => {
  test('a busy network node reads as a short wait', () => {
    const raw = 'Request exceeds defined limit. URL: https://rpc.mainnet.arc.io/ Request body: {"method":"eth_gasPrice"} Details: rate limit exceeded Version: viem@2.56.5'
    expect(humanizeError(new Error(raw))).toBe('The network is busy right now. Please wait a few seconds and try again.')
  })
  test('a failed permit read hides its details', () => {
    const raw = 'Permit generation failed: Failed to fetch EIP-2612 nonce for token 0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2: Read contract failed. No on-chain approval was sent'
    const out = humanizeError(new Error(raw))
    expect(out).toBe('The network was slow to respond. Nothing was sent. Please try again.')
    expect(out).not.toMatch(/0x|viem|nonce/i)
  })
  test('a cancelled signature is not an error to explain', () => {
    expect(humanizeError(new Error('User rejected the request.'))).toBe('You cancelled the request.')
  })
  test('long technical text falls back, short plain text is kept', () => {
    expect(humanizeError(new Error('x'.repeat(260)))).toBe('Something went wrong. Please try again.')
    expect(humanizeError(new Error('Insufficient balance to swap 5 USDC.'))).toBe('Insufficient balance to swap 5 USDC.')
  })
})
