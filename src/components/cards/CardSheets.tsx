/** The content of each sheet that opens from a card's action buttons. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { attemptIsOpen, callCustomer, CustomerError, holdSettling, getKind, money, newAttemptId, type CardDetails, type CardLogEntry, type CardTx, type VirtualCard } from '../../lib/proxim-customer'
import { Btn, Err, F, Line, T2, T3, TEXT, errText, field } from './ui'
import { Group, Skeleton } from './CardParts'
import { PinInput, cardPinLength, type CardPinMode } from './PinInput'
import { useWalletFunding } from './useWalletFunding'
import { CardSourcePicker, canPay, pickSource, useCardSources, type CardSource } from './CardSource'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { CARD_MIN_USD, WITHDRAW_MIN_USD } from '../../lib/card-limits'
import { CARD_FEE_LABEL, useCardFee } from './useCardFee'
import { recordCardActivity } from './cardActivity'
import { retryWhenShort } from './retryWhenShort'
import { usePartnerTopUpFee } from './usePartnerLoadFee'
import { SendingScreen } from '../ui/SendingScreen'

interface P { address: string; card: VirtualCard; pinMode: CardPinMode }
/** The PIN box a card action needs: the owner's four-digit Proxim PIN, or the person's own PIN. */
const pinInput = (mode: CardPinMode, value: string, set: (v: string) => void) => <PinInput value={value} onChange={set} label={mode === 'owner' ? 'Business account PIN' : 'Enter your PIN'} length={4} exact={mode === 'owner'} />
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
  const [note, setNote] = useState('')
  const { busy, error, run } = useRun()
  // The PIN is always asked for. The business owner's Proxim PIN is exactly four digits; a wallet PIN may be an older six.
  const owner = pinMode === 'owner'
  return (
    <div>
      {error && <Err text={error} />}
      <PinInput value={pin} onChange={setPin} label={owner ? 'Business account PIN' : 'Enter your PIN'} length={4} exact={owner} autoFocus />
      {note && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{note}</div>}
      <Btn onClick={() => void run(async () => {
        // A card that was just made can take a few seconds to be ready at the card partner, which says "not found" until then. Asking again with the same PIN is safe.
        let r: { card: CardDetails } | null = null
        for (let i = 0; i < 6 && !r; i++) {
          try { r = await act<{ card: CardDetails }>(address, card, 'card-details', { pin }) } catch (e) {
            const missing = e instanceof Error && /not found|could not find/i.test(e.message)
            if (!missing || i === 5) { setNote(''); throw e }
            setNote('Your card is still being set up. Trying again…')
            await new Promise(res => setTimeout(res, 2500))
          }
        }
        setNote(''); setPin(''); if (r) onReveal(r.card)
      })} disabled={busy || pin.length < 4}>{busy ? 'Checking…' : 'Show card details'}</Btn>
    </div>
  )
}

