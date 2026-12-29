/**
 * The fees of an account outside Africa, shown before it is opened and beside it afterwards.
 *  - AcctFeePlan: what opening costs ($1, paid first) and the monthly fee ($2, 12:00am on the 1st) the person agrees to.
 *  - AcctFeeRow: for an account that is open: its monthly fee, the next charge, and the way to close it (stopping the fee).
 */
import { accountIsFree } from '../../lib/account-currencies'
import { useState } from 'react'
import { Check } from 'lucide-react'
import { callCustomer } from '../../lib/proxim-customer'
import { Btn, Err, F, T2, T3, TEXT, BDR, SURF2, BLUE, errText } from './ui'
import { useCardFee } from './useCardFee'
import { CardSourcePicker, pickSource, useCardSources, type CardSource } from './CardSource'
import { PinInput } from './PinInput'

export interface AcctFees {
  openFeeUsd: number; monthlyFeeUsd: number; noticeDays: number; exempt: boolean; creditUsd: number
  /** Each currency's monthly price in dollars. */
  monthly?: Record<string, { usd: number }>
  subs: Array<{ currency: string; status: 'active' | 'past_due' | 'closed'; nextChargeAt: number; agreedAt: number; monthlyUsd?: number }>
}
/** A tick box that always shows: the app's global input styling hides a plain checkbox. */
function Tick({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label="I agree"
      onClick={e => { e.stopPropagation(); onChange(!checked) }}
      style={{ width: 22, height: 22, minWidth: 22, minHeight: 22, flexShrink: 0, padding: 0, marginTop: 1, borderRadius: 6, border: `2px solid ${checked ? BLUE : '#9AA3B2'}`, background: checked ? BLUE : '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
      {checked && <Check size={14} color="#fff" strokeWidth={3} />}
    </button>
  )
}
const usd = (n: number) => `$${n.toFixed(2)}`
/** The monthly price of an account in one currency. */
const priceOf = (f: AcctFees, currency: string) => f.monthly?.[currency]?.usd ?? f.monthlyFeeUsd
/** The date of a charge, in Nigerian time. */
const chargeDate = (at: number) => new Date(at + 3_600_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const Row = ({ k, v }: { k: string; v: string }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 14, fontFamily: F }}>
    <span style={{ color: T2 }}>{k}</span><span style={{ color: TEXT, fontWeight: 600, textAlign: 'right' }}>{v}</span>
  </div>
)

/** Before opening: the prices, the agreement, and the button that pays the opening fee and opens the account. */
export function AcctFeePlan({ address, currency, fees, busy, onConfirm, onCancel }: { address: string; currency: string; fees: AcctFees; busy: boolean; onConfirm: (how: { fundFrom?: 'held'; pin?: string; monthlyUsd?: number }) => Promise<void>; onCancel: () => void }) {
  const { ensureOpenFeePaid } = useCardFee(address)
  const sources = useCardSources(address)
  const [chosen, setChosen] = useState<CardSource | null>(null)
  const [pin, setPin] = useState('')
  const [agree, setAgree] = useState(false)
  const [working, setWorking] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const owed = Math.max(0, fees.openFeeUsd - fees.creditUsd)
  const source = owed <= 0 ? 'wallet' : (chosen ?? pickSource(sources, owed))
  const go = async () => {
    setWorking(true); setError(''); setNote('')
    try {
      // From the wallet the fee is paid on the network first (EURC is converted if USDC is short). From held money it is taken first, with the PIN.
      if (source === 'held') { setNote('Opening your account…'); await onConfirm({ fundFrom: 'held', pin, monthlyUsd: priceOf(fees, currency) }) }
      else { await ensureOpenFeePaid(setNote); setNote('Opening your account…'); await onConfirm({ monthlyUsd: priceOf(fees, currency) }) }
    } catch (e) { setError(errText(e)) }
    setWorking(false); setNote('')
  }
  return (
    <div style={{ background: SURF2, borderRadius: 14, padding: '14px 14px 12px', marginBottom: 12, fontFamily: F }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, marginBottom: 6 }}>{currency} account fees</div>
      <Row k="Opening fee (once)" v={usd(fees.openFeeUsd)} />
      <Row k="Monthly fee" v={usd(priceOf(fees, currency))} />
      {fees.creditUsd > 0 && <Row k="Credit already paid" v={usd(Math.min(fees.creditUsd, fees.openFeeUsd))} />}
      <div style={{ fontSize: 13, color: T2, lineHeight: 1.55, margin: '6px 0 10px' }}>
        {fees.openFeeUsd > 0 ? 'The opening fee is paid in USDC from your wallet before the account is made. ' : 'There is no opening fee. '}The monthly fee is charged at 12:00am on the 1st of every month, starting on the next 1st. You can pay it ahead from your wallet. Otherwise it is taken from your account, or from the next money you receive in it. We tell you {fees.noticeDays} days before each charge, and you can close the account at any time to stop it.
      </div>
      <div onClick={() => setAgree(!agree)} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, color: TEXT, lineHeight: 1.45, marginBottom: 12, cursor: 'pointer' }}>
        <Tick checked={agree} onChange={setAgree} />
        <span>I agree to pay {usd(priceOf(fees, currency))} every month for this account, charged by Nαn.</span>
      </div>
      {owed > 0 && <CardSourcePicker sources={sources} value={source} onChange={setChosen} need={owed} />}
      {owed > 0 && source === 'held' && <PinInput value={pin} onChange={setPin} label="Enter your PIN" length={4} />}
      {error && <Err text={error} />}
      {note && <div role="status" style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{note}</div>}
      <Btn onClick={() => void go()} disabled={!agree || working || busy || (owed > 0 && !source) || (source === 'held' && owed > 0 && pin.length < 4)}>{working || busy ? 'Please wait…' : owed > 0 ? `Pay ${usd(owed)} and open ${currency} account` : `Open ${currency} account`}</Btn>
      <button type="button" onClick={onCancel} disabled={working} style={{ width: '100%', border: 'none', background: 'none', color: T3, fontFamily: F, fontSize: 13, padding: '10px 0 0', cursor: 'pointer' }}>Cancel</button>
    </div>
  )
}

