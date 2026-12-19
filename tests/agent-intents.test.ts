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

describe('moving money between your own wallets', () => {
  const act = (m: string) => detectDirectAction(m)?.action as { action: string; params: { toAddress?: string; amount?: string } } | undefined
  test('funding the Agent Wallet from the main wallet', () => {
    for (const m of ['fund my agent wallet with 10 usdc', 'Send 10 USDC to my agent wallet', 'move 10 usdc from my main wallet to my agent wallet', 'can you top up my agent wallet with $10']) {
      expect(act(m)).toMatchObject({ action: 'send_usdc', params: { toAddress: '__self:agent__', amount: '10' } })
    }
  })
  test('taking money back out of the Agent Wallet', () => {
    for (const m of ['withdraw 5 usdc from my agent wallet', 'move 5 usdc from agent wallet to main wallet', 'send 5 usdc from my agent wallet to my main wallet']) {
      expect(act(m)).toMatchObject({ action: 'agent_wallet_send', params: { toAddress: '__self:main__', amount: '5' } })
    }
  })
  test('a send to a person from the Agent Wallet is not a wallet transfer', () => {
    expect(act('send 5 usdc to John from my agent wallet')).toMatchObject({ action: 'agent_wallet_send', params: { toAddress: 'John', amount: '5' } })
    expect(act('send 5 usdc from my agent wallet to John')).toMatchObject({ action: 'agent_wallet_send', params: { toAddress: 'John', amount: '5' } })
    expect(act(`pay 5 usdc to ${A} using my agent`)).toMatchObject({ action: 'agent_wallet_send' })
  })
  test('recurring payments can come from the Agent Wallet', () => {
    expect(name(`send 5 usdc to ${A} every week from my agent wallet`)).toBe('add_agent_recurring')
    expect(name(`send 5 usdc to ${A} every week`)).toBe('add_recurring')
  })
  test('questions about the Agent Wallet are answered directly', () => {
    expect(name('what is my agent wallet balance')).toBe('agent_wallet_balance')
    expect(detectDirectAction('how do I fund my agent wallet')).toBeNull()
  })
})

describe('naira to a bank account', () => {
  const nav = (m: string) => detectDirectAction(m)?.action as { action: string; params: { page: string } } | undefined
  test('opens the Send to bank screen', () => {
    for (const m of ['send 50000 naira to GTBank 0123456789', 'cash out to naira', 'I want to send ₦20,000 to my mum', 'withdraw naira to my bank']) {
      expect(nav(m)).toMatchObject({ action: 'navigate', params: { page: 'cashout' } })
    }
  })
  test('questions and USDC sends are not affected', () => {
    expect(detectDirectAction('what is the naira rate today')).toBeNull()
    expect(name(`send 5 usdc to ${A}`)).toBe('send_usdc')
  })
})
