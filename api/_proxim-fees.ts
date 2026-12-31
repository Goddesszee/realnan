/**
 * api/_proxim-fees.ts - what Proxim itself charges the partner (Nαn), read live from its public schedule (GET /fees).
 *
 * These are Proxim's own prices, separate from Nαn's fees (see api/_nan-fees.ts). The receiving-bank table lives in src/lib/inbound-fees.ts
 * and the monthly account charge in api/_acct-prices.ts; this module covers the rails: naira payouts, payouts in other currencies, cards,
 * checkout, the cross-chain bridge, savings, and the markup range a developer may add (`markupBps`, 0 to 500).
 *
 * The schedule is kept for six hours. When it cannot be read the last good copy is used, then the built-in copy below (published 31 Dec 2026).
 * Nothing here moves money: it only describes prices and checks them against what Nαn sends.
 */

export interface PartnerFees {
  /** Naira bank payout: a percentage with a floor and a cap, in naira. */
  nairaPayout: { bps: number; minNgn: number; capNgn: number }
  /** Naira paid out of held naira (the dedicated naira account): a percentage with a floor and a cap, in naira. Proxim's volume tier sets it. */
  heldNairaPayout: { bps: number; minNgn: number; capNgn: number }
  /** Proxim's volume tier for this partner: the discount off its retail prices, and how far the last 30 days of volume are from the next tier. */
  tier: { id: string; label: string; discountPct: number; trailing30dVolumeUsd: number; nextTierThresholdUsd: number | null; remainingToNextUsd: number | null }
  /** Payout in another currency: partner rail fee plus a percentage, with a floor in dollars. */
  globalPayout: { bps: number; minUsd: number }
  /** Virtual USD cards: issue price per type, and a percentage on every load with a floor. */
  cards: { reusableIssueUsd: number; disposableIssueUsd: number; loadBps: number; loadMinUsd: number }
  /** Hosted checkout and payment links: a percentage with a cap per currency. */
  checkout: { bps: number; capNgn: number; capUsd: number }
  /** Cross-chain withdrawal (CCTP bridge): a flat dollar amount plus a percentage. */
  bridge: { flatUsd: number; bps: number }
  /** Savings vaults: the share of realized yield, in basis points. Deposits and principal withdrawals cost nothing. */
  savingsYieldBps: number
  /** The markup range a developer may add to a request, in basis points. */
  markup: { minBps: number; maxBps: number }
  /** Monthly charge per non-naira global account, in that account's own currency. */
  monthly: Record<string, number>
}

/** Proxim's published schedule as read on 31 Dec 2026 (Starter tier: 25% off retail under $5,000 a month). Used only when the live one cannot be read. */
export const DEFAULT_PARTNER_FEES: PartnerFees = {
  nairaPayout: { bps: 50, minNgn: 50, capNgn: 500 },
  heldNairaPayout: { bps: 38, minNgn: 35, capNgn: 375 },
  tier: { id: 'starter', label: 'Starter (25% off retail)', discountPct: 25, trailing30dVolumeUsd: 0, nextTierThresholdUsd: 5000, remainingToNextUsd: 5000 },
  globalPayout: { bps: 75, minUsd: 0.4 },
  cards: { reusableIssueUsd: 1.5, disposableIssueUsd: 0, loadBps: 75, loadMinUsd: 0.25 },
  checkout: { bps: 75, capNgn: 1500, capUsd: 15 },
  bridge: { flatUsd: 0.35, bps: 15 },
  savingsYieldBps: 1000,
  markup: { minBps: 0, maxBps: 500 },
  monthly: { USD: 2, EUR: 2, GBP: 2, CAD: 2, AED: 10, NGN: 0 },
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** A finite, non-negative number, else the fallback. A price is never read from text that is not a number. */
const nn = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback)

