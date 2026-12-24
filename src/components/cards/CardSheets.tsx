/** The content of each sheet that opens from a card's action buttons. */
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { attemptIsOpen, callCustomer, money, newAttemptId, type CardDetails, type CardTx, type VirtualCard } from '../../lib/proxim-customer'
import { Btn, Err, F, Line, T2, T3, TEXT, errText, field } from './ui'
import { Group, Skeleton } from './CardParts'
import { PinInput, cardPinLength, type CardPinMode } from './PinInput'
import { useWalletFunding } from './useWalletFunding'
import { CARD_MIN_USD } from '../../lib/card-limits'
import { CARD_FEE_LABEL, useCardFee } from './useCardFee'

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

/** Asks for the PIN, then hands the card number, expiry and CVV to the Cards page, which draws them on the card. Nothing is kept here. */
export function DetailsSheet({ address, card, pinMode, onReveal }: P & { onReveal: (d: CardDetails) => void }) {
  const [pin, setPin] = useState('')
  const { busy, error, run } = useRun()
  // The PIN is always asked for. The business owner's Proxim PIN is exactly four digits; a wallet PIN may be an older six.
  const owner = pinMode === 'owner'
  return (
    <div>
      {error && <Err text={error} />}
      <PinInput value={pin} onChange={setPin} label={owner ? 'Business account PIN' : 'Enter your PIN'} length={4} exact={owner} autoFocus />
      <Btn onClick={() => void run(async () => { const r = await act<{ card: CardDetails }>(address, card, 'card-details', { pin }); setPin(''); onReveal(r.card) })} disabled={busy || pin.length < 4}>{busy ? 'Checking…' : 'Show card details'}</Btn>
    </div>
  )
}

export function TopUpSheet({ address, arc, card, pinMode, onDone }: P & { arc: string; onDone: () => void }) {
  const ensureFunded = useWalletFunding(address, arc)
  const { ensureFeePaid, cardFee } = useCardFee(address)
  const [progress, setProgress] = useState('')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useRun()
  const attempt = useRef('')
  return (
    <div>
      {error && <Err text={error} />}
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder={`Amount in USD (minimum $${CARD_MIN_USD})`} aria-label="Amount" style={field} />
      {Number(amount) > 0 && Number(amount) < CARD_MIN_USD && <div role="alert" style={{ fontSize: 12.5, color: '#EF4444', margin: '-6px 0 10px' }}>The smallest top-up is ${CARD_MIN_USD}.</div>}
      {pinInput(pinMode, pin, setPin)}
      {Number(amount) >= CARD_MIN_USD && (
        <div style={{ marginBottom: 12 }}>
          <Line k="Added to your card" v={money(Number(amount))} />
          <Line k={CARD_FEE_LABEL} v={money(cardFee(Number(amount)))} />
        </div>
      )}
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void run(async () => {
        attempt.current = attempt.current || newAttemptId()
        try {
          // Top-ups come from the card wallet. If it holds less, the rest is added from the person's own wallet first.
          const amt = Number(amount)
          await ensureFunded(Math.ceil((amt * 1.05 + 0.25) * 100) / 100, setProgress)
          // The 2% Nαn fee is paid and confirmed on the network first; the server refuses the top-up without it.
          await ensureFeePaid(amt, setProgress, { kind: 'topup', cardId: card.cardId, attemptId: attempt.current })
          setProgress('Topping up your card…')
          await act(address, card, 'card-topup', { ...(pinMode === 'owner' ? { pin } : {}), amountUsd: amt, attemptId: attempt.current })
          attempt.current = ''
        } catch (e) { if (!attemptIsOpen(e)) attempt.current = ''; throw e } finally { setProgress('') }
        toast.success('Card topped up'); onDone()
      })} disabled={busy || !(Number(amount) >= CARD_MIN_USD) || !pinReady(pinMode, pin)}>{busy ? 'Topping up…' : 'Top up'}</Btn>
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
      {card.availableUsd !== undefined && (
        <div style={{ textAlign: 'center', padding: '4px 0 16px', fontFamily: F }}>
          <div style={{ fontSize: 12.5, color: T2 }}>On the card</div>
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{money(card.availableUsd)}</div>
        </div>
      )}
      {pinInput(pinMode, pin, setPin)}
      <Btn onClick={() => void run(async () => {
        attempt.current = attempt.current || newAttemptId()
        try { await act(address, card, 'card-unload', { ...(pinMode === 'owner' ? { pin } : {}), attemptId: attempt.current }) } catch (e) { if (!attemptIsOpen(e)) attempt.current = ''; throw e }
        attempt.current = ''; toast.success('Withdrawn to your card wallet'); onDone()
      })} disabled={busy || !pinReady(pinMode, pin)}>{busy ? 'Withdrawing…' : card.availableUsd ? `Withdraw ${money(card.availableUsd)}` : 'Withdraw'}</Btn>
    </div>
  )
}

