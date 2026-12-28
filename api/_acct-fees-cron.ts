/**
 * api/_acct-fees-cron.ts - the daily run for non-naira account fees (Vercel Cron, reached through /api/misc?route=acct-fees).
 * It runs at 23:00 UTC, which is 00:00 in Nigeria, so a charge due on the 1st goes out at 12:00am on the 1st. It warns people two days before,
 * charges the accounts that are due, and closes the ones that could not be charged and hold no money. Cron calls it with `Authorization: Bearer <CRON_SECRET>`.
 */
import crypto from 'crypto'
import { ProximError, proximRequest } from './_proxim.js'
import { getRedis } from './_redis.js'
import { chargeFeeFirst, type FeeFirstKv } from './_nan-fee-first.js'
import { spendFee, type FeeKv } from './_card-fee.js'
import { readFiatBalances } from './_proxim-balance.js'
import { pushToWallet } from './_pushscan.js'
import { sendNanMail } from './_mailer.js'
import { sweepFeesToWallet } from './_fees-wallet.js'
import { ACCT_MONTHLY_FEE_MICRO, chargeDateText, runAcctFees, type AcctSub, type RunDeps, type SubKv } from './_acct-fees.js'

interface Req { method?: string; headers: Record<string, string | string[] | undefined> }
interface Res { status: (n: number) => { json: (b: unknown) => unknown } }

const accountEmail = async (kv: { get: <T>(k: string) => Promise<T | null> }, address: string): Promise<string> => {
  try {
    const uid = await kv.get<string>(`auth:wallet:${address.toLowerCase()}`)
    const user = uid ? await kv.get<{ email?: string }>(`auth:user:${uid}`) : null
    return user?.email ?? ''
  } catch { return '' }
}

export function messageFor(s: AcctSub, kind: 'notice' | 'charged' | 'failed' | 'closed'): { title: string; body: string } {
  const fee = `$${((s.monthlyMicro ?? ACCT_MONTHLY_FEE_MICRO) / 1e6).toFixed(2)}`
  if (kind === 'notice') return { title: `${s.currency} account fee on ${chargeDateText(s.nextChargeAt)}`, body: `Your ${s.currency} account costs ${fee} a month. We will charge it at 12:00am on ${chargeDateText(s.nextChargeAt)}. You can pay it from your wallet in Accounts, or keep enough in your account. To stop the charge, close the account in Accounts before then.` }
  if (kind === 'charged') return { title: `${s.currency} account fee charged`, body: `We charged ${fee} for your ${s.currency} account this month.` }
  if (kind === 'failed') return { title: `${s.currency} account fee not paid`, body: `We could not charge ${fee} for your ${s.currency} account. Add money to your account, pay it from your wallet in Accounts, or close the account.` }
  return { title: `${s.currency} account closed`, body: `We closed your ${s.currency} account because the ${fee} monthly fee could not be paid and the account had no money in it.` }
}

export function buildDeps(kv: NonNullable<ReturnType<typeof getRedis>>, now: number): RunDeps {
  return {
    kv: kv as unknown as SubKv,
    now,
    charge: async (s, cycle) => {
      try {
        // A payment the person made ahead from their wallet ("Pay from wallet" on the account) is used first.
        const spent = await spendFee(kv as unknown as FeeKv, s.address, `acctm_${s.kind}_${s.currency}_${cycle}`, 0, s.kind === 'business' ? 'business:acct' : 'acct', s.monthlyMicro ?? ACCT_MONTHLY_FEE_MICRO)
        if (spent.ok) return 'paid'
        await chargeFeeFirst(kv as unknown as FeeFirstKv, (body, key) => proximRequest('/transfers', { method: 'POST', body, idempotencyKey: key }), {
          gid: s.gid, attempt: `acctm_${s.kind}_${s.currency}_${cycle}`, feeMicro: s.monthlyMicro ?? ACCT_MONTHLY_FEE_MICRO, kind: 'acct',
        })
        return 'paid'
      } catch (e) {
        // Proxim is still converting held money to cover the fee: it finishes by itself, so this is neither paid nor missed.
        if (e instanceof ProximError && e.status === 202) return 'pending'
        return 'failed'
      }
    },
    balance: async s => {
      try {
        const r = (await proximRequest<Record<string, unknown>>(`/wallets/${s.gid}/balance?accountType=${s.kind}`)).data
        const v = readFiatBalances(r.fiatBalances)[s.currency]
        return typeof v === 'number' && Number.isFinite(v) ? v : (r.fiatBalances === undefined ? null : 0)
      } catch { return null }
    },
    notify: async (s, kind) => {
      try {
        const m = messageFor(s, kind)
        await pushToWallet(s.address, { title: m.title, body: m.body, workspace: s.kind }, `acct_${kind}_${s.kind}_${s.gid}_${s.currency}_${new Date(now).toISOString().slice(0, 7)}`)
        const to = await accountEmail(kv as never, s.address)
        if (to) await sendNanMail({ to, subject: m.title, html: `<p style="font-family:sans-serif;font-size:15px;line-height:1.6">${m.body}</p>`, text: m.body })
      } catch { /* telling the person never stops the run */ }
    },
  }
}

export async function handleAcctFeesCron(req: Req, res: Res): Promise<unknown> {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ success: false })
  const secret = (process.env.CRON_SECRET ?? '').trim()
  if (!secret) return res.status(503).json({ success: false, error: 'CRON_SECRET is not set' })
  const h = req.headers.authorization
  const got = Buffer.from(String(Array.isArray(h) ? h[0] : h ?? '')), want = Buffer.from(`Bearer ${secret}`)
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return res.status(401).json({ success: false })
  const kv = getRedis()
  if (!kv) return res.status(200).json({ success: true, skipped: 'no storage' })
  const accounts = await runAcctFees(buildDeps(kv, Date.now()))
  // Then everything the partner account has collected goes to the fee wallet in USDC (only when the server has the partner PIN).
  const sweep = await sweepFeesToWallet()
  return res.status(200).json({ success: true, ...accounts, feesSweep: sweep })
}
