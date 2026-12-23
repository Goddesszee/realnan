/**
 * NanBalanceCard - the one place the NAN account balance is shown on the money screens: what you can spend now, in naira and dollars,
 * with the euro coin and a refresh. Everything on Add money and Send to bank reads this same figure.
 */
import { RefreshCw } from 'lucide-react'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { useFxRate } from '../../lib/display-currency'
import { F, SURF, BDR, T2, T3, TEXT, RED } from '../cards/ui'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })

/** The naira, dollar and euro-coin balance for one NAN account, read once by the screen that shows it. */
export function useNanBalance(address: string) {
  const prox = useProximAccounts(address)
  const perUsd = useFxRate('NGN')
  const usd = prox.balanceUsd
  // Naira held in the person's own naira account. It is spent through its own route, never mixed into the dollar balance above.
  const heldNgn = Math.max(0, Number(prox.held.NGN) || 0)
  return { kind: prox.kind, usd, heldNgn, canWithdrawNgn: prox.canWithdrawNgn, eurc: prox.balanceEurc, pending: prox.pendingUsd, failed: prox.balanceFailed, heldUsd: Math.max(0, Number(prox.portfolio?.fiatHoldingUsd) || 0), readOnly: prox.readOnly, ngn: usd !== null && perUsd ? usd * perUsd : null, perUsd, reload: prox.reload, debit: prox.debit, ready: usd !== null }
}

export function NanBalanceCard({ balance, title = 'Nαn balance' }: { balance: ReturnType<typeof useNanBalance>; title?: string }) {
  const heading = title === 'Nαn balance' && balance.kind === 'business' ? 'Business balance' : title
  const { usd, eurc, pending, failed, ngn, heldNgn, reload } = balance
  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 18, padding: '16px 18px', marginBottom: 14, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: T3, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{heading}</span>
        <button onClick={reload} aria-label="Refresh balance" style={{ border: 'none', background: 'none', color: T2, cursor: 'pointer', display: 'flex', padding: 4 }}><RefreshCw size={15} /></button>
      </div>
      <div style={{ fontSize: 30, fontWeight: 700, color: TEXT, letterSpacing: '-0.02em', margin: '4px 0 2px' }}>{usd === null ? '…' : ngn !== null ? `₦${fmt(ngn, 0)}` : `$${fmt(usd)}`}</div>
      {usd !== null && ngn !== null && <div style={{ fontSize: 13, color: T2 }}>≈ ${fmt(usd)} USD</div>}
      {pending > 0 && <div style={{ fontSize: 12.5, color: T3, marginTop: 6 }}>${fmt(pending)} more is on its way and cannot be spent yet</div>}
      {heldNgn > 0 && <div style={{ fontSize: 12.5, color: T3, marginTop: 6 }}>₦{fmt(heldNgn, 0)} is held in your naira account</div>}
      {eurc > 0 && <div style={{ fontSize: 12.5, color: T3, marginTop: 6 }}>Also holds €{fmt(eurc)} in euro coin</div>}
      {failed && <div style={{ fontSize: 12.5, color: RED, marginTop: 6 }}>Your balance could not be read. Tap refresh to try again.</div>}
    </div>
  )
}