/** "Dec 12, 4:30 PM", or nothing when the date is missing. */
export const txWhen = (iso?: string) => {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime()) ? `${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}` : ''
}
/** What the card said happened, in plain words and a colour. */
export const txStatus = (status?: string): { text: string; color: string } => {
  const s = (status ?? '').toLowerCase()
  if (/declin|fail|reject|revers|cancel/.test(s)) return { text: s.includes('revers') ? 'Reversed' : 'Declined', color: '#DC4652' }
  if (/pend|auth/.test(s)) return { text: 'Pending', color: '#D97706' }
  return { text: s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Completed', color: '#159B59' }
}

/** One card transaction: the merchant, what happened and when, and the amount. */
export function TxRow({ t }: { t: CardTx }) {
  const st = txStatus(t.status)
  const when = txWhen(t.createdAt)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', fontFamily: F }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: '#0B0D12', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600 }}>{(t.merchant ?? 'P').charAt(0).toUpperCase()}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.merchant ?? 'Purchase'}</span>
        <span style={{ display: 'block', marginTop: 1, fontSize: 12.5, color: T3 }}><span style={{ color: st.color, fontWeight: 500 }}>{st.text}</span>{when ? ` · ${when}` : ''}</span>
      </span>
      <span style={{ fontSize: 14.5, fontWeight: 500, color: TEXT, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{money(t.amountUsd)}</span>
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
      {txs === null && !error && <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{[0, 1, 2, 3].map(i => <Skeleton key={i} h={44} r={14} />)}</div>}
      {txs?.length === 0 && <div style={{ fontSize: 14, color: T2, textAlign: 'center', padding: '28px 0' }}>No card spending yet</div>}
      {txs && txs.length > 0 && <Group>{txs.map(t => <TxRow key={t.id} t={t} />)}</Group>}
    </div>
  )
}

/** Closing a card cannot be undone, so this asks first and says what will happen. */
export function CloseSheet({ address, card, onDone, onCancel }: Omit<P, 'pinMode'> & { onDone: () => void; onCancel: () => void }) {
  const { busy, error, run } = useRun()
  return (
    <div style={{ fontFamily: F }}>
      {error && <Err text={error} />}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 18, background: 'rgba(220,70,82,0.08)', marginBottom: 14 }}>
        <AlertTriangle size={20} color="#DC4652" style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ fontSize: 14, lineHeight: 1.5, color: TEXT }}>
          <b>Close the card{card.last4 ? ` ending ${card.last4}` : ''}?</b>
          <div style={{ color: T2, marginTop: 4 }}>This cannot be undone. The card stops working straight away.{card.availableUsd ? ` It still holds ${money(card.availableUsd)}. Withdraw it first from Move money.` : ''}</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <Btn ghost onClick={onCancel}>Keep card</Btn>
        <button onClick={() => void run(async () => { await act(address, card, 'card-close'); toast.success('Card closed'); onDone() })} disabled={busy}
          style={{ width: '100%', height: 50, borderRadius: 14, border: 'none', background: '#DC4652', color: '#fff', fontSize: 15, fontWeight: 600, fontFamily: F, opacity: busy ? 0.6 : 1, cursor: busy ? 'not-allowed' : 'pointer' }}>
          {busy ? 'Closing…' : 'Yes, close card'}
        </button>
      </div>
    </div>
  )
}
