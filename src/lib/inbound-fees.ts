/**
 * What the receiving bank takes from every bank transfer into a global account, before Proxim or Nαn touch it. Proxim's `GET /fees` publishes the same table
 * (`globalAccountInboundFees.byCurrency`); this copy is the fallback shown when that cannot be read. A transfer that is not more than the fee is absorbed
 * whole: nothing is credited (Proxim records `deposit_fee_absorbed` and sends `deposit.completed` with `status: "fee_absorbed"`).
 */
export interface InboundFee {
  currency: string
  type: 'flat' | 'percent_with_min' | 'free'
  /** The flat fee, in the currency itself. */
  flatAmount: number
  /** The percentage, in basis points (20 = 0.20%). */
  percentBps: number
  /** The least the bank ever takes. */
  minFeeAmount: number
  /** The smallest transfer that is not wholly absorbed. */
  minDepositAmount: number
  recommendedMinDeposit: number
  formatted: string
  warning: string | null
}

const sym = (c: string) => ({ USD: '$', EUR: '€', GBP: '£', CAD: 'CA$', AED: 'AED ', KES: 'KSh ', GHS: 'GH₵', TZS: 'TSh ', MXN: 'MX$', NGN: '₦' } as Record<string, string>)[c] ?? `${c} `
const n2 = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const flat = (currency: string, amount: number, minDep: number, rec: number): InboundFee => ({
  currency, type: 'flat', flatAmount: amount, percentBps: 0, minFeeAmount: amount, minDepositAmount: minDep, recommendedMinDeposit: rec, formatted: `${sym(currency)}${n2(amount)} flat`,
  warning: `Transfers of ${sym(currency)}${n2(amount)} or less are absorbed by the ${sym(currency)}${n2(amount)} receiving fee of the bank. Send at least ${sym(currency)}${n2(minDep)} (we suggest ${sym(currency)}${n2(rec)} or more).`,
})
const pct = (currency: string, bps: number, min: number, minDep: number, rec: number): InboundFee => ({
  currency, type: 'percent_with_min', flatAmount: 0, percentBps: bps, minFeeAmount: min, minDepositAmount: minDep, recommendedMinDeposit: rec, formatted: `${bps / 100}% (min ${sym(currency)}${n2(min)})`,
  warning: `The receiving bank takes ${bps / 100}% (at least ${sym(currency)}${n2(min)}) from every transfer. Send more than ${sym(currency)}${n2(minDep)}.`,
})

/** Proxim's published table (30 Dec 2026). */
export const INBOUND_FEES: Record<string, InboundFee> = {
  USD: flat('USD', 2, 5, 10), EUR: flat('EUR', 5, 6, 10), GBP: flat('GBP', 5, 6, 10), CAD: flat('CAD', 2, 5, 10), AED: flat('AED', 10, 20, 50), MXN: flat('MXN', 20, 50, 100),
  NGN: pct('NGN', 20, 50, 100, 500), KES: pct('KES', 50, 50, 100, 500), GHS: pct('GHS', 50, 5, 10, 50), TZS: pct('TZS', 50, 1000, 2000, 5000),
}

/** What the bank takes from a transfer of `amount` (in the currency itself). */
export function inboundFeeOf(table: Record<string, InboundFee>, currency: string, amount: number): number {
  const f = table[currency.toUpperCase()]
  if (!f || f.type === 'free') return 0
  return Math.max(f.minFeeAmount, f.flatAmount, (amount * f.percentBps) / 10000)
}

/** Reads the `byCurrency` object of Proxim's fee schedule, keeping only well-formed currencies and filling gaps from the built-in table. */
export function parseInboundFees(raw: unknown): Record<string, InboundFee> {
  const out: Record<string, InboundFee> = { ...INBOUND_FEES }
  if (!raw || typeof raw !== 'object') return out
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[A-Z]{3}$/.test(k) || !v || typeof v !== 'object') continue
    const o = v as Record<string, unknown>
    const type = o.type === 'flat' || o.type === 'percent_with_min' ? o.type : null
    const flatAmount = num(o.flatAmount), percentBps = num(o.percentBps), minFeeAmount = num(o.minFeeAmount), minDepositAmount = num(o.minDepositAmount), recommendedMinDeposit = num(o.recommendedMinDeposit)
    if (!type || flatAmount === null || percentBps === null || minFeeAmount === null || minDepositAmount === null || recommendedMinDeposit === null) continue
    out[k] = { currency: k, type, flatAmount, percentBps, minFeeAmount, minDepositAmount, recommendedMinDeposit, formatted: typeof o.formatted === 'string' ? o.formatted.slice(0, 60) : INBOUND_FEES[k]?.formatted ?? '', warning: typeof o.warning === 'string' ? o.warning.slice(0, 300) : INBOUND_FEES[k]?.warning ?? null }
  }
  return out
}

/** True when a `deposit.completed` event says the bank's receiving fee swallowed the transfer: Proxim credited nothing. */
export function isFeeAbsorbed(data: Record<string, unknown>): boolean {
  if (typeof data.status === 'string' && data.status.toLowerCase() === 'fee_absorbed') return true
  const net = Number(data.netAmount), gross = Number(data.grossAmount)
  return data.netAmount !== undefined && data.netAmount !== null && net === 0 && gross > 0
}