export function TopUpSheet({ address, arc, card, pinMode, onDone }: P & { arc: string; onDone: () => void }) {
  const ensureFunded = useWalletFunding(address, arc)
  const { ensureFeePaid, cardFee } = useCardFee(address)
  const sources = useCardSources(address)
  const [chosen, setChosen] = useState<CardSource | null>(null)
  const [progress, setProgress] = useState('')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useRun()
  const attempt = useRef('')
  // A frozen or closed card is not topped up: nothing is moved, so no money is left waiting in the card wallet.
  const blocked = /block|freez|frozen|closed|cancel/i.test(card.status ?? '')
  // What the top-up costs in all: the amount added, the card provider's own load charge and Nαn's fee, paid from whichever balance the person picks.
  const { loadFee } = usePartnerTopUpFee(address, Number(amount))
  const needNow = Number(amount) + loadFee + cardFee(Number(amount))
  const source = chosen ?? pickSource(sources, needNow)
  const enough = canPay(sources, source, needNow, cardFee(Number(amount)))
  return (
    <div>
      {error && <Err text={error} />}
      {blocked && <Err text="This card is frozen or closed, so it cannot be topped up. Unfreeze it first. Nothing has been moved." />}
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder={`Amount in USD (minimum $${CARD_MIN_USD})`} aria-label="Amount" style={field} />
      {Number(amount) > 0 && Number(amount) < CARD_MIN_USD && <div role="alert" style={{ fontSize: 12.5, color: '#EF4444', margin: '-6px 0 10px' }}>The smallest top-up is ${CARD_MIN_USD}.</div>}
      {/* Nothing about cost is shown until there is an amount to pay. Then: where it comes from, what it costs in all, and the PIN that approves it. */}
      {Number(amount) >= CARD_MIN_USD && (
        <>
          <CardSourcePicker sources={sources} value={source} onChange={setChosen} need={needNow} />
          <div style={{ marginBottom: 12 }}>
            <Line k="Added to your card" v={money(Number(amount))} />
            {loadFee > 0 && <Line k="Card load fee" v={money(loadFee)} />}
            <Line k={CARD_FEE_LABEL} v={money(cardFee(Number(amount)))} />
            <Line k="Total you pay" v={money(needNow)} />
          </div>
          {pinInput(pinMode, pin, setPin)}
        </>
      )}
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void run(async () => {
        attempt.current = attempt.current || newAttemptId()
        try {
          // Top-ups come from the card wallet. If it holds less, the rest is added from the person's own wallet first.
          const amt = Number(amount)
          const held = source === 'held'
          let moved = false
          let target: { arc: string; balance: () => Promise<number> } | undefined
          if (!held) {
            // The Nαn fee is paid and confirmed on the network BEFORE the card partner is asked for anything; the server refuses the top-up without it.
            // While the network confirms the fee, the card money is already being sent, so the two waits overlap instead of adding up.
            const fee = await ensureFeePaid(amt, setProgress, { kind: 'topup', cardId: card.cardId, attemptId: attempt.current }, true)
            const feeFailed = fee.confirmed.then(() => null, (e: unknown) => e)
            // The card is loaded from the account it sits under. Usually that is this account; a card made on the owner account is funded there.
            const where = await callCustomer<{ same?: boolean; arc?: string }>(address, 'card-funding', { cardId: card.cardId })
            target = where.same === false && where.arc ? { arc: where.arc, balance: async () => (await callCustomer<{ arcUsdc?: number }>(address, 'card-funding', { cardId: card.cardId })).arcUsdc ?? 0 } : undefined
            // Proxim takes its own load charge from the card wallet when it loads the card, and its exact figure can differ a little from the quote, so a small safety margin goes with it (the same as before). Anything left over goes back to your wallet by itself.
            moved = await ensureFunded(Math.ceil(Math.max(amt + loadFee, amt * 1.05 + 0.25) * 100) / 100, setProgress, { label: 'top up your card', ...(target ? { target } : {}) })
            // The money is now in the card wallet: keep it there for another ten minutes while the top-up goes through, so it is never sent back too soon.
            await holdSettling(address, getKind(address))
            const failed = await feeFailed
            if (failed) throw failed instanceof Error ? failed : new Error('Your fee payment could not be confirmed. Try again in a minute. You will not be charged twice.')
          }
          setProgress('Topping up your card…')
          const topUp = () => act(address, card, 'card-topup', { pin, amountUsd: amt, attemptId: attempt.current, ...(held ? { fundFrom: 'held' } : {}) }).catch((e: unknown) => {
            // Say plainly where the money is when the card could not take it: it is safe in the card wallet, and the same attempt can be repeated.
            if (moved && e instanceof Error) e.message = `${e.message} Your ${money(amt)} left your wallet for your card and is safe. ${pinMode === 'owner' ? 'It is in your business account. Tap Top up again to finish.' : 'Tap Top up again to finish, or it returns to your wallet by itself in about 10 minutes.'}`
            throw e
          })
          const job = (async () => {
            // The card partner has the last word on what its account can pay: when it says it is short, exactly that much is sent and the same top-up is asked again.
            const askPartner = () => (held ? topUp() : retryWhenShort(topUp, async short => { await ensureFunded(short, setProgress, { extra: true, noWait: true, label: 'top up your card', ...(target ? { target } : {}) }); moved = true }, { notify: setProgress, fresh: () => { attempt.current = newAttemptId() } }))
            try { await askPartner() } catch (e) {
              // The held money could not cover Nαn's fee: if the wallet can, the fee is paid from it and the top-up is still paid from the held money.
              if (held && e instanceof CustomerError && e.code === 'fee_not_covered' && sources.walletUsd >= cardFee(amt)) {
                await ensureFeePaid(amt, setProgress, { kind: 'topup', cardId: card.cardId, attemptId: attempt.current })
                setProgress('Topping up your card…')
                await topUp()
              } else throw e
            }
          })()
          // The money has left your wallet and the fee is paid. If the card partner is slow to answer, say so and let the top-up finish in the background, instead of leaving a spinner.
          const first = await Promise.race([job.then(() => 'done' as const), new Promise<'slow'>(r => setTimeout(() => r('slow'), 9000))])
          if (first === 'slow') {
            toast.success('Top-up on its way', { description: 'Your card balance updates in a moment.' })
            void job.then(() => { recordCardActivity('topup', amt, { last4: card.last4 }); toast.success('Card topped up') }).catch((e: unknown) => toast.error(errText(e)))
            onDone()
            return
          }
          attempt.current = ''
          recordCardActivity('topup', amt, { last4: card.last4 })
        } catch (e) { if (!attemptIsOpen(e)) attempt.current = ''; throw e } finally { setProgress('') }
        toast.success('Card topped up'); onDone()
      })} disabled={busy || blocked || !(Number(amount) >= CARD_MIN_USD) || !pinReady(pinMode, pin) || !enough}>{busy ? 'Topping up…' : 'Top up'}</Btn>
      {busy && <SendingScreen title="Topping up" detail="Adding money to your card" />}
    </div>
  )
}

