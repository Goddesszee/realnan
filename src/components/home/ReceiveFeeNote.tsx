import { inboundFeeFor } from '../../lib/inbound-fees-live'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

/** True when the receiving bank takes a fee, which the sender needs to know. Nαn's own fee is not announced here: it is said when it is taken (the "On the way" note and the receipt). */
export const receiveFeeApplies = (code: string): boolean => !!inboundFeeFor(code)

/** What is said when someone copies account details to be paid: only what the receiving bank takes, which the sender needs to know. */
export const receiveFeeToast = (code: string): string => {
  const bank = inboundFeeFor(code)
  return bank ? `Copied. The bank takes ${bank.formatted} on each transfer, so send more than ${bank.minFeeAmount.toLocaleString('en')}.` : 'Copied.'
}

/** A short, plain note under the account details: what the receiving bank takes from a transfer, so a small test transfer is not lost to it. */
export function ReceiveFeeNote({ C, code }: { C: NanTheme; code: string }) {
  const bank = inboundFeeFor(code)
  if (!bank) return null
  return (
    <div role="note" style={{ marginTop: 'clamp(8px, 1.6dvh, 14px)', padding: 'clamp(10px, 1.6dvh, 14px) 16px', borderRadius: 20, background: C.isDark ? 'rgba(245,158,11,0.12)' : '#FFF5E0', fontFamily: F }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>The receiving bank takes {bank.formatted}</div>
      <div style={{ marginTop: 2, fontSize: 13.5, lineHeight: 1.4, color: C.isDark ? C.t2 : '#5B4A1E' }}>from every transfer into this account. {bank.warning}</div>
    </div>
  )
}
