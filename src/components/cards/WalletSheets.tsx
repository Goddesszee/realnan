/** Sheets for the card wallet: add money to it and make a new card. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { toast } from 'sonner'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { attemptIsOpen, callCustomer, CustomerError, money, newAttemptId } from '../../lib/proxim-customer'
import { BDR, BLUE, Btn, Err, F, Line, T2, errText, field } from './ui'
import { PinInput, cardPinLength, type CardPinMode } from './PinInput'
import { SuccessSplash } from '../ui/SuccessSplash'
import { useWalletFunding } from './useWalletFunding'
import { CardSourcePicker, pickSource, useCardSources, type CardSource } from './CardSource'
import { CARD_MIN_USD } from '../../lib/card-limits'
import { CARD_CREATE_MARKUP_USD } from '../../lib/fees'
import { CARD_FEE_LABEL, useCardFee } from './useCardFee'
import { CARD_FUND_SUGGEST_USD } from './FundFirst'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { walletOpts } from '../../lib/business-wallet'

export function FundSheet({ arc, onDone }: { arc: string; onDone: () => void }) {
  const { address, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address, chainId, connector, switchChainAsync }), [address, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  // In the business workspace the money comes from the business wallet, never from the person's own wallet.
  const { business, wallet: bizWallet } = useBusinessMode()
  const [amount, setAmount] = useState(String(CARD_FUND_SUGGEST_USD))
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  if (!arc) return <div style={{ fontSize: 14, color: T2 }}>Funding address not ready. Try again.</div>
  const go = async () => {
    setBusy(true); setError('')
    try {
      if (business && !bizWallet) throw new Error('Set up your business wallet on Home and add USDC to it first.')
      await sendUsdcOnArc({
        to: arc, amount: formatUsdc(Number(amount)), env, notify: setProgress, viaCircle: business && !!bizWallet,
        sendFromPinWallet: async (to, amt) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC', ...(business ? walletOpts(bizWallet) : {}) })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      toast.success('Sent. Your balance updates shortly.')
      onDone()
    } catch (e) { setError(errText(e)) }
    setBusy(false); setProgress('')
  }
  return (
    <div>
      
      {error && <Err text={error} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 10 }}>
        {[5, 10, 20, 50].map(v => (
          <button key={v} onClick={() => setAmount(String(v))} disabled={busy} aria-pressed={Number(amount) === v}
            style={{ height: 42, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, border: `1px solid ${Number(amount) === v ? BLUE : BDR}`, background: Number(amount) === v ? 'rgba(18,89,245,0.14)' : 'transparent', color: Number(amount) === v ? BLUE : T2 }}>${v}</button>
        ))}
      </div>
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USDC" aria-label="Amount to add" style={field} />
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void go()} disabled={busy || !(Number(amount) > 0)}>{busy ? 'Sending…' : `Add ${Number(amount) > 0 ? money(Number(amount)) : 'money'}`}</Btn>
    </div>
  )
}

/** What Proxim's card quote says. `creationFeeUsd` is $1.25 for a reusable card and $0 for a single-use one; `userTotalUsd` is everything the person pays. */
interface CardQuote { creationFeeUsd?: number; feeUsd?: number; userTotalUsd?: number; totalDebitUsd?: number }
const firstNumber = (...v: Array<number | string | undefined>): number | undefined => { for (const x of v) { if (x !== undefined && x !== null && x !== '' && Number.isFinite(Number(x))) return Number(x) } return undefined }

interface IssuedCard { cardId?: string; last4?: string; cardName?: string }

