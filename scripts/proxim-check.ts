/**
 * proxim-check: tells you whether the Proxim connection is ready, in test or live mode.
 *
 *   bun run proxim:check            read-only checks
 *   bun run proxim:check --ping     also asks Proxim to send a test webhook to the URL set on the key
 *
 * It never moves money and never prints the key. The mode comes from the key itself:
 * a prx_test_ key is the sandbox, a prx_live_ key is live. Nothing else changes when you go live.
 */
import { normalizeCorridors } from '../src/lib/proxim-payouts'
import { ProximError, proximConfigured, proximEnvironment, proximRequest } from '../api/_proxim'
import { describeShape } from '../api/_proxim-global'

type Row = { name: string; ok: boolean; note: string }
const rows: Row[] = []
const add = (name: string, ok: boolean, note = '') => { rows.push({ name, ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  ${note}` : ''}`) }
const has = (...names: string[]) => names.some(n => !!process.env[n])

async function check(name: string, fn: () => Promise<string>) {
  try { add(name, true, await fn()) } catch (e) {
    add(name, false, e instanceof ProximError ? `${e.status} ${e.code}: ${e.message}` : e instanceof Error ? e.message : 'failed')
  }
}

const env = proximEnvironment()
console.log(`\nProxim readiness (${env === 'none' ? 'no key' : env === 'live' ? 'LIVE key' : 'sandbox key'})\n`)

add('PROXIM_API_KEY is set', proximConfigured(), proximConfigured() ? '' : 'add it to the server environment (never to the repo)')
add('Key is a prx_test_ or prx_live_ key', env !== 'none')
add('Redis is configured (orders, card access, webhook events)', has('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL', 'REDIS_KV_REST_API_URL', 'KV_REDIS_URL') && has('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN', 'REDIS_KV_REST_API_TOKEN'), 'needed for on/off-ramp orders')
add('Naira screens are on', process.env.VITE_NAIRA_RAMP !== 'off', process.env.VITE_NAIRA_RAMP === 'off' ? 'VITE_NAIRA_RAMP=off hides them' : '')

if (proximConfigured()) {
  await check('Key accepted (auth/me)', async () => {
    const d = (await proximRequest<Record<string, unknown>>('/auth/me')).data
    const scopes: unknown = d.scopes ?? (d.key as Record<string, unknown> | undefined)?.scopes 
    return Array.isArray(scopes) ? `scopes: ${scopes.join(', ')}` : ''
  })
  // What the key and your Proxim account are allowed to do, with no secrets printed.
  await check('Account details (auth/me)', async () => {
    const d = (await proximRequest<Record<string, unknown>>('/auth/me')).data
    const flat = Object.entries(d).filter(([k, v]) => ['string', 'number', 'boolean'].includes(typeof v) && !/key|secret|token|email|name|id$/i.test(k))
    const nested = Object.entries(d).filter(([, v]) => v && typeof v === 'object').flatMap(([k, v]) => Object.entries(v as Record<string, unknown>).filter(([kk, vv]) => ['string', 'number', 'boolean'].includes(typeof vv) && !/key|secret|token|email|name|id$/i.test(kk)).map(([kk, vv]) => [`${k}.${kk}`, vv] as const))
    return [...flat, ...nested].slice(0, 10).map(([k, v]) => `${k}=${String(v)}`).join(', ')
  })
  // A 403 here means the key lacks the scope, or your Proxim account has not reached the tier that product needs.
  const probe = async (name: string, path: string) => {
    try { await proximRequest(path); add(name, true) } catch (e) {
      if (e instanceof ProximError && (e.status === 401 || e.status === 403)) add(name, false, `${e.status} ${e.code}: ${e.message}`)
      else add(name, true, 'reachable')
    }
  }
  await probe('Scope: virtual cards (needs virtual_cards and an approved business tier)', '/global/cards/0')
  await probe('Scope: wallets', '/wallets/0/balance')
  await probe('Scope: naira on/off-ramp', '/offramp/rates')
  await probe('Scope: global payouts', '/global/corridors')
  // The real shape of a balance reply, so nothing has to be guessed: field names and types only, long digit strings hidden.
  await check('Balance reply fields (wallets/me/balance)', async () => {
    const d = (await proximRequest<Record<string, unknown>>('/wallets/me/balance')).data
    return describeShape(d).join('; ').slice(0, 600)
  })
  await check('Off-ramp: live USDC to NGN rate', async () => { await proximRequest('/offramp/rates'); return '' })
  await check('Naira banks list (bank picker)', async () => {
    const d = (await proximRequest<{ banks?: unknown[] }>('/naira/banks?search=gt')).data
    return `${Array.isArray(d.banks) ? d.banks.length : '?'} match(es) for "gt"`
  })
  await check('Send abroad: currencies and rails (global/corridors)', async () => {
    const list = normalizeCorridors((await proximRequest('/global/corridors')).data)
    if (!list.length) throw new Error('0 currencies understood: send the raw answer to the developer')
    return `${list.length} currencies, e.g. ${list.slice(0, 6).map(c => c.code).join(', ')}`
  })
  await check('Webhook delivery log reachable', async () => { await proximRequest('/webhooks/deliveries?limit=1'); return '' })
  // POST /wallets provisions a customer wallet, or returns the same one for an externalId it already knows, so this probe name is created once and then only resolved.
  // It is opt-in because the first run makes one (empty) wallet at Proxim. Only the shape is reported: no id, address or PIN is printed.
  if (process.argv.includes('--provision')) await check('Wallet provisioning (POST /wallets: negative userId, Arc address)', async () => {
    const d = (await proximRequest<Record<string, unknown>>('/wallets', { method: 'POST', body: { externalId: 'nan_check_probe' } })).data
    const root = d.wallet && typeof d.wallet === 'object' ? d.wallet as Record<string, unknown> : d
    const id = Number(String(root.userId ?? d.userId).replace(/\.0+$/, ''))
    if (!Number.isInteger(id) || id >= 0) throw new Error(`expected a negative userId, got ${Number.isFinite(id) ? 'a non-negative one' : 'none'}`)
    const addrs = (d.addresses ?? root.addresses) as Record<string, unknown> | undefined
    const arc = typeof addrs?.arc === 'string' && /^0x[0-9a-fA-F]{40}$/.test(addrs.arc)
    return `userId is negative; Arc address ${arc ? 'present' : 'missing (the app asks /wallets/:id/addresses for it)'}; networks: ${Object.keys(addrs ?? {}).join(', ') || 'none listed'}`
  })
  if (process.argv.includes('--ping')) await check('Webhook test ping sent', async () => { await proximRequest('/webhooks/test', { method: 'POST', body: {} }); return 'check the admin Proxim tab for a 200' })
}

const failed = rows.filter(r => !r.ok)
console.log(`\n${failed.length ? `${failed.length} check(s) need attention.` : 'All checks passed.'}`)
if (env === 'test') console.log('Sandbox key: orders and payouts are simulated. Swap in a prx_live_ key in Production when you go live.')
if (env === 'live') console.log('Live key: run the small live tests in docs/proxim-go-live.md before announcing.')
process.exit(failed.length ? 1 : 0)
