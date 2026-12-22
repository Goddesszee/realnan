/** Savings: put USDC from your NAN balance into a yield vault, see what it has earned, and take it all back out. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { callCustomer, CustomerError, newAttemptId } from '../../lib/proxim-customer'
import { apyPercent, list, pickNum, usd, type Obj } from '../../lib/earn'
import { Btn, Card, Err, F, Line, T2, T3, errText, field, label } from './ui'
import { PinInput, PIN_LENGTH } from './PinInput'

export function Savings({ address }: { address: string }) {
  const [rates, setRates] = useState<Obj | null>(null)
  const [pos, setPos] = useState<Obj | null>(null)
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [mode, setMode] = useState<'idle' | 'deposit' | 'withdraw'>('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const attempt = useRef('')

  const load = useCallback(async () => {
    const [r, p] = await Promise.all([
      callCustomer<Obj>(address, 'savings-rates').catch(() => null),
      callCustomer<Obj>(address, 'savings-position').catch(() => null),
    ])
    setRates(r); setPos(p)
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const apy = apyPercent(rates) ?? apyPercent(list(rates, 'vaults')[0])
  const principal = pickNum(pos, 'principalUsdc', 'principal', 'activePrincipalUsdc', 'depositedUsdc')
  const earned = pickNum(pos, 'netYieldUsdc', 'accruedNetYieldUsdc', 'netYield', 'yieldUsdc', 'accruedYield')
  const hasPosition = (principal ?? 0) > 0

  const close = () => { setMode('idle'); setPin(''); setAmount(''); setError('') }
  const go = async () => {
    setBusy(true); setError('')
    attempt.current = attempt.current || newAttemptId()
    try {
      if (mode === 'deposit') await callCustomer(address, 'savings-deposit', { amountUsdc: Number(amount), pin, attemptId: attempt.current })
      else await callCustomer(address, 'savings-withdraw', { pin, attemptId: attempt.current })
      attempt.current = ''
      toast.success(mode === 'deposit' ? 'Added to savings' : 'Savings withdrawn')
      close(); await load()
    } catch (e) {
      // No answer: keep the same reference so a retry can never move the money twice. A clear answer means nothing moved.
      if (e instanceof CustomerError && e.code && !/timeout|unreachable/i.test(e.code)) attempt.current = ''
      setPin(''); setError(errText(e))
    }
    setBusy(false)
  }

  if (rates === null && pos === null) return null
  return (
    <Card>
      <div style={label}>Savings</div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
        <span style={{ fontFamily: F, fontSize: 26, fontWeight: 700 }}>{usd(principal ?? 0)}</span>
        {apy !== undefined && <span style={{ fontFamily: F, fontSize: 13, color: T2 }}>About {apy.toFixed(2)}% a year</span>}
      </div>
      {hasPosition && earned !== undefined && <Line k="Earned so far" v={usd(earned)} />}
      <div style={{ fontFamily: F, fontSize: 12, color: T3, margin: '6px 0 12px' }}>Paid from your NAN balance. Proxim keeps 10% of the yield you earn, nothing on what you put in.</div>

      {mode === 'idle' && (
        <div style={{ display: 'grid', gridTemplateColumns: hasPosition ? '1fr 1fr' : '1fr', gap: 8 }}>
          <Btn onClick={() => setMode('deposit')}>Add to savings</Btn>
          {hasPosition && <Btn ghost onClick={() => setMode('withdraw')}>Withdraw all</Btn>}
        </div>
      )}
      {mode !== 'idle' && (
        <>
          {error && <Err text={error} />}
          {mode === 'deposit' && <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USDC" aria-label="Amount" style={field} />}
          {mode === 'withdraw' && <div style={{ fontFamily: F, fontSize: 14, color: T2, marginBottom: 10 }}>This takes out everything: {usd(principal)} plus what it earned.</div>}
          <PinInput value={pin} onChange={setPin} label="Enter your PIN" />
          <Btn onClick={() => void go()} disabled={busy || pin.length !== PIN_LENGTH || (mode === 'deposit' && !(Number(amount) >= 1))}>
            {busy ? 'Working…' : mode === 'deposit' ? 'Add to savings' : 'Withdraw'}
          </Btn>
          <div style={{ height: 8 }} />
          <Btn ghost onClick={close} disabled={busy}>Cancel</Btn>
        </>
      )}
    </Card>
  )
}
