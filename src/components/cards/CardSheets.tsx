/** The content of each sheet that opens from a card's action buttons. */
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { attemptIsOpen, callCustomer, money, newAttemptId, type CardDetails, type CardTx, type VirtualCard } from '../../lib/proxim-customer'
import { Btn, Err, F, Line, MONO, T2, T3, TEXT, errText, field } from './ui'
import { PinInput, cardPinLength, type CardPinMode } from './PinInput'
import { useWalletFunding } from './useWalletFunding'

interface P { address: string; card: VirtualCard; pinMode: CardPinMode }
/** The PIN box a card action needs: the owner's four-digit Proxim PIN, or nothing for a customer wallet. */
const pinInput = (mode: CardPinMode, value: string, set: (v: string) => void) => (mode === 'owner' ? <PinInput value={value} onChange={set} label="Business account PIN" length={4} exact /> : null)
const pinReady = (mode: CardPinMode, pin: string) => pin.length >= cardPinLength(mode)
const useRun = () => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn() } catch (e) { setError(errText(e)) } setBusy(false) }
  return { busy, error, run }
}
const act = <T,>(address: string, card: VirtualCard, action: string, extra: Record<string, unknown> = {}) => callCustomer<T>(address, action, { cardId: card.cardId, ...extra })

/** Card number, expiry and CVV. Kept in memory only and hidden again after a minute. */
export function DetailsSheet({ address, card, pinMode }: P) {
  const [pin, setPin] = useState('')
  const [d, setD] = useState<CardDetails | null>(null)
  const { busy, error, run } = useRun()
  useEffect(() => { if (!d) return; const t = setTimeout(() => setD(null), 60_000); return () => clearTimeout(t) }, [d])
  if (d) {
    return (
      <div>
        <Line k="Card number" v={d.number?.replace(/(.{4})/g, '$1 ').trim()} mono copy />
        <Line k="Expires" v={d.expirationMonth && d.expirationYear ? `${d.expirationMonth}/${d.expirationYear}` : undefined} mono />
        <Line k="CVV" v={d.cvv} mono copy />
        <Line k="Name" v={d.cardholderName} />
        <Line k="Billing address" v={[d.billing?.line1, d.billing?.city, d.billing?.state, d.billing?.postalCode, d.billing?.country].filter(Boolean).join(', ')} />
        <div style={{ fontSize: 12, color: T3, marginTop: 8 }}>Hides in a minute</div>
      </div>
    )
  }
  return (
    <div>
      {error && <Err text={error} />}
      {pinInput(pinMode, pin, setPin)}
      <Btn onClick={() => void run(async () => { setD((await act<{ card: CardDetails }>(address, card, 'card-details', pinMode === 'owner' ? { pin } : {})).card); setPin('') })} disabled={busy || !pinReady(pinMode, pin)}>{busy ? 'Checking…' : 'Show card details'}</Btn>
    </div>
  )
}

export function TopUpSheet({ address, arc, card, pinMode, onDone }: P & { arc: string; onDone: () => void }) {
  const ensureFunded = useWalletFunding(address, arc)
  const [progress, setProgress] = useState('')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useRun()
  const attempt = useRef('')
  return (
    <div>
      {error && <Err text={error} />}
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USD" aria-label="Amount" style={field} />
      {pinInput(pinMode, pin, setPin)}
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void run(async () => {
        attempt.current = attempt.current || newAttemptId()
        try {
          // Top-ups come from the card wallet. If it holds less, the rest is added from the person's own wallet first.
          const amt = Number(amount)
          await ensureFunded(Math.ceil((amt * 1.05 + 0.25) * 100) / 100, setProgress)
          setProgress('Topping up your card…')
          await act(address, card, 'card-topup', { ...(pinMode === 'owner' ? { pin } : {}), amountUsd: amt, attemptId: attempt.current })
        } catch (e) { if (!attemptIsOpen(e)) attempt.current = ''; throw e } finally { setProgress('') }
        attempt.current = ''; toast.success('Card topped up'); onDone()
      })} disabled={busy || !(Number(amount) > 0) || !pinReady(pinMode, pin)}>{busy ? 'Topping up…' : 'Top up'}</Btn>
    </div>
  )
}

export function UnloadSheet({ address, card, pinMode, onDone }: P & { onDone: () => void }) {
  const [pin, setPin] = useState('')
  const { busy, error, run } = useRun()
  const attempt = useRef('')
  return (
    <div>
      {error && <Err text={error} />}
      <div style={{ fontFamily: F, fontSize: 14, color: T2, margin: '0 2px 12px' }}>Move the unused dollars on this card back to your balance. The card stays open.</div>
      {pinInput(pinMode, pin, setPin)}
      <Btn onClick={() => void run(async () => {
        attempt.current = attempt.current || newAttemptId()
        try { await act(address, card, 'card-unload', { ...(pinMode === 'owner' ? { pin } : {}), attemptId: attempt.current }) } catch (e) { if (!attemptIsOpen(e)) attempt.current = ''; throw e }
        attempt.current = ''; toast.success('Moved back to your balance'); onDone()
      })} disabled={busy || !pinReady(pinMode, pin)}>{busy ? 'Moving…' : 'Unload card'}</Btn>
    </div>
  )
}

export function HistorySheet({ address, card }: Omit<P, 'pinMode'>) {
  const [txs, setTxs] = useState<CardTx[] | null>(null)
  const { error, run } = useRun()
  useEffect(() => { const t = setTimeout(() => { void run(async () => setTxs((await act<{ transactions?: CardTx[] }>(address, card, 'card-transactions')).transactions ?? [])) }, 0); return () => clearTimeout(t) }, [address, card]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ fontFamily: F }}>
      {error && <Err text={error} />}
      {txs === null && !error && <div style={{ fontSize: 13, color: T3 }}>Loading…</div>}
      {txs?.length === 0 && <div style={{ fontSize: 13, color: T3 }}>No spending yet</div>}
      {txs?.map(t => (
        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '9px 0', fontSize: 14 }}>
          <span style={{ color: TEXT, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.merchant ?? 'Purchase'}<span style={{ color: T3 }}> · {t.status}</span></span>
          <span style={{ color: T2, fontFamily: MONO, flexShrink: 0 }}>{money(t.amountUsd)}</span>
        </div>
      ))}
    </div>
  )
}

export function CloseSheet({ address, card, onDone }: Omit<P, 'pinMode'> & { onDone: () => void }) {
  const { busy, error, run } = useRun()
  return (
    <div>
      {error && <Err text={error} />}
      <div style={{ fontSize: 14, color: T2, marginBottom: 14 }}>This closes the card for good. What is left on it goes back to your card wallet.</div>
      <Btn onClick={() => void run(async () => { await act(address, card, 'card-close'); toast.success('Card closed'); onDone() })} disabled={busy}>{busy ? 'Closing…' : 'Close card'}</Btn>
    </div>
  )
}