/** Reads Proxim's `schedule` object. Anything missing or malformed keeps the built-in value, so one bad field never blanks a price. */
export function parsePartnerFees(schedule: unknown): PartnerFees {
  const d = DEFAULT_PARTNER_FEES
  const out: PartnerFees = { ...d, nairaPayout: { ...d.nairaPayout }, heldNairaPayout: { ...d.heldNairaPayout }, tier: { ...d.tier }, globalPayout: { ...d.globalPayout }, cards: { ...d.cards }, checkout: { ...d.checkout }, bridge: { ...d.bridge }, markup: { ...d.markup }, monthly: { ...d.monthly } }
  if (!isObj(schedule)) return out
  const rails = Array.isArray(schedule.rails) ? schedule.rails.filter(isObj) : []
  const rail = (id: string) => rails.find(r => r.id === id)
  const off = rail('naira_offramp')
  if (off) {
    out.nairaPayout.bps = nn(off.bps, d.nairaPayout.bps)
    out.nairaPayout.capNgn = nn(off.capNgn, d.nairaPayout.capNgn)
    // The floor is only written in the price text ("0.50% (₦50–₦500 cap)"): read it from there, else keep the known one.
    const m = /₦\s*([\d,]+)\s*[–-]\s*₦\s*[\d,]+/.exec(String(off.proximFee ?? ''))
    const floor = m ? Number(m[1].replace(/,/g, '')) : NaN
    if (Number.isFinite(floor) && floor >= 0) out.nairaPayout.minNgn = floor
  }
  const gp = rail('global_payouts')
  if (gp) { out.globalPayout.bps = nn(gp.bps, d.globalPayout.bps); out.globalPayout.minUsd = nn(gp.minUsd, d.globalPayout.minUsd) }
  const cd = rail('virtual_cards')
  if (cd) {
    out.cards.reusableIssueUsd = nn(cd.reusableIssueUsd, d.cards.reusableIssueUsd)
    out.cards.disposableIssueUsd = nn(cd.disposableIssueUsd, d.cards.disposableIssueUsd)
    out.cards.loadBps = nn(cd.loadBps, d.cards.loadBps)
    out.cards.loadMinUsd = nn(cd.loadMinUsd, d.cards.loadMinUsd)
  }
  const co = rail('checkout')
  if (co) { out.checkout.bps = nn(co.bps, d.checkout.bps); out.checkout.capNgn = nn(co.capNgn, d.checkout.capNgn); out.checkout.capUsd = nn(co.capUsd, d.checkout.capUsd) }
  const br = rail('bridge')
  if (br) { out.bridge.flatUsd = nn(br.flatUsd, d.bridge.flatUsd); out.bridge.bps = nn(br.bps, d.bridge.bps) }
  const sv = rail('savings')
  if (sv) {
    const m = /(\d+(?:\.\d+)?)\s*%/.exec(String(sv.proximFee ?? ''))
    if (m) out.savingsYieldBps = Math.round(Number(m[1]) * 100)
  }
  // The volume tier is what this partner pays now: its rates sit beside the rails and win over the rail's list price where both are given.
  const vt = schedule.volumeTier
  if (isObj(vt)) {
    if (typeof vt.id === 'string' && typeof vt.label === 'string') {
      const next = typeof vt.nextTierThresholdUsd === 'number' && Number.isFinite(vt.nextTierThresholdUsd) ? vt.nextTierThresholdUsd : null
      out.tier = { id: vt.id.slice(0, 20), label: vt.label.slice(0, 60), discountPct: nn(vt.discountPct, d.tier.discountPct), trailing30dVolumeUsd: nn(vt.trailing30dVolumeUsd, 0), nextTierThresholdUsd: next, remainingToNextUsd: next === null ? null : nn(vt.remainingToScaleUsd, next) }
    }
    out.heldNairaPayout = { bps: nn(vt.heldFiatNairaBps, d.heldNairaPayout.bps), minNgn: nn(vt.heldFiatNairaMinNgn, d.heldNairaPayout.minNgn), capNgn: nn(vt.heldFiatNairaCapNgn, d.heldNairaPayout.capNgn) }
    out.globalPayout = { bps: nn(vt.globalPayoutBps, out.globalPayout.bps), minUsd: nn(vt.globalPayoutMinUsd, out.globalPayout.minUsd) }
    out.cards.loadBps = nn(vt.cardLoadBps, out.cards.loadBps)
    out.cards.loadMinUsd = nn(vt.cardLoadMinUsd, out.cards.loadMinUsd)
    out.cards.reusableIssueUsd = nn(vt.virtualCardIssueUsd, out.cards.reusableIssueUsd)
  }
  const mk = schedule.developerMarkup
  if (isObj(mk)) { out.markup.minBps = nn(mk.minBps, d.markup.minBps); out.markup.maxBps = nn(mk.maxBps, d.markup.maxBps) }
  const billing = schedule.monthlyGlobalVaBilling
  const rates = isObj(billing) && isObj(billing.rates) ? billing.rates : null
  if (rates) for (const [code, v] of Object.entries(rates)) {
    if (/^[A-Z]{3}$/.test(code) && isObj(v) && typeof v.amount === 'number' && Number.isFinite(v.amount) && v.amount >= 0) out.monthly[code] = v.amount
  }
  return out
}