/**
 * Takes the unused dollars off the card and, in the same step, sends them on to the person's own wallet (the business wallet in business).
 * The dollars pass through the card wallet for a moment; nobody has to go and move them afterwards.
 */
export function UnloadSheet({ address, card, pinMode, onDone }: P & { onDone: () => void }) {
  const [pin, setPin] = useState('')
  const [movePin, setMovePin] = useState('')
  const [progress, setProgress] = useState('')
  const { busy, error, run } = useRun()
  const attempt = useRef('')
  const moveAttempt = useRef('')
  const { business, wallet: bizWallet } = useBusinessMode()
  // Where it lands: the personal wallet is the account's own address; business needs its business wallet.
  const destination = business ? (bizWallet?.address ?? '') : address
  const owner = pinMode === 'owner'
  const available = card.availableUsd ?? 0
  // How much to take off (all of it unless lowered) and where it goes: the wallet, or the person's own dollar account (instant, no fee; it moves on to the wallet by itself from $5).
  const [part, setPart] = useState('')
  const [toUsdAccount, setToUsdAccount] = useState(false)
  const partial = Number(part)
  const amount = part !== '' && partial > 0 && partial < available ? Math.floor(partial * 100) / 100 : available
  // The account PIN that approves the move to the wallet: the business PIN already typed, or the account's own PIN.
  const accountPin = owner ? pin : movePin
  const moveOn = !!destination && amount >= 0.5 && !toUsdAccount
  // A business with no wallet yet has nowhere to send it, so the money would stay on the bank side where it is hard to find. Ask for the wallet first.
  const noBizWallet = business && !destination
  const ready = pinReady(pinMode, pin) && (!moveOn || owner || movePin.length >= 4) && (part === '' || (partial > 0 && partial <= available))
  return (
    <div>
      {error && <Err text={error} />}
      {card.availableUsd !== undefined && (
        <div style={{ textAlign: 'center', padding: '4px 0 16px', fontFamily: F }}>
          <div style={{ fontSize: 12.5, color: T2 }}>On the card · you can withdraw all of it or part of it</div>
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{money(card.availableUsd)}</div>
          <div style={{ fontSize: 12.5, color: T3, marginTop: 4 }}>
            {toUsdAccount ? 'To your dollar account, instantly and free.' : moveOn ? `To your ${business ? 'business ' : ''}wallet.` : 'To your held money.'}
          </div>
        </div>
      )}
      {moveOn && card.availableUsd !== undefined && amount < WITHDRAW_MIN_USD && (
        <div role="status" style={{ fontSize: 12.5, color: '#EF4444', margin: '0 0 12px', textAlign: 'center' }}>The smallest withdrawal to your wallet is {money(WITHDRAW_MIN_USD)}. This card holds {money(card.availableUsd)}, so add money to the card first or keep it for spending.</div>
      )}
      {noBizWallet && <Err text="Set up your business wallet on Home first. Money taken off the card goes to it, so nothing is left on the bank side." />}
      {card.availableUsd !== undefined && (
        <>
          <input value={part} onChange={e => setPart(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder={`Amount to take off (leave empty for all ${money(available)})`} aria-label="Amount to take off the card" style={field} />
          {part !== '' && !(partial > 0 && partial <= available) && <div role="status" style={{ fontSize: 12.5, color: '#EF4444', margin: '-2px 0 12px' }}>Enter an amount up to {money(available)}.</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            {([[false, 'To my wallet'], [true, 'To my dollar account']] as const).map(([v, name]) => (
              <button key={name} type="button" onClick={() => setToUsdAccount(v)} aria-pressed={toUsdAccount === v}
                style={{ height: 42, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, border: `1px solid ${toUsdAccount === v ? '#1259F5' : 'rgba(128,128,128,0.35)'}`, background: toUsdAccount === v ? 'rgba(18,89,245,0.14)' : 'transparent', color: toUsdAccount === v ? '#1259F5' : T2 }}>{name}</button>
            ))}
          </div>
        </>
      )}
      {pinInput(pinMode, pin, setPin)}
      {moveOn && !owner && <PinInput value={movePin} onChange={setMovePin} label="Account PIN" length={4} />}
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void run(async () => {
        attempt.current = attempt.current || newAttemptId()
        let taken: { amountUsd?: number; amount?: number } | undefined
        try { setProgress('Taking it off the card…'); taken = await act<{ amountUsd?: number; amount?: number }>(address, card, 'card-unload', { pin, attemptId: attempt.current, amountUsd: amount, ...(amount < available ? { partialUsd: amount } : {}), ...(toUsdAccount ? { destination: 'usd_account' } : {}) }) } catch (e) { if (!attemptIsOpen(e)) attempt.current = ''; setProgress(''); throw e }
        attempt.current = ''
        const got = Number(taken?.amountUsd ?? taken?.amount)
        const sendAmount = Math.floor(((Number.isFinite(got) && got > 0 ? got : amount) * 100)) / 100
        // It is in History from this moment, whatever happens to the last step.
        recordCardActivity('withdraw', sendAmount, { last4: card.last4, note: toUsdAccount ? 'to your dollar account' : moveOn ? `to your ${business ? 'business ' : ''}wallet` : 'held on the bank side' })
        if (moveOn && sendAmount >= WITHDRAW_MIN_USD) {
          moveAttempt.current = moveAttempt.current || newAttemptId()
          // The dollars can take a moment to show in the card wallet, so a "not enough balance" answer is tried again a few times.
          for (let i = 0; i < 4; i++) {
            try {
              setProgress('Sending it to your wallet…')
              await callCustomer(address, 'net-withdraw', { chain: 'Arc', destinationAddress: destination, amountUsdc: sendAmount, cardId: card.cardId, pin: accountPin, attemptId: moveAttempt.current, accountKind: business ? 'business' : 'personal' })
              moveAttempt.current = ''; setProgress(''); setPin(''); setMovePin('')
              toast.success(`Withdrawn ${money(sendAmount)} to your ${business ? 'business ' : ''}wallet`, { description: 'It shows in your wallet balance and History in a moment.' }); onDone(); return
            } catch (e) {
              if (!attemptIsOpen(e)) moveAttempt.current = ''
              if (/balance|insufficient|not enough/i.test(errText(e)) && i < 3) { await new Promise(r => setTimeout(r, 3000)); continue }
              setProgress(''); setPin(''); setMovePin('')
              toast.error(`It is off the card but the last step did not finish (${errText(e)}). It is safe in your held money. Tap "held on the bank side" under Accounts to send it to your wallet.`)
              onDone(); return
            }
          }
        }
        setProgress(''); setPin(''); setMovePin('')
        toast.success(`Withdrawn ${money(got > 0 ? got : amount)} from the card`, { description: toUsdAccount ? 'It is in your dollar account now. From $5 it moves on to your wallet by itself, or you can pay a card from it.' : 'It is held on the bank side. On Home, tap "held on the bank side" to move it to your wallet.' }); onDone()
      })} disabled={busy || noBizWallet || !ready || (moveOn && amount < WITHDRAW_MIN_USD)}>{busy ? 'Withdrawing…' : amount > 0 ? `Withdraw ${money(amount)}` : 'Withdraw'}</Btn>
      {busy && <SendingScreen title="Withdrawing" detail="Taking money out of your card" />}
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
  if (/declin|reject|den(y|ied)/.test(s)) return { text: 'Declined', color: '#EF4444' }
  if (/fail|error/.test(s)) return { text: 'Failed', color: '#EF4444' }
  if (/revers/.test(s)) return { text: 'Reversed', color: '#8A94A6' }
  if (/refund/.test(s)) return { text: 'Refunded', color: '#159B59' }
  if (/cancel|void/.test(s)) return { text: 'Cancelled', color: '#8A94A6' }
  if (/expire/.test(s)) return { text: 'Expired', color: '#8A94A6' }
  if (/pend|auth|process|initiat|queue|await|hold|review|submitted/.test(s)) return { text: 'Pending', color: '#F59E0B' }
  return { text: 'Completed', color: '#159B59' }
}

const KIND_TITLE: Record<NonNullable<CardTx['kind']>, string> = { purchase: 'Purchase', refund: 'Refund', topup: 'Top-up', withdraw: 'Withdrawal', fee: 'Card fee' }
/** An amount in its own currency, for a card payment made in another one. */
const inOwnCurrency = (code: string, n: number) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: code }).format(n) } catch { return `${code} ${n.toFixed(2)}` } }

