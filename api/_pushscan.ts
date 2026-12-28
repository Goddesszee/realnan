/**
 * api/_pushscan.ts — send a phone alert when someone receives USDC (or a protected order) on Arc.
 *
 * Browsers register a web-push subscription under `push:<wallet>` (see the push-subscribe route in misc.ts).
 * This scan reads the newest Arc blocks, finds USDC transfers and new protected orders addressed to a wallet that
 * has a subscription, and pushes a notification to it. It is cheap to call often: a short lock stops overlapping
 * runs, a cursor in Redis means each block range is read once, and a per-transaction key stops duplicates.
 *
 * It is triggered (1) right after any verified transaction is recorded (tx-track) and (2) by any scheduler that
 * calls /api/push-scan. It never reads from block 0: the first run starts at the current block, and a long gap
 * is skipped forward so one run reads at most MAX_RANGE blocks.
 */
import webpush from 'web-push'
import { toEventSelector } from 'viem'
import { getRedis } from './_redis.js'
import { rpc, USDC_ARC } from './_txverify.js'
import { ESCROW_ADDRESS } from './_escrow.js'

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // arc-studio-allow-onchain-literal
const ORDER_CREATED_TOPIC = toEventSelector('OrderCreated(uint256,address,address,uint256,uint256,uint256)')

/** Largest block range read in one run. A wider range was rate limited by the public endpoint when measured (2000 worked). */
const MAX_RANGE = 2000
/** Dust below this does not alert, so nobody can spam a wallet with tiny transfers. */
const MIN_ALERT_USDC = 0.01
const MAX_RECIPIENTS = 400
const MAX_SENDS = 200
/** A busy wallet gets at most this many alerts per run, so a burst of transfers is not a flood of notifications. */
const MAX_PER_RECIPIENT = 3
const SEEN_TTL = 60 * 60 * 24 * 7

interface RpcLog { address: string; topics: string[]; data: string; transactionHash: string; logIndex?: string }
interface Alert { to: string; title: string; body: string; txHash: string; amount: number; from: string }

const topicAddr = (t: string | undefined) => (t ? '0x' + t.slice(-40).toLowerCase() : '')
const shortAddr = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : 'someone')
const usd = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const hexNum = (v: string) => Number(BigInt(v))
const orderRef = (id: bigint) => `NAN-${id.toString().padStart(6, '0')}`

export function pushConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
}

export interface ScanResult { ok: boolean; skipped?: string; from?: number; to?: number; alerts?: number; sent?: number }

