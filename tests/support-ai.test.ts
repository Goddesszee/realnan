import { describe, expect, test } from 'bun:test'
import { supportAi } from '../api/_support-ai'

// With no AI key set, the assistant answers from the help content and hands over to a person when it cannot.
delete process.env.OPENAI_API_KEY
delete process.env.GROQ_API_KEY

describe('support assistant', () => {
  test('asking for a person hands over', async () => {
    const r = await supportAi([{ role: 'user', content: 'I want to talk to a live agent' }])
    expect(r.handoff).toBe(true)
  })
  test('a known question is answered from the help content', async () => {
    const r = await supportAi([{ role: 'user', content: 'What is the Bridge and how does bridging USDC work?' }])
    expect(r.handoff).toBe(false)
    expect(r.reply.length).toBeGreaterThan(20)
  })
  test('an unknown problem hands over', async () => {
    const r = await supportAi([{ role: 'user', content: 'zzz qqq' }])
    expect(r.handoff).toBe(true)
  })
  test('an empty chat just asks how to help', async () => {
    const r = await supportAi([])
    expect(r.handoff).toBe(false)
  })
})
