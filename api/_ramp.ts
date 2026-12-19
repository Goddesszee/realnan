/**
 * api/_ramp.ts - the "send USDC, the receiver gets naira" backend, behind /api/naira-ramp (see misc.ts).
 *
 *   GET  ?action=status               is a payout partner connected, and the limits
 *   GET  ?action=banks                Nigerian banks the partner can pay
 *   POST ?action=verify               { institution, accountIdentifier } -> account holder name
 *   POST ?action=quote                { amountUsdc | amountNgn } -> rate and both amounts
 *   POST ?action=create               makes the payout order and returns the deposit address
 *   GET  ?action=order&id=&address=   one order, refreshed from the partner while it is still open
 *   GET  ?action=orders&address=      this wallet's recent orders
 *   POST ?action=webhook              partner status pushes (the order is re-read from the partner, never trusted)
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { kycFreeUsdc, kycNeeded, loadKyc, publicKyc, submitKyc, kycProviderName } from './_kyc.js'
import {
  paycrestConfigured, listBanks, resolveAccountName, payoutRate, createOrder, fetchOrder, phaseOf,
  signatureMatches, RAMP_NETWORK, type PcOrder, type RampPhase,
} from './_paycrest.js'

const ADDR = /^0x[0-9a-fA-F]{40}$/
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : NaN }
const envNum = (name: string, fallback: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : fallback }

const MIN_NGN = () => envNum('RAMP_MIN_NGN', 500)
const MAX_USDC = () => envNum('RAMP_MAX_USDC', 50_000)
const DAILY_USDC = () => envNum('RAMP_DAILY_USDC', 250_000)

export interface RampOrder {
  id: string
  address: string
  status: string
  phase: RampPhase
  network: string
  receiveAddress: string
  validUntil: string
  amountToTransfer: string
  amountUsdc: string
  naira: string
  rate: string
  institution: string
  bankName: string
  accountLast4: string
  accountName: string
  paymentReference: string | null
  createdAt: number
  updatedAt: number
}

const key = (id: string) => `ramp:order:${id}`
const TTL = 60 * 60 * 24 * 30

async function loadOrder(id: string): Promise<RampOrder | null> {
  const kv = getRedis(); if (!kv) return null
  const raw = await kv.get<unknown>(key(id))
  if (!raw) return null
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as RampOrder
}

async function saveOrder(o: RampOrder): Promise<void> {
  const kv = getRedis(); if (!kv) return
  await kv.set(key(o.id), JSON.stringify(o), { ex: TTL })
}

function applyPartner(o: RampOrder, p: PcOrder): RampOrder {
  return {
    ...o,
    status: p.status || o.status,
    phase: phaseOf(p.status || o.status),
    paymentReference: p.paymentReference ?? o.paymentReference,
    updatedAt: Date.now(),
  }
}

const OPEN: RampPhase[] = ['awaiting_deposit', 'processing', 'refunding']

async function refresh(o: RampOrder): Promise<RampOrder> {
  if (!OPEN.includes(o.phase)) return o
  const r = await fetchOrder(o.id)
  if (!r.ok || !r.data) return o
  const next = applyPartner(o, r.data)
  if (next.status !== o.status || next.paymentReference !== o.paymentReference) await saveOrder(next)
  return next
}

function clientIp(req: VercelRequest): string {
  const f = req.headers['x-forwarded-for']
  return (Array.isArray(f) ? f[0] : f ?? '').split(',')[0].trim() || 'unknown'
}

/** One more call in this window? false when the limit is already used up. */
async function allow(bucket: string, max: number, seconds: number): Promise<boolean> {
  const kv = getRedis(); if (!kv) return true
  const k = `ramp:rl:${bucket}`
  const n = await kv.incr(k)
  if (n === 1) await kv.expire(k, seconds)
  return n <= max
}

const fail = (res: VercelResponse, status: number, error: string) => res.status(status).json({ success: false, error })

let marketCache: { at: number; rate: number } | null = null
/** Live USD to NGN market rate (no key needed). Cached for a minute. */
async function marketRate(): Promise<number | null> {
  if (marketCache && Date.now() - marketCache.at < 60_000) return marketCache.rate
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000) })
    const j = await r.json() as { result?: string; rates?: { NGN?: number } }
    const n = Number(j.rates?.NGN)
    if (j.result === 'success' && Number.isFinite(n) && n > 0) { marketCache = { at: Date.now(), rate: n }; return n }
  } catch { /* fall through */ }
  return marketCache?.rate ?? null
}

