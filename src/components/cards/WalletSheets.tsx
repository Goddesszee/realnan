/** Sheets for the card wallet: add money to it and make a new card. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { toast } from 'sonner'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { attemptIsOpen, callCustomer, money, newAttemptId } from '../../lib/proxim-customer'
import { BDR, BLUE, Btn, Err, F, Line, T2, errText, field } from './ui'
import { PinInput } from './PinInput'
import { useWalletFunding } from './useWalletFunding'

export function FundSheet({ arc, onDone }: { arc: string; onDone: () => void }) {
  const { address, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address, chainId, connector, switchChainAsync }), [address, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  if (!arc) return <div style={{ fontSize: 14, color: T2 }}>Your funding address is not ready yet. Close this and try again in a moment.</div>
  const go = async () => {
    setBusy(true); setError('')
    try {
      await sendUsdcOnArc({
        to: arc, amount: formatUsdc(Number(amount)), env, notify: setProgress,
        sendFromPinWallet: async (to, amt) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      toast.success('Sent. Your card wallet updates shortly.')
      onDone()
    } catch (e) { setError(errText(e)) }
    setBusy(false); setProgress('')
  }
  return (
    <div>
      {error && <Err text={error} />}
      <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USDC" aria-label="Amount to add" style={field} />
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void go()} disabled={busy || !(Number(amount) > 0)}>{busy ? 'Sending…' : 'Add to card wallet'}</Btn>
    </div>
  )
}

export function NewCardSheet({ address, arc, onDone }: { address: string; arc: string; onDone: () => void }) {
  const ensureFunded = useWalletFunding(address, arc)
  const [progress, setProgress] = useState('')
  const [form, setForm] = useState({ amount: '', name: '', pin: '', type: 'virtual' as 'virtual' | 'disposable' })
  const [fee, setFee] = useState<{ feeUsd?: number; totalDebitUsd?: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const amt = Number(form.amount)
    const t = setTimeout(() => {
      if (!(amt >= 1)) { setFee(null); return }
      callCustomer<{ quote?: { feeUsd?: number; totalDebitUsd?: number } }>(address, 'card-quote', { amountUsd: amt, kind: 'issue', cardType: form.type })
        .then(r => setFee(r.quote ?? null)).catch(() => setFee(null))
    }, 400)
    return () => clearTimeout(t)
  }, [address, form.amount, form.type])

  const attempt = useRef('')
  const go = async () => {
    setBusy(true); setError('')
    attempt.current = attempt.current || newAttemptId()
    try {
      // The card is paid from the card wallet. If it holds less than the card needs, the rest comes from the person's own wallet first.
      const amt = Number(form.amount)
      await ensureFunded(fee?.totalDebitUsd ?? Math.ceil((amt * 1.05 + 0.5) * 100) / 100, setProgress)
      setProgress('Creating your card…')
      await callCustomer(address, 'card-issue', { amountUsd: Number(form.amount), cardName: form.name, cardType: form.type, pin: form.pin, attemptId: attempt.current })
      attempt.current = ''
      toast.success('Card created')
      onDone()
    } catch (e) {
      // No answer (timeout): keep the same reference so a retry cannot make a second card. A clear answer means nothing was made.
      if (!attemptIsOpen(e)) attempt.current = ''
      setError(errText(e))
    }
    setBusy(false); setProgress('')
  }
  return (
    <div>
      {error && <Err text={error} />}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
        {([['virtual', 'Reusable'], ['disposable', 'Single use']] as const).map(([id, name]) => (
          <button key={id} onClick={() => setForm(f => ({ ...f, type: id }))} aria-pressed={form.type === id}
            style={{ height: 42, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, border: `1px solid ${form.type === id ? BLUE : BDR}`, background: form.type === id ? 'rgba(22,119,255,0.14)' : 'transparent', color: form.type === id ? BLUE : T2 }}>{name}</button>
        ))}
      </div>
      <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value.slice(0, 40) }))} placeholder="Card name (optional)" aria-label="Card name" style={field} />
      <input value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value.replace(/[^0-9.]/g, '') }))} inputMode="decimal" placeholder="Amount to load in USD" aria-label="Amount" style={field} />
      <PinInput value={form.pin} onChange={v => setForm(f => ({ ...f, pin: v }))} label="Your PIN" />
      <div style={{ marginBottom: 12 }}>
        <Line k="Card creation cost" v={fee ? money(fee.feeUsd) : '-'} />
        <Line k="Loaded on the card" v={Number(form.amount) >= 1 ? money(Number(form.amount)) : '-'} />
        <Line k="Total you pay" v={fee ? money(fee.totalDebitUsd) : '-'} />
        {!fee && <div style={{ fontSize: 12.5, color: T2, marginTop: 4 }}>Enter at least $1 to see the cost.</div>}
      </div>
      {progress && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>{progress}</div>}
      <Btn onClick={() => void go()} disabled={busy || !(Number(form.amount) >= 1) || form.pin.length < 6}>{busy ? 'Creating…' : 'Create card'}</Btn>
    </div>
  )
}
