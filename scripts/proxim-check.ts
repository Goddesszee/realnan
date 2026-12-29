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
import { takeSnapshot } from '../api/_proxim-watch'
import { PARTNER_BRIDGE_BPS, PARTNER_BRIDGE_FLAT_USD, PARTNER_CREATE_REUSABLE_USD, PARTNER_LOAD_BPS, PARTNER_LOAD_MIN_USD } from '../src/lib/proxim-schedule'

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
  // The compliance tier decides which products open: naira_only unlocks the naira rails, global (Business KYB) adds the other currencies, global payouts and cards.
  await check('Compliance tier (auth/me)', async () => {
    const d = (await proximRequest<{ environment?: string; compliance?: { tier?: string; nairaEnabled?: boolean; globalEnabled?: boolean } }>('/auth/me')).data
    const c = d.compliance ?? {}
    if (!c.tier) throw new Error('Proxim did not report a compliance tier')
    return `${d.environment ?? '?'}: tier=${c.tier}, naira=${c.nairaEnabled === true ? 'on' : 'off'}, global=${c.globalEnabled === true ? 'on' : 'off'}${c.tier === 'unverified' ? ' (nothing opens until Naira KYC or Business KYB is approved)' : ''}`
  })
  // Everything a customer needs to open a global (USD, GBP, EUR, CAD, AED...) account: the developer account must be at the `global` tier (approved Business KYB),
  // and the key needs the wallets, onramp, global_payouts and virtual_cards features. Without the tier, Proxim refuses every customer's identity check and account with 403.
  await check('Customers can open global accounts (tier and key features)', async () => {
    const d = (await proximRequest<{ compliance?: { tier?: string; globalEnabled?: boolean }; scopes?: unknown; key?: { scopes?: unknown } }>('/auth/me')).data
    const tier = d.compliance?.tier, enabled = d.compliance?.globalEnabled === true
    const scopes = [d.scopes, d.key?.scopes].find(Array.isArray) as string[] | undefined
    const lacking = scopes ? ['wallets', 'onramp', 'global_payouts', 'virtual_cards'].filter(x => !scopes.includes(x)) : []
    const problems: string[] = []
    if (tier !== 'global' || !enabled) problems.push(`the developer account is at tier "${tier ?? 'unknown'}": finish Business KYB at proximfi.xyz/developer (Compliance) so customers can be verified for global accounts`)
    if (lacking.length) problems.push(`the key lacks: ${lacking.join(', ')}`)
    if (problems.length) throw new Error(problems.join('; '))
    return 'tier global, key features present'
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
  // The key's own markup. Per-request `markupBps` is only described in Proxim's prose docs, not in its OpenAPI schema, so a request-level markup can be ignored
  // without an error. NAN therefore takes its payout, card and network fees itself (transfer first) and uses `markupBps` only for the naira deposit/payout percentage.
  await check('Key markup (auth/me markupBps)', async () => {
    const d = (await proximRequest<Record<string, unknown>>('/auth/me')).data
    const bps = Number(d.markupBps ?? (d.key as Record<string, unknown> | undefined)?.markupBps)
    if (!Number.isFinite(bps)) return 'not reported by Proxim'
    return `${bps} bps (${(bps / 100).toFixed(2)}%); NAN sends its own naira markup per request, so a key default above 0 may stack on top of it: keep it at 0 unless that is intended`
  })
  // Proxim's published wholesale schedule against what the screens show people before they pay.
  await check('Fee schedule matches the screens (GET /fees)', async () => {
    const r = await fetch(`${process.env.PROXIM_BASE_URL?.trim() || 'https://proximfi.xyz/api/v1'}/fees`, { signal: AbortSignal.timeout(8000) })
    const j = await r.json() as { schedule?: { rails?: Array<Record<string, unknown>> } }
    const rails = new Map((j.schedule?.rails ?? []).map(x => [String(x.id), x]))
    const off: string[] = []
    const card = rails.get('virtual_cards'), bridge = rails.get('bridge'), payouts = rails.get('global_payouts'), naira = rails.get('naira_offramp')
    if (card && (Number(card.reusableIssueUsd) !== PARTNER_CREATE_REUSABLE_USD || Number(card.loadBps) !== PARTNER_LOAD_BPS || Number(card.loadMinUsd) !== PARTNER_LOAD_MIN_USD)) off.push('cards')
    if (bridge && (Number(bridge.flatUsd) !== PARTNER_BRIDGE_FLAT_USD || Number(bridge.bps) !== PARTNER_BRIDGE_BPS)) off.push('bridge')
    if (payouts && (Number(payouts.bps) !== 60 || Number(payouts.minUsd) !== 0.5)) off.push('global payouts')
    if (naira && (Number(naira.bps) !== 50 || Number(naira.capNgn) !== 500)) off.push('naira payouts')
    if (off.length) throw new Error(`Proxim's schedule changed for: ${off.join(', ')}. Update src/lib/proxim-schedule.ts and the screens that show these fees`)
    return `${rails.size} rails, same as the screens`
  })
  // NAN BOT watches these same public pages hourly and messages the owner when Proxim changes its API, webhook events, prices or guides.
  await check('Proxim change watch can read the public API, prices and guides', async () => {
    const s = await takeSnapshot()
    return `${s.ops.length} API calls, ${s.events.length} webhook events, ${Object.keys(s.fees).length} price fields, ${Object.keys(s.docs).length} guides (API ${s.version || '?'})`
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