/** One card transaction: the merchant, what happened (pending, declined and why, refunded) and when, and the amount. A payment that did not go through shows no sign. */
export function TxRow({ t }: { t: CardTx }) {
  const st = txStatus(t.status)
  const when = txWhen(t.createdAt)
  const notDone = st.text === 'Declined' || st.text === 'Failed' || st.text === 'Cancelled' || st.text === 'Expired' || st.text === 'Reversed'
  const title = t.merchant ?? KIND_TITLE[t.kind ?? 'purchase']
  const incoming = t.sign === '+' && !notDone
  const amount = t.amountUsd !== undefined ? money(t.amountUsd) : t.amount !== undefined && t.currency ? inOwnCurrency(t.currency, t.amount) : ''
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', fontFamily: F }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: '#0B0D12', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600 }}>{title.charAt(0).toUpperCase()}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ display: 'block', marginTop: 1, fontSize: 12.5, color: T3 }}><span style={{ color: st.color, fontWeight: 500 }}>{st.text}</span>{when ? ` · ${when}` : ''}</span>
        {notDone && t.reason && <span style={{ display: 'block', marginTop: 1, fontSize: 12, color: T3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.reason}</span>}
      </span>
      <span style={{ fontSize: 14.5, fontWeight: 500, color: incoming ? '#159B59' : TEXT, flexShrink: 0, fontVariantNumeric: 'tabular-nums', textDecoration: notDone ? 'line-through' : 'none', opacity: notDone ? 0.6 : 1 }}>{amount ? `${incoming ? '+' : st.text === 'Completed' || st.text === 'Pending' ? '-' : ''}${amount}` : ''}</span>
    </div>
  )
}