/** Beside an open account: its monthly fee, the next charge, and closing it. An account from before the fees asks for the person's agreement. */
export function AcctFeeRow({ address, currency, fees, onChanged }: { address: string; currency: string; fees: AcctFees; onChanged: () => void }) {
  const sub = fees.subs.find(s => s.currency === currency && s.status !== 'closed')
  const { ensureOpenFeePaid } = useCardFee(address)
  const [paying, setPaying] = useState('')
  const [agree, setAgree] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (action: 'acct-fee-agree' | 'acct-close') => {
    setBusy(true); setError('')
    try { await callCustomer(address, action, { currency, agree: true }); setConfirm(false); onChanged() } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  /** The person approves the month's fee from their own wallet (USDC, or EURC converted). It is used first when the charge runs. */
  const payFromWallet = async () => {
    setPaying('Please wait…'); setError('')
    try { await ensureOpenFeePaid(m => setPaying(m), 'monthly', currency); setPaying(''); onChanged() } catch (e) { setError(errText(e)); setPaying('') }
  }
  // Naira and owner-linked accounts carry no fees, but every account can be closed.
  const showFees = !fees.exempt && !accountIsFree(currency)
  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${BDR}`, fontFamily: F }}>
      {error && <Err text={error} />}
      {!showFees ? null : sub ? (
        <div style={{ fontSize: 13, color: T2, lineHeight: 1.5 }}>
          {usd(sub.monthlyUsd ?? fees.monthlyFeeUsd)} a month · next charge 12:00am, {chargeDate(sub.nextChargeAt)}
          {sub.status === 'past_due' && <span style={{ color: '#EF4444', fontWeight: 600 }}> · last charge not paid. Pay it from your wallet, or it is taken from the next money you receive. You can also close the account.</span>}
          <div style={{ marginTop: 8 }}>
            <Btn small ghost onClick={() => void payFromWallet()} disabled={!!paying}>{paying || `Pay ${usd(sub.monthlyUsd ?? fees.monthlyFeeUsd)} from my wallet`}</Btn>
            <span style={{ fontSize: 12, color: T3, marginLeft: 8 }}>Used first on the 1st. Otherwise it is taken from your account, or from the next money you receive in it.</span>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: 13, color: T2, lineHeight: 1.5, marginBottom: 8 }}>This account costs {usd(priceOf(fees, currency))} a month, charged at 12:00am on the 1st. Approve it to keep the account open.</div>
          <div onClick={() => setAgree(!agree)} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, color: TEXT, marginBottom: 8, cursor: 'pointer' }}>
            <Tick checked={agree} onChange={setAgree} />
            <span>I agree to pay {usd(priceOf(fees, currency))} every month for this account.</span>
          </div>
          <Btn small onClick={() => void run('acct-fee-agree')} disabled={!agree || busy}>{busy ? 'Saving…' : 'Approve monthly fee'}</Btn>
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        {confirm ? (
          <div style={{ fontSize: 13, color: TEXT, lineHeight: 1.5 }}>
            Close your {currency} account?{showFees ? ' This stops the monthly fee.' : ''} It must be empty first, and it will no longer be listed here.
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <Btn small onClick={() => void run('acct-close')} disabled={busy}>{busy ? 'Closing…' : 'Yes, close it'}</Btn>
              <Btn small ghost onClick={() => setConfirm(false)} disabled={busy}>Keep it</Btn>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} style={{ border: 'none', background: 'none', padding: 0, color: '#EF4444', fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Close this account</button>
        )}
      </div>
    </div>
  )
}
