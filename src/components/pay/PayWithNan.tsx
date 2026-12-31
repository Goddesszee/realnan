/** PayWithNan - "Pay with my Nαn account": opens the person's own Nαn app with the payment already filled in, so they only check it and confirm with their PIN. */
import { PAY } from './PayParts'

const F = "'DM Sans', -apple-system, sans-serif"

/** The link that opens Nαn on the Send screen, filled in. A Nαn name gives the clean link; otherwise the wallet address does. Empty when there is nobody to pay. */
export function nanPayUrl(o: { handle?: string; to?: string | null; amount: number; currency?: string; note?: string }): string {
  const note = encodeURIComponent((o.note ?? '').slice(0, 120))
  const amount = o.amount > 0 ? `amount=${o.amount}` : ''
  if (o.handle && /^[a-z0-9][a-z0-9-]{1,30}$/i.test(o.handle.replace(/^@/, ''))) return `https://nanarc.xyz/@${o.handle.replace(/^@/, '')}?${[amount, note ? `note=${note}` : ''].filter(Boolean).join('&')}`
  if (o.to && /^0x[0-9a-fA-F]{40}$/.test(o.to)) return `https://nanarc.xyz/?send=1&to=${o.to}&${[amount, `currency=${o.currency === 'EURC' ? 'EURC' : 'USDC'}`, note ? `note=${note}` : ''].filter(Boolean).join('&')}`
  return ''
}

export function PayWithNan({ url, name }: { url: string; name: string }) {
  if (!url) return <div style={{ fontSize: 13, color: PAY.muted, fontFamily: F }}>This link cannot be opened in Nαn. Choose another way to pay.</div>
  return (
    <div style={{ fontFamily: F }}>
      <a href={url} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 54, borderRadius: 16, background: PAY.blue, color: '#fff', fontSize: 16, fontWeight: 600, textDecoration: 'none' }}>Open Nαn and pay</a>
      <div style={{ fontSize: 12.5, color: PAY.muted, lineHeight: 1.55, marginTop: 10 }}>
        Nαn opens with {name} and the amount already filled in. Check it, then confirm with your PIN. You can pay from any currency you hold.
      </div>
      <div style={{ fontSize: 12.5, color: PAY.muted, lineHeight: 1.55, marginTop: 6 }}>No account yet? You can create one free in about a minute, or pay another way.</div>
    </div>
  )
}