const LOG_LABEL: Record<CardLogEntry['type'], string> = { topup: 'Top-up', withdraw: 'Withdrawn to held money', issue: 'Card created', freeze: 'Card frozen', unfreeze: 'Card unfrozen', close: 'Card closed' }

/** A top-up (pending until it lands), a withdrawal from the card, the card being made, frozen, unfrozen or closed. */
function LogRow({ e }: { e: CardLogEntry }) {
  const pending = e.status === 'pending', failed = e.status === 'failed'
  const money_ = e.type === 'topup' || e.type === 'withdraw' || e.type === 'issue'
  const sign = e.type === 'withdraw' ? '-' : '+'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', fontFamily: F }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: 'rgba(18,89,245,0.12)', color: '#1259F5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, fontWeight: 600 }}>{e.type === 'withdraw' ? '↓' : money_ ? '↑' : '•'}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500, color: TEXT }}>{LOG_LABEL[e.type]}</span>
        <span style={{ display: 'block', marginTop: 1, fontSize: 12.5, color: T3 }}>{pending && <span style={{ color: '#F59E0B', fontWeight: 500 }}>Pending · </span>}{failed && <span style={{ color: '#EF4444', fontWeight: 500 }}>Did not go through · </span>}{txWhen(e.at)}</span>
      </span>
      <span style={{ fontSize: 14.5, fontWeight: 500, color: failed ? '#8A94A6' : e.type === 'withdraw' ? TEXT : pending ? '#F59E0B' : '#159B59', flexShrink: 0, fontVariantNumeric: 'tabular-nums', textDecoration: failed ? 'line-through' : 'none' }}>{money_ && e.amountUsd > 0 ? `${sign}${money(e.amountUsd)}` : ''}</span>
    </div>
  )
}

