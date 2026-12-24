/** Move dollars between the person's own personal and business accounts. Approved with the PIN of the account the money leaves. */
import { useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { attemptIsOpen, callCustomer, money, newAttemptId, type AccountKind } from '../../lib/proxim-customer'
import { Btn, Err, F, GREEN, T2, TEXT, errText, field, label } from './ui'
import { PinInput, PIN_LENGTH } from './PinInput'

/** `available`: the dollars the account can move (USDC plus held dollars), when known. It powers the Move all shortcut. */
export function MoveMoney({ address, kind, onDone, available }: { address: string; kind: AccountKind; onDone: () => void; available?: number }) {
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  const attempt = useRef(newAttemptId())
  const to: AccountKind = kind === 'business' ? 'personal' : 'business'
  const n = Number(amount)
  const valid = /^\d{1,7}(\.\d{1,2})?$/.test(amount) && n >= 0.5
  /** Set when a move was refused for the transfer fee: the most that fits with the fee, so one tap sends it. */
  const [fits, setFits] = useState<number | null>(null)

  const go = async () => {
    setBusy(true); setError(''); setFits(null)
    try {
      await callCustomer(address, 'move', { amountUsdc: n, pin, attemptId: attempt.current, accountKind: kind })
      setSent(n); setPin(''); attempt.current = newAttemptId(); onDone()
    } catch (e) {
      setPin('')
      // A reply from the server means nothing moved, so the next try gets a new reference. No reply keeps it, so a retry can never move it twice.
      if (!attemptIsOpen(e)) attempt.current = newAttemptId()
      const msg = errText(e)
      setError(msg)
      // "...transfer ($1.00) + fees ($0.02) = $1.02": the fee is a share of the amount, so the most that fits is what is held divided by (1 + that share).
      const m = /transfer \(\$([\d.]+)\)\s*\+\s*fees \(\$([\d.]+)\)/i.exec(msg)
      if (m && Number(m[1]) > 0) {
        const have = Math.min(available ?? n, n)
        const best = Math.floor((have / (1 + Number(m[2]) / Number(m[1]))) * 100) / 100
        if (best >= 0.5 && best < n) setFits(best)
      }
    }
    setBusy(false)
  }

  if (sent !== null) {
    return <div style={{ fontFamily: F, display: 'flex', alignItems: 'center', gap: 8, color: GREEN, fontSize: 15, fontWeight: 600 }}><Check size={18} /> {money(sent)} is on its way to your {to} account.</div>
  }
  return (
    <div style={{ fontFamily: F }}>
      <div style={{ fontSize: 14, color: T2, marginBottom: 12 }}>From your <b style={{ color: TEXT }}>{kind}</b> account to your <b style={{ color: TEXT }}>{to}</b> account.</div>
      <div style={{ ...label, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Amount (USD)</span>
        {available !== undefined && available >= 0.5 && (
          <button type="button" onClick={() => setAmount((Math.floor(available * 100) / 100).toFixed(2))} style={{ border: 'none', background: 'none', padding: 0, fontFamily: F, fontSize: 13, fontWeight: 600, color: 'var(--nan-blue)', cursor: 'pointer' }}>
            Move all ${(Math.floor(available * 100) / 100).toFixed(2)}
          </button>
        )}
      </div>
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0.00" aria-label="Amount in dollars" style={{ ...field, fontSize: 22, fontWeight: 600 }} />
      <PinInput value={pin} onChange={setPin} label={`Enter your ${kind} account PIN`} />
      {error && <Err text={error} />}
      {fits !== null && <Btn ghost onClick={() => { setAmount(fits.toFixed(2)); setError(''); setFits(null) }}>Move ${fits.toFixed(2)} instead</Btn>}
      <Btn onClick={() => void go()} disabled={busy || !valid || pin.length < PIN_LENGTH}>{busy ? 'Moving…' : `Move to ${to}`}</Btn>
    </div>
  )
}