export async function scanAndPush(): Promise<ScanResult> {
  if (!pushConfigured()) return { ok: true, skipped: 'vapid_not_configured' }
  const kv = getRedis()
  if (!kv) return { ok: true, skipped: 'storage_not_configured' }

  // One scan at a time; others return immediately.
  const gotLock = await kv.set('pushscan:lock', 1, { nx: true, ex: 20 })
  if (gotLock === null) return { ok: true, skipped: 'busy' }

  try {
    const head = hexNum(await rpc('eth_blockNumber', []) as string)
    const lastRaw = await kv.get<number>('pushscan:last')
    if (lastRaw === null || lastRaw === undefined) {
      // First run: start from now. Never walk the chain from the beginning.
      await kv.set('pushscan:last', head)
      return { ok: true, skipped: 'cursor_started', to: head }
    }
    const last = Number(lastRaw)
    if (head <= last) return { ok: true, skipped: 'no_new_blocks', to: head }
    const from = Math.max(last + 1, head - MAX_RANGE + 1)
    const range = { fromBlock: '0x' + from.toString(16), toBlock: '0x' + head.toString(16) }

    const transfers = await rpc('eth_getLogs', [{ ...range, address: USDC_ARC, topics: [TRANSFER_TOPIC] }]) as RpcLog[]
    const orders = ESCROW_ADDRESS
      ? await rpc('eth_getLogs', [{ ...range, address: ESCROW_ADDRESS, topics: [ORDER_CREATED_TOPIC] }]) as RpcLog[]
      : []
    // Only move the cursor once both reads worked, so a failed read is retried instead of skipped.
    await kv.set('pushscan:last', head)

    const alerts: Alert[] = []
    for (const l of transfers) {
      if (l.topics.length < 3) continue
      const from_ = topicAddr(l.topics[1]), to = topicAddr(l.topics[2])
      const amount = Number(BigInt(l.data && l.data !== '0x' ? l.data : '0x0')) / 1e6
      if (!to || to === from_ || amount < MIN_ALERT_USDC) continue
      alerts.push({ to, title: `You received ${usd(amount)} USDC`, body: `From ${shortAddr(from_)}`, txHash: l.transactionHash, amount, from: from_ })
    }
    for (const l of orders) {
      if (l.topics.length < 4) continue
      const buyer = topicAddr(l.topics[2]), merchant = topicAddr(l.topics[3])
      const amount = Number(BigInt('0x' + l.data.slice(2, 66))) / 1e6
      const ref = orderRef(BigInt(l.topics[1]))
      if (!merchant) continue
      alerts.push({ to: merchant, title: `New protected order: $${usd(amount)}`, body: `${ref} · held safely until the buyer confirms.`, txHash: l.transactionHash, amount, from: buyer })
    }
    if (alerts.length === 0) return { ok: true, from, to: head, alerts: 0, sent: 0 }

    webpush.setVapidDetails(process.env.VAPID_CONTACT || 'https://nanarc.xyz', process.env.VAPID_PUBLIC_KEY as string, process.env.VAPID_PRIVATE_KEY as string)

    // Which recipients have a phone subscribed?
    const recipients = [...new Set(alerts.map(a => a.to))].slice(0, MAX_RECIPIENTS)
    const subsList = await Promise.all(recipients.map(r => kv.get<string[]>(`push:${r}`).catch(() => null)))
    const subs = new Map(recipients.map((r, i) => [r, subsList[i] ?? []]))

    let sent = 0
    const perRecipient = new Map<string, number>()
    for (const a of alerts) {
      if (sent >= MAX_SENDS) break
      const list = subs.get(a.to) ?? []
      if (list.length === 0) continue
      if ((perRecipient.get(a.to) ?? 0) >= MAX_PER_RECIPIENT) continue
      // One alert per transaction and recipient.
      const fresh = await kv.set(`pushed:${a.txHash}:${a.to}:${a.title.startsWith('New') ? 'order' : 'pay'}`, 1, { nx: true, ex: SEEN_TTL })
      if (fresh === null) continue
      perRecipient.set(a.to, (perRecipient.get(a.to) ?? 0) + 1)
      const payload = JSON.stringify({ type: 'payment', title: a.title, body: a.body, txHash: a.txHash, amount: a.amount, from: a.from })
      const dead: string[] = []
      for (const raw of list) {
        try { await webpush.sendNotification(JSON.parse(raw) as webpush.PushSubscription, payload); sent++ }
        catch (e) {
          const status = (e as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) dead.push(raw)
        }
      }
      if (dead.length > 0) {
        const keep = list.filter(s => !dead.includes(s))
        subs.set(a.to, keep)
        await kv.set(`push:${a.to}`, keep, { ex: 60 * 60 * 24 * 90 }).catch(() => null)
      }
    }
    return { ok: true, from, to: head, alerts: alerts.length, sent }
  } catch (e) {
    console.error('[pushscan] failed:', e instanceof Error ? e.message : e)
    return { ok: false, skipped: 'error' }
  } finally {
    await kv.del('pushscan:lock').catch(() => null)
  }
}

/**
 * Sends one phone alert to every device a wallet has subscribed, once per `dedupeKey`. Used for money that does not move on the chain
 * (a bank deposit), so it needs no block scan. Returns how many devices were reached. Never throws.
 */
export async function pushToWallet(address: string, msg: { title: string; body: string; amount?: number; workspace?: 'personal' | 'business' }, dedupeKey: string): Promise<number> {
  try {
    if (!pushConfigured()) return 0
    const kv = getRedis()
    if (!kv || !/^0x[0-9a-fA-F]{40}$/.test(address)) return 0
    const to = address.toLowerCase()
    const list = (await kv.get<string[]>(`push:${to}`).catch(() => null)) ?? []
    if (list.length === 0) return 0
    if ((await kv.set(`pushed:${dedupeKey}:${to}`, 1, { nx: true, ex: SEEN_TTL })) === null) return 0
    webpush.setVapidDetails(process.env.VAPID_CONTACT || 'https://nanarc.xyz', process.env.VAPID_PUBLIC_KEY as string, process.env.VAPID_PRIVATE_KEY as string)
    const payload = JSON.stringify({ type: 'payment', title: msg.title, body: msg.body, txHash: dedupeKey, amount: msg.amount ?? '', workspace: msg.workspace })
    const dead: string[] = []
    let sent = 0
    for (const raw of list) {
      try { await webpush.sendNotification(JSON.parse(raw) as webpush.PushSubscription, payload); sent++ } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) dead.push(raw)
      }
    }
    if (dead.length > 0) await kv.set(`push:${to}`, list.filter(s => !dead.includes(s)), { ex: 60 * 60 * 24 * 90 }).catch(() => null)
    return sent
  } catch { return 0 }
}

/** Runs a scan but never waits longer than `ms`, so the request that triggered it is not held up. */
export async function scanSoon(ms = 5000): Promise<void> {
  await Promise.race([scanAndPush().catch(() => null), new Promise(r => setTimeout(r, ms))])
}
