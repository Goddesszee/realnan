import { describe, expect, test } from 'bun:test'
import { activityScope, notBusiness, onlyActivity, onlyTasks, taskScope } from '../src/lib/scope'
import type { ActivityItem, RecurringTask } from '../src/store/appStore'

const act = (p: Partial<ActivityItem>): ActivityItem => ({ id: 'a', type: 'sent', description: '', amount: 1, sign: '-', timestamp: new Date(), status: 'confirmed', ...p })
const task = (p: Partial<RecurringTask>): RecurringTask => ({ id: 't', name: 'Rent', recipient: '0x1', amount: '1', active: true, frequency: 'monthly', runCount: 0, createdAt: '', ...p })

describe('scope', () => {
  test('activity belongs to exactly one space', () => {
    expect(activityScope(act({}))).toBe('personal')
    expect(activityScope(act({ agentInitiated: true }))).toBe('agent')
    expect(activityScope(act({ type: 'agent_purchase' }))).toBe('agent')
    expect(activityScope(act({ scope: 'business' }))).toBe('business')
    expect(activityScope(act({ scope: 'personal', agentInitiated: true }))).toBe('personal')
  })

  test('each list shows only its own space', () => {
    const all = [act({ id: 'p' }), act({ id: 'b', scope: 'business' }), act({ id: 'g', agentInitiated: true })]
    expect(onlyActivity(all, 'personal').map(a => a.id)).toEqual(['p'])
    expect(onlyActivity(all, 'business').map(a => a.id)).toEqual(['b'])
    expect(onlyActivity(all, 'agent').map(a => a.id)).toEqual(['g'])
  })

  test('recurring payments stay in their space, even with a wallet address as recipient', () => {
    const all = [task({ id: 'p' }), task({ id: 'b', workspace: 'business' }), task({ id: 'g', name: 'agent:Hosting' })]
    expect(taskScope(all[0])).toBe('personal')
    expect(onlyTasks(all, 'personal').map(t => t.id)).toEqual(['p'])
    expect(onlyTasks(all, 'business').map(t => t.id)).toEqual(['b'])
    expect(onlyTasks(all, 'agent').map(t => t.id)).toEqual(['g'])
  })

  test('the assistant never reads business records', () => {
    const all = [act({ id: 'p' }), act({ id: 'b', scope: 'business' }), act({ id: 'g', agentInitiated: true })]
    expect(notBusiness.activity(all).map(a => a.id)).toEqual(['p', 'g'])
    expect(notBusiness.tasks([task({ id: 'b', workspace: 'business' }), task({ id: 'p' })]).map(t => t.id)).toEqual(['p'])
  })
})