let cache: { at: number; fees: PartnerFees; live: boolean } | null = null
const TTL_MS = 6 * 3_600_000
const SITE = () => (process.env.PROXIM_SITE_URL ?? 'https://proximfi.xyz').trim().replace(/\/+$/, '')

/** Proxim's partner prices, with whether they were read live. Never throws: the last good copy, then the built-in one. */
export async function partnerFees(): Promise<{ fees: PartnerFees; live: boolean }> {
  if (cache && Date.now() - cache.at < TTL_MS) return { fees: cache.fees, live: cache.live }
  try {
    const r = await fetch(`${SITE()}/api/v1/fees`, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = await r.json() as { schedule?: unknown }
    if (!isObj(j.schedule)) throw new Error('no schedule')
    cache = { at: Date.now(), fees: parsePartnerFees(j.schedule), live: true }
  } catch {
    if (!cache) cache = { at: Date.now() - TTL_MS + 5 * 60_000, fees: DEFAULT_PARTNER_FEES, live: false }
  }
  return { fees: cache.fees, live: cache.live }
}
/** Forgets the kept schedule (tests). */
export function resetPartnerFees(): void { cache = null }

const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`
const usd = (n: number) => `$${n.toFixed(2)}`
const ngn = (n: number) => `₦${Math.round(n).toLocaleString('en')}`
const MONTHLY_SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', CAD: 'CA$' }

/** Which volume tier Nαn is on and what the next one needs, e.g. "Tier: Starter (25% off retail). $5,000 more in 30-day volume unlocks Scale." */
export function tierSentence(f: PartnerFees): string {
  const t = f.tier
  const more = t.remainingToNextUsd !== null && t.remainingToNextUsd > 0 ? ` $${Math.round(t.remainingToNextUsd).toLocaleString('en')} more in 30-day volume unlocks the next tier.` : ''
  return ` Tier: ${t.label}.${more}`
}

/** Proxim's own prices as one plain sentence (admin screens). Nαn's own fees are never part of it. */
export function partnerFeeText(f: PartnerFees): string {
  const monthly = Object.entries(f.monthly).filter(([, a]) => a > 0).map(([c, a]) => `${c} ${MONTHLY_SYMBOL[c] ?? ''}${a}`).join(', ')
  return [
    "Proxim's own fees are separate and are not counted here: 0% on naira deposits",
    `${pct(f.nairaPayout.bps)} (at most ${ngn(f.nairaPayout.capNgn)}, at least ${ngn(f.nairaPayout.minNgn)}) on naira payouts, or ${pct(f.heldNairaPayout.bps)} (${ngn(f.heldNairaPayout.minNgn)} to ${ngn(f.heldNairaPayout.capNgn)}) from the dedicated naira account`,
    `partner rail fee + ${pct(f.globalPayout.bps)} (at least ${usd(f.globalPayout.minUsd)}) on payouts in other currencies`,
    `cards ${usd(f.cards.reusableIssueUsd)} to make a reusable card (${usd(f.cards.disposableIssueUsd)} single use) plus ${pct(f.cards.loadBps)} per load (at least ${usd(f.cards.loadMinUsd)})`,
    `${pct(f.checkout.bps)} on checkout and payment links (at most ${ngn(f.checkout.capNgn)} or ${usd(f.checkout.capUsd).replace('.00', '')})`,
    `${usd(f.bridge.flatUsd)} + ${pct(f.bridge.bps)} on cross-chain withdrawals`,
    `${pct(f.savingsYieldBps)} of realized yield on savings`,
    `a monthly charge per non-naira account billed to the partner account (${monthly})`,
  ].join(', ').replace(/, a monthly/, ', and a monthly') + '. Gasless Arc USDC transfers are free.' + tierSentence(f)
}

/**
 * A warning when Proxim's allowed markup range is below what Nαn adds to requests (`needBps`), or null when it is enough. Proxim refuses a markup
 * above the key's range, and a payment that cannot carry Nαn's fee is stopped, so the owner is told before people hit it.
 */
export function markupWarning(f: PartnerFees, needBps: number): string | null {
  return f.markup.maxBps < needBps
    ? `Proxim now allows a markup of at most ${pct(f.markup.maxBps)}, but Nαn adds up to ${pct(needBps)}. Payments that carry the higher markup will be stopped until this is fixed.`
    : null
}
