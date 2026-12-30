import { callCustomer } from './proxim-customer'
import { INBOUND_FEES, type InboundFee } from './inbound-fees'

let live: Record<string, InboundFee> = INBOUND_FEES
let asked = false

/** The receiving-bank fee table the screens use: Proxim's live one once read, the built-in copy until then. */
export const getInboundFees = (): Record<string, InboundFee> => live

/** Reads Proxim's live table once per visit. Never throws. */
export function loadInboundFees(address: string | undefined): void {
  if (asked || !address) return
  asked = true
  callCustomer<{ fees?: Record<string, InboundFee> }>(address, 'inbound-fees').then(r => { if (r.fees && typeof r.fees === 'object') live = { ...INBOUND_FEES, ...r.fees } }).catch(() => { asked = false })
}

/** The fee entry for an account code (the global naira account uses the naira row; the dedicated naira account has no receiving fee). */
export const inboundFeeFor = (code: string): InboundFee | null => (code === 'NGN' ? null : getInboundFees()[code === 'NGN2' ? 'NGN' : code] ?? null)