/** Makes a new card. When it is made, a success screen shows it and offers its details, so the person can use it to pay straight away. */
export function NewCardSheet({ address, arc, pinMode, onDone }: { address: string; arc: string; pinMode: CardPinMode; onDone: (made?: { cardId?: string; showDetails?: boolean }) => void }) {
  const ensureFunded = useWalletFunding(address, arc)
  const { ensureFeePaid, cardFee } = useCardFee(address)
  const sources = useCardSources(address)
  const [chosen, setChosen] = useState<CardSource | null>(null)
  const [progress, setProgress] = useState('')
  const [form, setForm] = useState({ amount: '', name: '', pin: '', type: 'virtual' as 'virtual' | 'disposable' })
  const [fee, setFee] = useState<CardQuote | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState<{ cardId?: string; last4?: string; name: string; loaded: number; single: boolean } | null>(null)

  useEffect(() => {
    const amt = Number(form.amount)
    const t = setTimeout(() => {
      if (!(amt >= CARD_MIN_USD)) { setFee(null); return }
      callCustomer<{ quote?: CardQuote }>(address, 'card-quote', { amountUsd: amt, kind: 'issue', cardType: form.type })
        .then(r => setFee(r.quote ?? null)).catch(() => setFee(null))
    }, 400)
    return () => clearTimeout(t)
  }, [address, form.amount, form.type])

  /** What the person pays: the card's load plus its creation cost. Never less than the load, even when the quote leaves a figure out. */
  const partnerCreation = fee ? firstNumber(fee.creationFeeUsd, fee.feeUsd) : undefined
  // Every new card, reusable or single use, shows the partner's creation cost plus Nαn's $0.25 (that $0.25 is paid to Nαn with the 3%).
  const creationCost = partnerCreation !== undefined ? Math.round((partnerCreation + CARD_CREATE_MARKUP_USD) * 100) / 100 : undefined
  /** Nαn's whole fee for a new card: the 3% and the $0.25 that is part of the creation cost shown. */
  const nanFee = (amt: number) => cardFee(amt, true)
  const totalPay = (amt: number): number | undefined => {
    if (!(amt >= CARD_MIN_USD) || !fee) return undefined
    // Proxim's own total ($4.50 for a $3 reusable card: load, creation cost and load fee). Without one, the load plus the creation cost is the least it can be.
    return firstNumber(fee.userTotalUsd, fee.totalDebitUsd) ?? Math.round((amt + (creationCost ?? 0)) * 100) / 100
  }

  // What the card costs in all: its load and creation cost, plus Nαn's fee. The person pays it from whichever balance they pick.
  const needNow = (totalPay(Number(form.amount)) ?? Number(form.amount) ?? 0) + nanFee(Number(form.amount))
  const source = chosen ?? pickSource(sources, needNow)
  const available = source === 'wallet' ? sources.walletUsd : source === 'held' ? sources.heldUsd : 0
  const enough = !!source && available + 0.005 >= needNow
  const attempt = useRef('')
  const go = async () => {
    setBusy(true); setError('')
    attempt.current = attempt.current || newAttemptId()
    try {
      const amt = Number(form.amount)
      const held = source === 'held'
      if (!held) {
        // The card is paid from the card wallet. If it holds less than the card needs, the rest comes from the person's own wallet first.
        // The 3% Nαn fee is paid and confirmed on the network FIRST, before any money goes to the card partner; the server refuses to make the card without it.
        await ensureFeePaid(amt, setProgress, { kind: 'issue', attemptId: attempt.current, cardType: form.type })
        await ensureFunded(totalPay(amt) ?? Math.ceil((amt * 1.05 + 0.5) * 100) / 100, setProgress)
      }
      setProgress('Creating your card…')
      const issue = () => callCustomer<{ card?: IssuedCard; cardId?: string; last4?: string }>(address, 'card-issue', { amountUsd: Number(form.amount), cardName: form.name, cardType: form.type, pin: form.pin, attemptId: attempt.current, ...(held ? { fundFrom: 'held' } : {}) })
      let r
      try { r = await issue() } catch (e) {
        // The held money could not cover Nαn's fee: if the wallet can, the fee is paid from it and the card is still paid from the held money.
        if (held && e instanceof CustomerError && e.code === 'fee_not_covered' && sources.walletUsd >= nanFee(amt)) {
          await ensureFeePaid(amt, setProgress, { kind: 'issue', attemptId: attempt.current, cardType: form.type })
          setProgress('Creating your card…')
          r = await issue()
        } else throw e
      }
      attempt.current = ''
      setMade({ cardId: r.card?.cardId ?? r.cardId, last4: r.card?.last4 ?? r.last4, name: form.name.trim(), loaded: amt, single: form.type === 'disposable' })
    } catch (e) {
      // No answer (timeout): keep the same reference so a retry cannot make a second card. A clear answer means nothing was made.
      if (!attemptIsOpen(e)) attempt.current = ''
      setError(errText(e))
    }
    setBusy(false); setProgress('')
  }
  if (made) {
    return (
      <SuccessSplash
        title={made.single ? 'Single-use card created' : 'Card created'} amount={money(made.loaded)} detail="Your card is ready."
        rows={[...(made.name ? [['Name', made.name] as [string, string]] : []), ...(made.last4 ? [['Card', `•••• ${made.last4}`] as [string, string]] : []), ['Loaded', money(made.loaded)]]}
        secondary={{ label: 'View card details', onClick: () => onDone({ cardId: made.cardId, showDetails: true }) }}
        onDone={() => onDone({ cardId: made.cardId })} doneLabel="Done"
      />
    )
  }
  return (
    <div>
      {error && <Err text={error} />}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
        {([['virtual', 'Reusable'], ['disposable', 'Single use']] as const).map(([id, name]) => (
          <button key={id} onClick={() => setForm(f => ({ ...f, type: id }))} aria-pressed={form.type === id}
            style={{ height: 42, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, border: `1px solid ${form.type === id ? BLUE : BDR}`, background: form.type === id ? 'rgba(18,89,245,0.14)' : 'transparent', color: form.type === id ? BLUE : T2 }}>{name}</button>
        ))}
      </div>
      <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value.slice(0, 40) }))} placeholder="Card name (optional)" aria-label="Card name" style={field} />
      <input value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value.replace(/[^0-9.]/g, '') }))} inputMode="decimal" placeholder={`Amount to load in USD (minimum $${CARD_MIN_USD})`} aria-label="Amount" style={field} />
      {!(Number(form.amount) >= CARD_MIN_USD) && (
        <div role="status" style={{ fontSize: 12.5, color: Number(form.amount) > 0 ? '#EF4444' : T2, margin: '-2px 0 12px' }}>{Number(form.amount) > 0 ? `The smallest amount is $${CARD_MIN_USD}.` : `Enter at least $${CARD_MIN_USD} to continue.`}</div>
      )}
      {/* Nothing about cost is shown until there is an amount to pay. Then: where it comes from, what it costs in all, and the PIN that approves it. */}
      {Number(form.amount) >= CARD_MIN_USD && (
        <>
          <CardSourcePicker sources={sources} value={source} onChange={setChosen} need={needNow} />
          <div style={{ marginBottom: 12 }}>
            <Line k="Card creation cost" v={creationCost !== undefined ? money(creationCost) : 'Checking…'} />
            <Line k="Loaded on the card" v={money(Number(form.amount))} />
            <Line k={CARD_FEE_LABEL} v={money(cardFee(Number(form.amount)))} />
            <Line k="Total you pay" v={totalPay(Number(form.amount)) !== undefined ? money((totalPay(Number(form.amount)) ?? 0) + nanFee(Number(form.amount))) : 'Checking…'} />
          </div>
          <PinInput value={form.pin} onChange={v => setForm(f => ({ ...f, pin: v }))} label={pinMode === 'owner' ? 'Approve with your business account PIN' : 'Approve with your PIN'} length={4} exact={pinMode === 'owner'} />
        </>
      )}
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void go()} disabled={busy || !(Number(form.amount) >= CARD_MIN_USD) || form.pin.length < cardPinLength(pinMode) || !enough}>{busy ? 'Creating…' : 'Create card'}</Btn>
    </div>
  )
}
