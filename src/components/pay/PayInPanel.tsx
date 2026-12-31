/**
 * PayInPanel - "Pay by bank transfer", one currency at a time.
 * The payer picks which of the recipient's accounts to pay into (naira, dollars, euros, pounds and any other they have open), sees the exact amount to send
 * in that currency, and the account details to copy. The payment is noticed automatically, so there is nothing to press afterwards.
 */
import { useMemo, useState } from 'react'
import { useFxRates } from '../../hooks/useFxRates'
import { usePayDetails } from '../../lib/pay-details'
import { amountIn, minNote, orderAccounts, sendText } from '../../lib/pay-in'
import { AccountCard } from './PayBankDetails'
import { PAY } from './PayParts'

const F = "'DM Sans', -apple-system, sans-serif"

export function PayInPanel({ address, amount, currency = 'USDC' }: { address?: string | null; amount: number; currency?: string }) {
  const list = usePayDetails(address)
  const fx = useFxRates()
  const accounts = useMemo(() => orderAccounts(list ?? []), [list])
  const [picked, setPicked] = useState<string | null>(null)
  const code = picked && accounts.some(a => a.code === picked) ? picked : accounts[0]?.code
  const account = accounts.find(a => a.code === code)

  if (list === null) return <div style={{ fontSize: 13, color: PAY.muted, textAlign: 'center', padding: '14px 0', fontFamily: F }}>Loading the bank details…</div>
  if (!account || !code) {
    return (
      <div style={{ fontSize: 13, color: PAY.muted, lineHeight: 1.55, padding: '8px 0', fontFamily: F }}>
        This person has not opened a Nαn bank account yet. Pay by card or with your Nαn account instead.
      </div>
    )
  }
  const due = amountIn(code, amount, currency, fx.rates)
  const note = minNote(code, amount, currency, fx.rates)
  return (
    <div style={{ fontFamily: F }}>
      {accounts.length > 1 && (
        <>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: PAY.ink, marginBottom: 8 }}>Pay in</div>
          <div role="tablist" aria-label="Currency to pay in" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {accounts.map(a => {
              const on = a.code === code
              return (
                <button key={a.code} role="tab" aria-selected={on} onClick={() => setPicked(a.code)}
                  style={{ minHeight: 40, padding: '0 16px', borderRadius: 20, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, border: `1.5px solid ${on ? PAY.blue : PAY.line}`, background: on ? PAY.blue : '#fff', color: on ? '#fff' : PAY.ink }}>
                  {a.code}
                </button>
              )
            })}
          </div>
        </>
      )}
      {due !== null && (
        <div style={{ background: PAY.tint, borderRadius: 14, padding: '12px 14px', marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: PAY.muted }}>Send exactly</div>
          <div style={{ fontSize: 26, fontWeight: 600, color: PAY.blue, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{sendText(code, due)}</div>
          {code !== 'USD' && code !== 'USDC' && <div style={{ fontSize: 11.5, color: PAY.muted, marginTop: 2 }}>The amount follows today's rate. A small difference when it arrives is fine.</div>}
        </div>
      )}
      <AccountCard a={account} />
      {note && <div role="note" style={{ fontSize: 12.5, color: '#B45309', background: 'rgba(245,158,11,0.10)', borderRadius: 12, padding: '10px 12px', marginBottom: 10, lineHeight: 1.5 }}>{note}</div>}
      <div style={{ fontSize: 12.5, color: PAY.muted, lineHeight: 1.55 }}>
        Open your bank app and send to this account. Nαn notices the payment by itself and shows your receipt here, so there is nothing to press afterwards.
      </div>
    </div>
  )
}
