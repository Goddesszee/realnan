import { describe, expect, test } from 'bun:test'
import { extractBalances } from '../src/lib/balance-text'

describe('balance card detection', () => {
  test('a services list is not a balance report', () => {
    const list = ['**Services your agent can pay for:**', '- **Perplexity Research**: Deep research. 0.002 USDC per request', '- **Brave Search**: Web search. Free', '', 'Open Agent Wallet, then Services.'].join('\n')
    expect(extractBalances(list)).toBeNull()
  })
  test('real balance replies still show the card', () => {
    expect(extractBalances('Main Wallet Balance: 12.5 USDC\nAgent Wallet Balance: 3 USDC')).toEqual({ main: '12.5', agent: '3' })
    expect(extractBalances('Your main wallet has **0.00 USDC** on Arc. Your Agent Wallet has **4.20 USDC**.')).toEqual({ main: '0.00', agent: '4.20' })
    expect(extractBalances('**Agent Wallet**\n• Balance: **7.00 USDC**\n• Address: `0xabc`')?.agent).toBe('7.00')
  })
  test('receipts and unrelated text are ignored', () => {
    expect(extractBalances('Sent 5 USDC to 0xabc from your agent wallet')).toBeNull()
    expect(extractBalances('Hello there')).toBeNull()
  })
})
