import { describe, expect, test } from 'bun:test'
import { detectDirectAction } from '../src/lib/agent-intents'

const A = '0xCF81a5B4D6b205b6ba805b418388e388513eF9C2'
const name = (m: string) => (detectDirectAction(m)?.action as { action?: string } | undefined)?.action

describe('NAN AI recognises common tasks', () => {
  test('sending', () => {
    expect(name(`Send 5 USDC to ${A}`)).toBe('send_usdc')
    expect(name('Send 5 USDC to @ada')).toBe('send_usdc')
    expect(name('Send 5 USDC to John from my agent wallet')).toBe('agent_wallet_send')
  })
  test('swapping and bridging', () => {
    expect(name('Swap 5 USDC to EURC')).toBe('swap_start')
    expect(name('swap 5 usdc for eurc')).toBe('swap_start')
    expect(name('Bridge 5 USDC to Base')).toBe('bridge_start')
  })
  test('recurring payments', () => {
    expect(name(`Set up a recurring payment of 5 USDC weekly to ${A}`)).toBe('add_recurring')
  })
  test('asking for money', () => {
    expect(name('create a payment request for 20 usdc')).toBe('create_payment_request')
    expect(name('request 20 usdc from John')).toBe('create_payment_request')
    expect(name('Invoice Ada Obi 20 usdc')).toBe('create_payment_request')
    expect((detectDirectAction('request 20 usdc from John')?.action as { params: { payerName: string } }).params.payerName).toBe('John')
  })
  test('going to pages', () => {
    expect(name('open recurring')).toBe('navigate')
    expect(name('go to payroll')).toBe('navigate')
    expect(name('open the currency converter')).toBe('navigate')
  })
  test('questions are left to the assistant', () => {
    expect(detectDirectAction('how do I request 20 usdc from John')).toBeNull()
  })
})

describe('services question', () => {
  test('lists the services instead of a generic reply', () => {
    expect(name('What services are available on nan')).toBe('agent_service_search')
    expect(name('show me the services')).toBe('agent_service_search')
    expect(detectDirectAction('customer service hours')).toBeNull()
  })
})
