import { describe, expect, test } from 'bun:test'
import { buildNewUserWelcome, buildReturningGreeting, firstName, greetingWord } from '../src/lib/agent-greeting'

describe('Nαn AI greetings', () => {
  test('time of day', () => {
    expect(greetingWord(8)).toBe('Good morning')
    expect(greetingWord(14)).toBe('Good afternoon')
    expect(greetingWord(21)).toBe('Good evening')
  })
  test('names', () => {
    expect(firstName('ada obi')).toBe('Ada')
    expect(firstName('@zee')).toBe('Zee')
    expect(firstName('0xCF81a5B4D6b205b6ba805b418388e388513eF9C2')).toBe('')
  })
  test('returning users hear their balances', () => {
    const t = buildReturningGreeting({ name: 'Ada Obi', hour: 9, mainBalance: 12, agentProvisioned: true, agentBalance: 3 })
    expect(t).toContain('Welcome back, Ada!')
    expect(t).toContain('12.00 USDC')
    expect(t).toContain('Agent Wallet has 3.00 USDC')
    expect(buildReturningGreeting({ hour: 9, mainBalance: 0, agentProvisioned: false, agentBalance: 0 })).not.toContain('Agent Wallet has')
  })
  test('new users get a welcome card', () => {
    expect(buildNewUserWelcome('Ada').title).toBe("Hi Ada, I'm Nαn AI")
    expect(buildNewUserWelcome().title).toBe("Hi, I'm Nαn AI")
  })
})
