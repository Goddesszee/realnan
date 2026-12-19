import { describe, expect, test } from 'bun:test'
import { mergeChat, trimForSync } from '../src/lib/chat-sync'
import type { AgentMessage } from '../src/store/appStore'

const m = (id: string, t: number, role: 'user' | 'agent' = 'user'): AgentMessage => ({ id, role, content: id, timestamp: new Date(t) })

describe('chat sync', () => {
  test('first time on a device keeps both chats, oldest first', () => {
    const out = mergeChat([m('a', 3), m('b', 1)], [m('c', 2), m('a', 3)], 0)
    expect(out.map(x => x.id)).toEqual(['b', 'c', 'a'])
  })
  test('after syncing, the saved chat wins and new local messages are kept', () => {
    const out = mergeChat([m('old', 10), m('new', 200)], [m('r1', 20), m('r2', 30)], 100)
    expect(out.map(x => x.id)).toEqual(['r1', 'r2', 'new'])
  })
  test('a chat cleared elsewhere does not come back', () => {
    const out = mergeChat([m('old1', 10), m('old2', 20)], [m('fresh', 150)], 100)
    expect(out.map(x => x.id)).toEqual(['fresh'])
  })
  test('only the latest messages are sent', () => {
    const many = Array.from({ length: 100 }, (_, i) => m(`m${i}`, i))
    expect(trimForSync(many).length).toBe(60)
    expect(trimForSync(many)[59].id).toBe('m99')
  })
})
