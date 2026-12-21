/** One virtual USD card: show details with PIN, top up, freeze, history, close. Card numbers live in memory only and hide after a minute. */
import { useEffect, useState } from 'react'
import { CreditCard, Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { callCustomer, money, type CardDetails, type CardTx, type VirtualCard } from '../../lib/proxim-customer'
import { BDR, Btn, Card, Err, F, Line, MONO, RED, T2, T3, TEXT, errText, field } from './ui'

type Panel = null | 'details' | 'topup' | 'history' | 'close'

export function CardItem({ address, card, test, onChanged }: { address: string; card: VirtualCard; test: boolean; onChanged: () => void }) {
  const [panel, setPanel] = useState<Panel>(null)
  const [pin, setPin] = useState('')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [details, setDetails] = useState<CardDetails | null>(null)
  const [txs, setTxs] = useState<CardTx[] | null>(null)
  const frozen = /block|freez|frozen/i.test(card.status ?? '')

  // Hide the number again after a minute, and when this card leaves the screen.
  useEffect(() => {
    if (!details) return
    const t = setTimeout(() => setDetails(null), 60_000)
    return () => clearTimeout(t)
  }, [details])

  const open = (p: Panel) => { setPanel(panel === p ? null : p); setError(''); setPin(''); setAmount(''); setDetails(null) }
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn() } catch (e) { setError(errText(e)) } setBusy(false) }
  const call = <T,>(action: string, extra: Record<string, unknown> = {}) => callCustomer<T>(address, action, { cardId: card.cardId, ...extra })

  const reveal = () => run(async () => {
    const r = await call<{ card: CardDetails }>('card-details', { pin })
    setDetails(r.card); setPin('')
  })
  const topUp = () => run(async () => {
    await call('card-topup', { pin, amountUsd: Number(amount) })
    toast.success('Card topped up'); setPanel(null); onChanged()
  })
  const toggleFreeze = () => run(async () => {
    await call(frozen ? 'card-unfreeze' : 'card-freeze')
    onChanged()
  })
  const showHistory = () => { open('history'); void run(async () => setTxs((await call<{ transactions?: CardTx[] }>('card-transactions')).transactions ?? [])) }
  const close = () => run(async () => {
    await call('card-close')
    toast.success('Card closed. The balance went back to your card wallet.'); onChanged()
  })

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: 42, height: 42, borderRadius: 12, background: 'rgba(22,119,255,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CreditCard size={20} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{card.cardName || 'Virtual card'}</div>
          <div style={{ fontSize: 12, color: frozen ? RED : T3 }}>•••• {card.last4 ?? '----'} · {frozen ? 'Frozen' : card.cardType === 'disposable' ? 'Single use' : 'Active'}</div>
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, color: TEXT }}>{money(card.availableUsd)}</div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <Btn small ghost onClick={() => open('details')}>{details ? <EyeOff size={14} /> : <Eye size={14} />} Details</Btn>
        <Btn small ghost onClick={() => open('topup')}>Top up</Btn>
        <Btn small ghost onClick={() => void toggleFreeze()} disabled={busy}>{frozen ? 'Unfreeze' : 'Freeze'}</Btn>
        <Btn small ghost onClick={showHistory}>History</Btn>
        <Btn small ghost onClick={() => open('close')}>Close</Btn>
      </div>

      {error && <div style={{ marginTop: 12 }}><Err text={error} /></div>}

      {panel === 'details' && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${BDR}` }}>
          {!details ? (
            <>
              <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="off" placeholder="Your PIN" aria-label="PIN" style={field} />
              <Btn onClick={() => void reveal()} disabled={busy || pin.length < 4}>{busy ? 'Checking…' : 'Show card details'}</Btn>
            </>
          ) : (
            <>
              <Line k="Card number" v={details.number?.replace(/(.{4})/g, '$1 ').trim()} mono copy />
              <Line k="Expires" v={details.expirationMonth && details.expirationYear ? `${details.expirationMonth}/${details.expirationYear}` : undefined} mono />
              <Line k="CVV" v={details.cvv} mono copy />
              <Line k="Name" v={details.cardholderName} />
              <Line k="Billing address" v={[details.billing?.line1, details.billing?.city, details.billing?.state, details.billing?.postalCode, details.billing?.country].filter(Boolean).join(', ')} />
              <div style={{ fontSize: 12, color: T3, marginTop: 6 }}>Hides in a minute</div>
            </>
          )}
        </div>
      )}

      {panel === 'topup' && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${BDR}` }}>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USD" aria-label="Amount" style={field} />
          <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="off" placeholder="Your PIN" aria-label="PIN" style={field} />
          <Btn onClick={() => void topUp()} disabled={busy || !(Number(amount) > 0) || pin.length < 4}>{busy ? 'Topping up…' : 'Top up'}</Btn>
          {test && <div style={{ fontSize: 12, color: T3, marginTop: 8 }}>Test mode</div>}
        </div>
      )}

      {panel === 'history' && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontFamily: F }}>
          {txs === null ? <div style={{ fontSize: 13, color: T3 }}>Loading…</div> : txs.length === 0 ? <div style={{ fontSize: 13, color: T3 }}>No spending yet</div> : txs.map(t => (
            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', fontSize: 13 }}>
              <span style={{ color: TEXT, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.merchant ?? 'Purchase'}<span style={{ color: T3 }}> · {t.status}</span></span>
              <span style={{ color: T2, fontFamily: MONO, flexShrink: 0 }}>{money(t.amountUsd)}</span>
            </div>
          ))}
        </div>
      )}

      {panel === 'close' && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${BDR}` }}>
          <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>This closes the card for good. What is left on it goes back to your card wallet.</div>
          <Btn onClick={() => void close()} disabled={busy}>{busy ? 'Closing…' : 'Close card'}</Btn>
        </div>
      )}
    </Card>
  )
}
