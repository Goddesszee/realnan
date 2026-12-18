/**
 * Clean fake volume out of the admin ledger and rebuild stats from chain-verified transactions.
 *
 *   bun run scripts/cleanup-fake-ledger.ts            # dry run (default): prints what would change
 *   bun run scripts/cleanup-fake-ledger.ts --apply    # writes the changes
 *
 * Needs the production Redis credentials in the environment (KV_REST_API_URL / KV_REST_API_TOKEN).
 * What it does:
 *   1. Re-verifies every ledger entry on Arc. Entries with no hash, or a hash that does not verify, are removed.
 *      Verified entries keep the amount read from the chain.
 *   2. Removes obviously fake users (example.com emails, "canary"/"poc-" names, repeated-digit addresses).
 *   3. Rebuilds the stats counters from the verified entries only.
 * Back up first: this replaces `stats`, `u:txs`, `u:vol` and the per-day stats.
 */
import { getRedis } from '../api/_redis.js'
import { verifyArcTx, TX_HASH_RE } from '../api/_txverify.js'

const APPLY = process.argv.includes('--apply')
const kv = getRedis()
if (!kv) { console.error('Redis is not configured (KV_REST_API_URL / KV_REST_API_TOKEN).'); process.exit(1) }

interface Ledger { id: string; walletType: string; amount: number; type: string; timestamp: string; walletAddress: string; userEmail: string; description: string; txHash?: string; chain?: string; verified?: boolean }

const isFakeKey = (k: string) => {
  const s = k.toLowerCase()
  return s.endsWith('@example.com') || s.includes('canary') || s.startsWith('poc-') || /^0x([0-9a-f])\1{39}$/.test(s)
}
const dayOf = (iso: string) => new Date(iso).toISOString().slice(0, 10)

const ledger = (await kv.lrange<Ledger>('tx:ledger', 0, 1999)) ?? []
console.log(`Ledger entries: ${ledger.length}${ledger.length >= 2000 ? '  (WARNING: ledger is capped at 2000, older history is already gone)' : ''}`)

const kept: Ledger[] = []
let removed = 0, removedVolume = 0
for (const t of ledger) {
  const hash = String(t.txHash ?? '')
  const v = TX_HASH_RE.test(hash) && !isFakeKey(t.userEmail) && !isFakeKey(t.walletAddress)
    ? await verifyArcTx(hash, /^0x[0-9a-fA-F]{40}$/.test(t.walletAddress) ? t.walletAddress : '')
    : null
  if (v?.verified) { kept.push({ ...t, amount: v.amount, verified: true }); continue }
  removed++; removedVolume += Number(t.amount) || 0
  console.log(`  remove ${t.type.padEnd(18)} $${Number(t.amount).toFixed(2).padStart(12)}  ${t.userEmail}  ${hash ? hash.slice(0, 12) + '…' : '(no hash)'}`)
}
const keptVolume = kept.reduce((s, t) => s + t.amount, 0)
console.log(`\nKeep ${kept.length} verified entries ($${keptVolume.toFixed(2)}). Remove ${removed} entries ($${removedVolume.toFixed(2)}).`)

const users = (await kv.hgetall<Record<string, unknown>>('users')) ?? {}
const fakeUsers = Object.keys(users).filter(isFakeKey)
console.log(`Fake users to remove: ${fakeUsers.length}${fakeUsers.length ? '  ' + fakeUsers.join(', ') : ''}`)

if (!APPLY) { console.log('\nDry run only. Re-run with --apply to write these changes.'); process.exit(0) }

// 1. Ledger: replace with verified entries (list is newest-first)
await kv.del('tx:ledger')
if (kept.length) await kv.rpush('tx:ledger', ...kept)

// 2. Users + per-wallet history of fake accounts
for (const k of fakeUsers) {
  await kv.hdel('users', k); await kv.hdel('u:last', k)
  if (/^0x[0-9a-f]{40}$/i.test(k)) await kv.del(`activity:${k.toLowerCase()}`)
}
for (const key of (await kv.keys('active:*')) ?? []) for (const k of fakeUsers) await kv.srem(key, k)

// 3. Rebuild stats from verified entries
for (const key of (await kv.keys('stats:day:*')) ?? []) await kv.del(key)
await kv.del('stats'); await kv.del('u:txs'); await kv.del('u:vol')
for (const t of [...kept].reverse()) {
  const day = dayOf(t.timestamp)
  const uk = /^0x[0-9a-fA-F]{40}$/.test(t.walletAddress) && !t.userEmail.includes('@') ? t.walletAddress : t.userEmail
  await kv.hincrby('stats', 'txCount', 1)
  await kv.hincrby('stats', `type:${t.type}:count`, 1)
  await kv.hincrby(`stats:day:${day}`, 'txCount', 1)
  if (t.amount > 0) {
    await kv.hincrbyfloat('stats', 'volume', t.amount)
    await kv.hincrbyfloat('stats', t.walletType === 'agent' ? 'agentVolume' : 'mainVolume', t.amount)
    await kv.hincrbyfloat('stats', `type:${t.type}:volume`, t.amount)
    await kv.hincrbyfloat(`stats:day:${day}`, 'volume', t.amount)
  }
  if (uk && uk !== 'anonymous') {
    await kv.hincrby('u:txs', uk, 1)
    if (t.amount > 0) await kv.hincrbyfloat('u:vol', uk, t.amount)
  }
}
console.log('\nApplied. Stats rebuilt from verified transactions only.')
