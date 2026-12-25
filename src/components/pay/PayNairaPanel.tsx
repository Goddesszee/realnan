/**
 * PayNairaPanel - "Pay in naira": the recipient's Nαn naira account number to send a bank transfer to, with what the amount comes to in naira.
 * The payment is noticed automatically once it arrives, so the payer does not have to press anything afterwards.
 */
import { useFxRates } from '../../hooks/useFxRates'
import { isNaira, usePayDetails } from '../../lib/pay-details'
import { AccountCard } from './PayBankDetails'

const F = "'DM Sans', -apple-system, sans-serif"
const MUTED = '#6B7280'

export function PayNairaPanel({ address, amount, currency = 'USDC' }: { address?: string | null; amount: number; currency?: string }) {
  const list = usePayDetails(address)
  const fx = useFxRates()
  const account = list?.find(isNaira)
  const rate = fx.rates.NGN
  const naira = rate && amount > 0 && currency === 'USDC' ? Math.round(amount * rate) : null

  if (list === null) return <div style={{ fontSize: 13, color: MUTED, textAlign: 'center', padding: '14px 0', fontFamily: F }}>Loading the naira account…</div>
  if (!account) {
    return (
      <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.55, padding: '8px 0', fontFamily: F }}>
        This person has not set up a Nαn naira account yet. Pay by card, with crypto or from your Nαn account instead.
      </div>
    )
  }
  return (
    <div style={{ fontFamily: F }}>
      {naira !== null && (
        <div style={{ background: 'rgba(18,89,245,0.08)', borderRadius: 14, padding: '12px 14px', marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: MUTED }}>{amount.toLocaleString('en', { maximumFractionDigits: 2 })} {currency} is about</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#1259F5', letterSpacing: '-0.02em' }}>₦{naira.toLocaleString('en')}</div>
          <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>The exact naira amount follows the rate when your transfer arrives.</div>
        </div>
      )}
      <AccountCard a={account} />
      <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.55 }}>
        Open your bank app and send to this Nαn account number. Nαn notices the payment by itself and shows your receipt here, so there is nothing to press afterwards.
      </div>
    </div>
  )
}