const PREVIEW_BANKS = ['Access Bank', 'Ecobank', 'Fidelity Bank', 'First Bank', 'FCMB', 'GTBank', 'Kuda', 'Moniepoint', 'OPay', 'PalmPay', 'Polaris Bank', 'Stanbic IBTC', 'Sterling Bank', 'UBA', 'Union Bank', 'Wema Bank', 'Zenith Bank']

export async function handleRamp(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query.action ?? req.body?.action ?? '')
  const body = (req.body ?? {}) as Record<string, unknown>

  if (action === 'status') {
    return res.status(200).json({ success: true, configured: paycrestConfigured(), network: RAMP_NETWORK, minNgn: MIN_NGN(), maxUsdc: MAX_USDC(), kycFreeUsdc: kycFreeUsdc(), kycProvider: kycProviderName() })
  }

  // Webhooks arrive before anything else is checked. The payload is only used to find the order; its state
  // is always re-read from the partner with our own key, so a forged call cannot change an order.
  if (action === 'webhook') {
    const data = (body.data ?? {}) as { id?: string }
    const id = typeof data.id === 'string' ? data.id : ''
    if (!id || !(await allow(`wh:${id}`, 60, 3600))) return res.status(200).json({ success: true })
    const raw = JSON.stringify(req.body ?? {})
    const signed = signatureMatches(raw, req.headers['x-paycrest-signature'] as string | undefined)
    const o = await loadOrder(id)
    if (o) {
      const r = await fetchOrder(id)
      if (r.ok && r.data) await saveOrder(applyPartner(o, r.data))
    }
    return res.status(200).json({ success: true, signed })
  }

  // Until the payout partner is connected, show the screen with a sample bank list and the live rate
  // so people can see what is coming. Nothing can be paid out in this state.
  if (!paycrestConfigured() && action === 'banks') {
    const banks = PREVIEW_BANKS.map(name => ({ name, code: name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12) }))
    return res.status(200).json({ success: true, banks, preview: true })
  }
  if (action === 'quote') {
    const usdc = num(body.amountUsdc), ngn = num(body.amountNgn)
    if (!(usdc > 0) && !(ngn > 0)) return fail(res, 400, 'Enter an amount.')
    const probe = usdc > 0 ? usdc : 50
    // The partner's own payout rate when it answers; otherwise the live market rate, so the screen always has a number
    const partnerRate = await payoutRate(probe)
    const rate = partnerRate ?? await marketRate()
    if (!rate) return fail(res, 502, 'The exchange rate is not available right now. Please try again.')
    const amountUsdc = usdc > 0 ? usdc : ngn / rate
    const amountNgn = ngn > 0 ? ngn : usdc * rate
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ success: true, rate, source: partnerRate ? 'partner' : 'market', at: Date.now(), amountUsdc: Number(amountUsdc.toFixed(6)), amountNgn: Math.round(amountNgn), minNgn: MIN_NGN(), maxUsdc: MAX_USDC() })
  }

  if (!paycrestConfigured()) return fail(res, 503, 'Naira payouts are not switched on yet.')

  if (action === 'banks') {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    const kv = getRedis()
    const ck = 'ramp:banks:NGN'
    if (kv) {
      const hit = await kv.get<unknown>(ck).catch(() => null)
      const list = typeof hit === 'string' ? JSON.parse(hit) : hit
      if (Array.isArray(list) && list.length) return res.status(200).json({ success: true, banks: list })
    }
    const banks = (await listBanks()).map(b => ({ name: b.name, code: b.code })).sort((a, b) => a.name.localeCompare(b.name))
    if (banks.length === 0) return fail(res, 502, 'Could not load the bank list. Please try again.')
    if (kv) await kv.set(ck, JSON.stringify(banks), { ex: 6 * 3600 }).catch(() => undefined)
    return res.status(200).json({ success: true, banks })
  }

  if (action === 'verify') {
    const institution = String(body.institution ?? '')
    const account = String(body.accountIdentifier ?? '')
    if (!/^[A-Za-z0-9]{3,16}$/.test(institution) || !/^\d{10,11}$/.test(account)) return fail(res, 400, 'Enter a bank and a 10-digit account number.')
    if (!(await allow(`verify:${clientIp(req)}`, 40, 3600))) return fail(res, 429, 'Too many checks. Please wait a bit and try again.')
    try {
      const name = await resolveAccountName(institution, account)
      return res.status(200).json({ success: true, accountName: name })
    } catch (e) {
      return fail(res, 422, e instanceof Error ? e.message : 'Could not verify that account.')
    }
  }

  if (action === 'create') {
    if (req.method !== 'POST') return fail(res, 405, 'POST only')
    const address = String(body.address ?? '')
    const refundAddress = String(body.refundAddress ?? '')
    const institution = String(body.institution ?? '')
    const account = String(body.accountIdentifier ?? '')
    const memo = String(body.memo ?? '').replace(/[^\w .,'-]/g, '').slice(0, 40)
    if (!ADDR.test(address) || !ADDR.test(refundAddress)) return fail(res, 400, 'A valid wallet address is required.')
    if (!/^[A-Za-z0-9]{3,16}$/.test(institution) || !/^\d{10,11}$/.test(account)) return fail(res, 400, 'Enter a bank and a 10-digit account number.')
    const usdcIn = num(body.amountUsdc), ngnIn = num(body.amountNgn)
    if (!(usdcIn > 0) && !(ngnIn > 0)) return fail(res, 400, 'Enter an amount.')

    if (!(await allow(`create:ip:${clientIp(req)}`, 20, 3600)) || !(await allow(`create:addr:${address.toLowerCase()}`, 10, 3600))) {
      return fail(res, 429, 'Too many payouts started. Please wait a while and try again.')
    }

    const rate = await payoutRate(usdcIn > 0 ? usdcIn : 50)
    if (!rate) return fail(res, 502, 'The payout rate is not available right now. Please try again.')
    const estUsdc = usdcIn > 0 ? usdcIn : ngnIn / rate
    const estNgn = ngnIn > 0 ? ngnIn : usdcIn * rate
    if (estNgn < MIN_NGN()) return fail(res, 400, `The smallest payout is ₦${MIN_NGN().toLocaleString('en')}.`)
    if (estUsdc > MAX_USDC()) return fail(res, 400, `The largest single payout is ${MAX_USDC().toLocaleString('en')} USDC.`)

    // Daily allowance per wallet
    const kv = getRedis()
    const dayKey = `ramp:day:${address.toLowerCase()}:${new Date().toISOString().slice(0, 10)}`
    const usedToday = kv ? Number(await kv.get<number>(dayKey)) || 0 : 0
    if (usedToday + estUsdc > DAILY_USDC()) return fail(res, 429, `You can send up to ${DAILY_USDC().toLocaleString('en')} USDC to banks per day. Try a smaller amount or come back tomorrow.`)

    // Identity check: bigger payouts (counting what was already sent today) need a verified person
    if (kycNeeded(usedToday, estUsdc)) {
      const k = await loadKyc(address)
      if (k.status !== 'verified') {
        return res.status(403).json({
          success: false, code: 'kyc_required', kyc: publicKyc(k), kycFreeUsdc: kycFreeUsdc(),
          error: k.status === 'pending'
            ? 'Your identity check is still being reviewed. We will let you know as soon as it is done.'
            : kycFreeUsdc() > 0
              ? `Payouts above ${kycFreeUsdc().toLocaleString('en')} USDC a day need a quick identity check first.`
              : 'Please complete the identity check before sending naira to a bank.',
        })
      }
    }

    // Use the name the bank holds, never the one typed by the user
    let accountName: string | null
    try { accountName = await resolveAccountName(institution, account) }
    catch (e) { return fail(res, 422, e instanceof Error ? e.message : 'Could not verify that account.') }
    const typedName = String(body.accountName ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60)
    const finalName = accountName ?? typedName
    if (!finalName) return fail(res, 400, 'Enter the account holder name.')

    const fee = envNum('RAMP_FEE_PERCENT', 0)
    const feeAddr = (process.env.FEE_WALLET ?? process.env.VITE_FEE_WALLET ?? '').trim().replace(/^["']|["']$/g, '')
    const reference = `nan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    const r = await createOrder({
      amountUsdc: usdcIn > 0 ? usdcIn.toFixed(6).replace(/\.?0+$/, '') : undefined,
      amountNgn: ngnIn > 0 && !(usdcIn > 0) ? String(Math.round(ngnIn)) : undefined,
      institution, accountIdentifier: account, accountName: finalName, memo: memo || undefined,
      refundAddress, reference,
      feePercent: fee, feeAddress: ADDR.test(feeAddr) ? feeAddr : undefined,
    })
    const p = r.data
    if (!r.ok || !p?.id || !p.providerAccount?.receiveAddress || !p.providerAccount.amountToTransfer) {
      return fail(res, r.status === 403 ? 503 : 502, r.status === 403 ? 'Naira payouts are not active yet.' : (r.message || 'The payout could not be created. Please try again.'))
    }
    if ((p.providerAccount.network ?? RAMP_NETWORK).toLowerCase() !== RAMP_NETWORK) return fail(res, 502, 'The payout network changed. Please try again later.')

    const amountToTransfer = String(p.providerAccount.amountToTransfer)
    const orderRate = Number(p.rate) > 0 ? Number(p.rate) : rate
    const amountUsdc = String(p.amount ?? (usdcIn > 0 ? usdcIn : estUsdc.toFixed(6)))
    const order: RampOrder = {
      id: p.id, address: address.toLowerCase(), status: p.status || 'initiated', phase: phaseOf(p.status || 'initiated'),
      network: RAMP_NETWORK, receiveAddress: p.providerAccount.receiveAddress, validUntil: String(p.providerAccount.validUntil ?? ''),
      amountToTransfer, amountUsdc,
      naira: String(ngnIn > 0 && !(usdcIn > 0) ? Math.round(ngnIn) : Math.round(Number(amountUsdc) * orderRate)),
      rate: String(orderRate), institution, bankName: String(body.bankName ?? '').slice(0, 60),
      accountLast4: account.slice(-4), accountName: finalName, paymentReference: null,
      createdAt: Date.now(), updatedAt: Date.now(),
    }
    await saveOrder(order)
    if (kv) {
      await kv.lpush(`ramp:wallet:${order.address}`, order.id).catch(() => undefined)
      await kv.ltrim(`ramp:wallet:${order.address}`, 0, 49).catch(() => undefined)
      await kv.incrbyfloat(dayKey, Number(amountUsdc)).catch(() => undefined)
      await kv.expire(dayKey, 60 * 60 * 36).catch(() => undefined)
    }
    return res.status(200).json({ success: true, order })
  }

  if (action === 'kyc') {
    const address = String(req.query.address ?? '').toLowerCase()
    if (!ADDR.test(address)) return fail(res, 400, 'address required')
    return res.status(200).json({ success: true, kyc: publicKyc(await loadKyc(address)), kycFreeUsdc: kycFreeUsdc() })
  }

  if (action === 'kyc-submit') {
    const address = String(body.address ?? '').toLowerCase()
    if (!ADDR.test(address)) return fail(res, 400, 'A valid wallet address is required.')
    if (!(await allow(`kyc:addr:${address}`, 5, 3600)) || !(await allow(`kyc:ip:${clientIp(req)}`, 20, 3600))) {
      return fail(res, 429, 'Too many attempts. Please wait a while and try again.')
    }
    try {
      const r = await submitKyc(address, { fullName: String(body.fullName ?? ''), phone: String(body.phone ?? ''), dateOfBirth: String(body.dateOfBirth ?? '') })
      if (!r.ok) return fail(res, 400, r.error)
      return res.status(200).json({ success: true, kyc: publicKyc(r.record) })
    } catch {
      return fail(res, 503, 'Identity checks are not available right now. Please try again later.')
    }
  }

  if (action === 'order') {
    const id = String(req.query.id ?? ''), address = String(req.query.address ?? '').toLowerCase()
    if (!id || !ADDR.test(address)) return fail(res, 400, 'id and address required')
    const o = await loadOrder(id)
    if (!o || o.address !== address) return fail(res, 404, 'Order not found')
    return res.status(200).json({ success: true, order: await refresh(o) })
  }

  if (action === 'orders') {
    const address = String(req.query.address ?? '').toLowerCase()
    if (!ADDR.test(address)) return fail(res, 400, 'address required')
    const kv = getRedis()
    if (!kv) return res.status(200).json({ success: true, orders: [] })
    const ids = (await kv.lrange<string>(`ramp:wallet:${address}`, 0, 19)) ?? []
    const orders: RampOrder[] = []
    for (const id of ids) {
      const o = await loadOrder(String(id))
      if (o && o.address === address) orders.push(await refresh(o))
    }
    return res.status(200).json({ success: true, orders })
  }

  return fail(res, 400, 'Unknown action')
}
