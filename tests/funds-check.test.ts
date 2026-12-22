import { afterEach, expect, test } from 'bun:test'
import { runFundsChecks } from '../src/components/pages/AdminFundsCheck'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

test('flags a payout partner that is not connected', async () => {
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes('naira-ramp?action=status')) return reply({ success: true, configured: false, environment: 'none' })
    if (String(url).includes('action=quote')) return reply({ success: true, rate: 1500, source: 'market' })
    return reply({ success: true, configured: false })
  }) as unknown as typeof fetch
  const rows = await runFundsChecks()
  expect(rows.find(r => r.name.startsWith('Bank payouts'))?.level).toBe('fail')
  expect(rows.find(r => r.name === 'Payout rate')?.level).toBe('warn')
})

test('passes when live and the partner gives a rate', async () => {
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    if (u.includes('naira-ramp?action=status')) return reply({ success: true, configured: true, environment: 'live', minNgn: 1000, maxUsdc: 50000 })
    if (u.includes('action=quote')) return reply({ success: true, rate: 1500, source: 'partner' })
    if (u.includes('action=banks')) return reply({ success: true, banks: [{ name: 'A', code: '001' }] })
    if (u.includes('proxim-onramp')) return reply({ success: true, configured: true, minNgn: 1000, maxNgn: 500000, rate: 1480 })
    return reply({ success: true, configured: true, environment: 'live' })
  }) as unknown as typeof fetch
  const rows = await runFundsChecks()
  expect(rows.every(r => r.level === 'pass')).toBe(true)
})
