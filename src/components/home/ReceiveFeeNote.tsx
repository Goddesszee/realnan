import { Info } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

/** Money received in any currency except naira carries Nαn's 3% (naira deposits have their own 0.6%). */
export const receiveFeeApplies = (code: string): boolean => code !== 'NGN' && code !== 'NGN2'

/** What is said when someone copies account details to be paid: the fee that applies to what arrives. */
export const receiveFeeToast = (code: string): string => `Copied. Money received in ${code} has a 3% Nαn fee, taken when it is converted to USDC.`

/** A short, plain note under the account details: what the person pays when money arrives in this account. */
export function ReceiveFeeNote({ C, code }: { C: NanTheme; code: string }) {
  if (!receiveFeeApplies(code)) return null
  return (
    <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: '12px 14px', borderRadius: 14, background: C.isDark ? C.surf2 : 'var(--nan-blue-dim)', fontFamily: F }}>
      <Info size={16} color={C.blue} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
      <span style={{ fontSize: 12.5, lineHeight: 1.5, color: C.t2 }}>
        Money sent to this account has a <strong style={{ color: C.text }}>3% Nαn fee</strong>. It is taken when your {code} is converted to USDC, before it goes to your wallet. Amounts under $5 stay as {code} until they reach $5.
      </span>
    </div>
  )
}
