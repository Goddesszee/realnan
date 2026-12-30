import { Info, TriangleAlert } from 'lucide-react'
import { inboundFeeFor } from '../../lib/inbound-fees-live'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

/** Money received in any currency except naira carries Nαn's 3% (naira deposits have their own 0.6%). */
export const receiveFeeApplies = (code: string): boolean => code !== 'NGN' && code !== 'NGN2'

/** What is said when someone copies account details to be paid: the fee that applies to what arrives. */
export const receiveFeeToast = (code: string): string => {
  const bank = inboundFeeFor(code)
  return `Copied. ${bank ? `The bank takes ${bank.formatted} on each transfer, so send more than ${bank.minFeeAmount.toLocaleString('en')}. ` : ''}${receiveFeeApplies(code) ? `Money received in ${code} also has a 3% Nαn fee, taken when it is converted to USDC.` : ''}`.trim()
}

/** A short, plain note under the account details: what the person pays when money arrives in this account. */
export function ReceiveFeeNote({ C, code }: { C: NanTheme; code: string }) {
  const bank = inboundFeeFor(code)
  const bankNote = bank && (
    <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: '12px 14px', borderRadius: 14, background: C.isDark ? 'rgba(245,158,11,0.12)' : '#FFF6E5', fontFamily: F }}>
      <TriangleAlert size={16} color="#D98200" aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
      <span style={{ fontSize: 12.5, lineHeight: 1.5, color: C.t2 }}>
        <strong style={{ color: C.text }}>The receiving bank takes {bank.formatted}</strong> from every transfer into this account. {bank.warning}
      </span>
    </div>
  )
  if (!receiveFeeApplies(code)) return bankNote || null
  return (<>
    {bankNote}
    <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: '12px 14px', borderRadius: 14, background: C.isDark ? C.surf2 : 'var(--nan-blue-dim)', fontFamily: F }}>
      <Info size={16} color={C.blue} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
      <span style={{ fontSize: 12.5, lineHeight: 1.5, color: C.t2 }}>
        Money sent to this account has a <strong style={{ color: C.text }}>3% Nαn fee</strong>. It is taken when your {code} is converted to USDC, before it goes to your wallet. Amounts under $5 stay as {code} until they reach $5.
      </span>
    </div>
  </>)
}