type Row = { at: number; node: ReactNode; key: string }

/** Everything on the card, newest first: what was spent, and what was put on or taken off it. */
export function HistorySheet({ address, card }: Omit<P, 'pinMode'>) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const { error, run } = useRun()
  useEffect(() => {
    const t = setTimeout(() => {
      void run(async () => {
        const [spent, log] = await Promise.all([
          act<{ transactions?: CardTx[] }>(address, card, 'card-transactions'),
          // The card's own history is a bonus: if it cannot be read, spending still shows.
          act<{ entries?: CardLogEntry[] }>(address, card, 'card-history').catch(() => ({ entries: [] as CardLogEntry[] })),
        ])
        const when = (iso?: string) => { const d = iso ? Date.parse(iso) : NaN; return Number.isFinite(d) ? d : 0 }
        const all: Row[] = [
          ...(spent.transactions ?? []).map(t => ({ at: when(t.createdAt), key: `t_${t.id}`, node: <TxRow t={t} /> })),
          ...(log.entries ?? []).map(e => ({ at: when(e.at), key: `l_${e.id}`, node: <LogRow e={e} /> })),
        ].sort((a, b) => b.at - a.at)
        setRows(all)
      })
    }, 0)
    return () => clearTimeout(t)
  }, [address, card]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ fontFamily: F }}>
      {error && <Err text={error} />}
      {card.availableUsd !== undefined && (
        <div style={{ textAlign: 'center', padding: '0 0 14px' }}>
          <div style={{ fontSize: 12.5, color: T2 }}>On the card now</div>
          <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em', color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{money(card.availableUsd)}</div>
        </div>
      )}
      {rows === null && !error && <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{[0, 1, 2, 3].map(i => <Skeleton key={i} h={44} r={14} />)}</div>}
      {rows?.length === 0 && <div style={{ fontSize: 14, color: T2, textAlign: 'center', padding: '28px 0' }}>Nothing on this card yet</div>}
      {rows && rows.length > 0 && <Group>{rows.map(r => <div key={r.key}>{r.node}</div>)}</Group>}
    </div>
  )
}

/** Closing a card cannot be undone, so this asks first and says what will happen. */
export function CloseSheet({ address, card, pinMode, onDone, onCancel }: P & { onDone: () => void; onCancel: () => void }) {
  const { busy, error, run } = useRun()
  const [pin, setPin] = useState('')
  return (
    <div style={{ fontFamily: F }}>
      {error && <Err text={error} />}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 18, background: 'rgba(220,70,82,0.08)', marginBottom: 14 }}>
        <AlertTriangle size={20} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ fontSize: 14, lineHeight: 1.5, color: TEXT }}>
          <b>Close the card{card.last4 ? ` ending ${card.last4}` : ''}?</b>
          <div style={{ color: T2, marginTop: 4 }}>This cannot be undone.{card.availableUsd ? ` It still holds ${money(card.availableUsd)}. Withdraw it first.` : ''}</div>
        </div>
      </div>
      {pinInput(pinMode, pin, setPin)}
      <div style={{ display: 'flex', gap: 10 }}>
        <Btn ghost onClick={onCancel}>Keep card</Btn>
        <button onClick={() => void run(async () => { await act(address, card, 'card-close', { pin }); toast.success('Card closed'); onDone() })} disabled={busy || !pinReady(pinMode, pin)}
          style={{ width: '100%', height: 50, borderRadius: 14, border: 'none', background: '#EF4444', color: '#fff', fontSize: 15, fontWeight: 600, fontFamily: F, opacity: busy ? 0.6 : 1, cursor: busy ? 'not-allowed' : 'pointer' }}>
          {busy ? 'Closing…' : 'Yes, close card'}
        </button>
      </div>
    </div>
  )
}
