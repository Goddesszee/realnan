import { TriangleAlert } from 'lucide-react'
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
    <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: '12px 14px', borderRadius: 14, background: C.isDark ? 'rgba(245,158,11,0.12)' : '#FFF6E5', fontFamily: F }}>
      <TriangleAlert size={16} color="#D98200" aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
      <span style={{ fontSize: 12.5, lineHeight: 1.5, color: C.t2 }}>
        <strong style={{ color: C.text }}>The receiving bank takes {bank.formatted}</strong> from every transfer into this account. {bank.warning}
      </span>
    </div>
  )
}
