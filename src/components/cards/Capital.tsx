/** Capital: fixed-return products. Pick one, reserve it for 15 minutes, confirm with your PIN, and see what you hold. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { callCustomer, CustomerError, newAttemptId } from '../../lib/proxim-customer'
import { isObj, list, pickNum, pickStr, usd, type Obj } from '../../lib/earn'
import { Btn, Card, Err, F, Line, T2, T3, errText, field, label } from './ui'
import { PinInput, PIN_LENGTH } from './PinInput'

type Step = { kind: 'list' } | { kind: 'amount'; product: Obj } | { kind: 'confirm'; product: Obj; orderId: string; amount: number } | { kind: 'withdraw'; holding: Obj; orderId: string; preview: Obj | null }

export function Capital({ address }: { address: string }) {
  const [products, setProducts] = useState<Obj[] | null>(null)
  const [holdings, setHoldings] = useState<Obj[]>([])
  const [step, setStep] = useState<Step>({ kind: 'list' })
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const attempt = useRef('')

  const load = useCallback(async () => {
    const [p, h] = await Promise.all([
      callCustomer<Obj>(address, 'capital-products', { currency: 'USD' }).catch(() => null),
      callCustomer<Obj>(address, 'capital-portfolio').catch(() => null),
    ])
    setProducts(p ? list(p, 'products') : null)
    setHoldings(h ? list(h, 'holdings', 'orders', 'positions') : [])
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  const back = () => { setStep({ kind: 'list' }); setAmount(''); setPin(''); setError('') }
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn() } catch (e) { if (e instanceof CustomerError && e.code && !/timeout|unreachable/i.test(e.code)) attempt.current = ''; setPin(''); setError(errText(e)) } setBusy(false) }

  const reserve = (product: Obj) => run(async () => {
    const id = pickStr(product, 'id', 'productId') ?? ''
    const r = await callCustomer<Obj>(address, 'capital-reserve', { productId: id, amountMajor: Number(amount) })
    const orderId = pickStr(r, 'id', 'orderId') ?? (isObj(r.order) ? pickStr(r.order, 'id') : undefined)
    if (!orderId) throw new Error('We could not reserve that. Please try again.')
    setStep({ kind: 'confirm', product, orderId, amount: Number(amount) }); setPin('')
  })
  const confirm = (orderId: string) => run(async () => {
    attempt.current = attempt.current || newAttemptId()
    await callCustomer(address, 'capital-confirm', { orderId, pin, attemptId: attempt.current })
    attempt.current = ''
    toast.success('Investment confirmed'); back(); await load()
  })

  const openWithdraw = (holding: Obj) => run(async () => {
    const orderId = pickStr(holding, 'id', 'orderId') ?? ''
    if (!orderId) throw new Error('This holding cannot be withdrawn here.')
    const preview = await callCustomer<Obj>(address, 'capital-preview', { orderId }).catch(() => null)
    setStep({ kind: 'withdraw', holding, orderId, preview }); setPin('')
  })
  const withdraw = (orderId: string) => run(async () => {
    attempt.current = attempt.current || newAttemptId()
    await callCustomer(address, 'capital-withdraw', { orderId, pin, attemptId: attempt.current })
    attempt.current = ''
    toast.success('Withdrawal started'); back(); await load()
  })

  if (products === null && holdings.length === 0) return null
  const name = (o: Obj) => pickStr(o, 'name', 'title', 'productName') ?? 'Product'
  return (
    <Card>
      <div style={label}>Capital</div>
      {error && <Err text={error} />}

      {step.kind === 'list' && (
        <>
          {holdings.map((h, i) => (
            <button key={pickStr(h, 'id', 'orderId') ?? i} onClick={() => void openWithdraw(h)} disabled={busy} aria-label={`Open ${name(h)}`}
              style={{ width: '100%', display: 'flex', justifyContent: 'space-between', background: 'none', border: 'none', padding: '8px 0', cursor: 'pointer', fontFamily: F, fontSize: 14, color: 'var(--nan-text)' }}>
              <span style={{ color: T2 }}>{name(h)}</span><b>{usd(pickNum(h, 'amountMajor', 'amount', 'principal', 'value'))}</b>
            </button>
          ))}
          {(products ?? []).length === 0 && holdings.length === 0 && <div style={{ fontFamily: F, fontSize: 14, color: T2 }}>No products are open right now.</div>}
          {(products ?? []).map((p, i) => {
            const rate = pickNum(p, 'returnPercent', 'apyPercent', 'ratePercent', 'interestRate')
            return (
              <button key={pickStr(p, 'id', 'productId') ?? i} onClick={() => setStep({ kind: 'amount', product: p })}
                style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', borderTop: '1px solid var(--nan-bdr)', padding: '12px 0', cursor: 'pointer', fontFamily: F, color: 'var(--nan-text)' }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{name(p)}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: T3 }}>{[rate !== undefined ? `${rate}% return` : '', pickStr(p, 'tenor', 'duration', 'term'), pickNum(p, 'minAmount', 'minimum') !== undefined ? `from ${usd(pickNum(p, 'minAmount', 'minimum'))}` : ''].filter(Boolean).join(' · ')}</span>
              </button>
            )
          })}
        </>
      )}

      {step.kind === 'amount' && (
        <>
          <div style={{ fontFamily: F, fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{name(step.product)}</div>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USD" aria-label="Amount" style={field} />
          <div style={{ fontFamily: F, fontSize: 12, color: T3, margin: '2px 0 12px' }}>Reserving holds this price for 15 minutes. Nothing is taken until you confirm.</div>
          <Btn onClick={() => void reserve(step.product)} disabled={busy || !(Number(amount) > 0)}>{busy ? 'Reserving…' : 'Reserve'}</Btn>
          <div style={{ height: 8 }} /><Btn ghost onClick={back} disabled={busy}>Back</Btn>
        </>
      )}

      {step.kind === 'withdraw' && (
        <>
          <Line k="Holding" v={name(step.holding)} />
          {pickNum(step.preview, 'netPayout', 'payoutAmount', 'netAmount', 'amount') !== undefined && <Line k="You would receive" v={usd(pickNum(step.preview, 'netPayout', 'payoutAmount', 'netAmount', 'amount'))} />}
          {!step.preview && <div style={{ fontFamily: F, fontSize: 13, color: T2, marginBottom: 8 }}>The payout amount could not be previewed. You can still withdraw.</div>}
          <PinInput value={pin} onChange={setPin} label="Enter your PIN to withdraw" />
          <Btn onClick={() => void withdraw(step.orderId)} disabled={busy || pin.length !== PIN_LENGTH}>{busy ? 'Working…' : 'Withdraw'}</Btn>
          <div style={{ height: 8 }} /><Btn ghost onClick={back} disabled={busy}>Cancel</Btn>
        </>
      )}

      {step.kind === 'confirm' && (
        <>
          <Line k="Product" v={name(step.product)} />
          <Line k="Amount" v={usd(step.amount)} />
          <PinInput value={pin} onChange={setPin} label="Enter your PIN to confirm" />
          <Btn onClick={() => void confirm(step.orderId)} disabled={busy || pin.length !== PIN_LENGTH}>{busy ? 'Confirming…' : 'Confirm'}</Btn>
          <div style={{ height: 8 }} /><Btn ghost onClick={back} disabled={busy}>Cancel</Btn>
        </>
      )}
    </Card>
  )
}
