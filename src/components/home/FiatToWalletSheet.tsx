/**
 * FiatToWalletSheet - convert money held in a bank account (USD, EUR, GBP, CAD, AED, NGN) into USDC in your own wallet on Arc.
 * Pick what you hold, enter the amount, see the rate, the fee and what you receive, then confirm with your PIN.
 */
import { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Err, F, T2, T3, TEXT } from '../cards/ui'
import { BalanceLine, TradeButton, TradeField, TradeOutput, TradePicker, tradeAmountStyle } from '../ui/TradeField'
import { openCurrencyPicker } from '../../lib/currency-picker'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { SuccessSplash } from '../ui/SuccessSplash'
import { TokenLogo } from '../ui/TokenLogo'
import { currencyFlag } from '../../lib/display-currency'
import { CustomerError, attemptIsOpen, convertFiatToWallet, newAttemptId } from '../../lib/proxim-customer'
import { currencySymbol } from './shared'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
/** Held back from the Max amount so the conversion fee never leaves the payment short. */
const FEE_ROOM = 0.98

export interface HeldRow { code: string; amount: number }

export function FiatToWalletSheet({ address, held, perUsd, onDone }: { address: string; held: HeldRow[]; perUsd: Record<string, number | undefined>; onDone: () => void }) {
  const [code, setCode] = useState(held[0]?.code ?? '')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<{ usdc: number; paid: number; code: string } | null>(null)
  const attempt = useRef(newAttemptId())

  const row = held.find(h => h.code === code) ?? held[0]
  const rate = row ? perUsd[row.code] : undefined            // units of this currency per $1
  const sym = row ? currencySymbol(row.code) || `${row.code} ` : ''
  const n = Number(amount) || 0
  const maxIn = row ? Math.floor(row.amount * FEE_ROOM * 100) / 100 : 0
  // What lands in the wallet: the amount converted at today's rate, to the cent.
  const usdc = rate && n > 0 ? Math.floor((n / rate) * 100) / 100 : 0
  const tooMuch = n > maxIn
  const valid = !!row && !!rate && n > 0 && !tooMuch && usdc >= 0.5

  const pick = (c: string) => { setCode(c); setAmount(''); setError('') }

  const go = async () => {
    setBusy(true); setError('')
    try {
      // While Proxim converts, it answers "settling". Nothing was sent, so the same attempt is tried again after the wait it names.
      for (let i = 0; ; i++) {
        try { await convertFiatToWallet(address, { amountUsdc: usdc, pin, attemptId: attempt.current, currency: code, amountMajor: n }); break } catch (e) {
          if (!(e instanceof CustomerError && e.code === 'bridge_settling' && i < 4)) throw e
          setWaiting(true)
          await new Promise(r => setTimeout(r, Math.min(60, Math.max(5, e.retryAfterSeconds ?? 20)) * 1000))
        }
      }
      setWaiting(false); setSent({ usdc, paid: n, code }); setPin('')
      toast.success('USDC sent to your wallet')
      onDone()
    } catch (e) {
      setWaiting(false); setPin('')
      // A reply from the server means nothing was sent, so the next try is a new payment. No reply keeps the same one, so it can never run twice.
      if (!attemptIsOpen(e)) attempt.current = newAttemptId()
      // The money was converted but not sent on: it is safe on the bank side, so refresh the balances and keep the message.
      if (e instanceof CustomerError && e.code === 'converted_not_sent') onDone()
      setError(e instanceof Error ? e.message : 'Could not convert. Please try again.')
    }
    setBusy(false)
  }

  if (sent) {
    return <SuccessSplash title="Converted" amount={`+$${fmt(sent.usdc)} USDC`} detail="It is in your wallet on Arc." rows={[['You paid', `${currencySymbol(sent.code) || `${sent.code} `}${fmt(sent.paid)}`], ['Sent to', `${address.slice(0, 6)}…${address.slice(-4)}`]]} onDone={() => { setSent(null); setAmount(''); attempt.current = newAttemptId() }} />
  }

  if (!row) return <div style={{ fontFamily: F, fontSize: 14, color: T3, padding: '6px 0' }}>Nothing is held in your bank accounts yet.</div>

  const pickCurrency = () => openCurrencyPicker(
    held.map(h => ({ code: h.code, name: `${currencySymbol(h.code) || `${h.code} `}${fmt(h.amount)} held` })),
    row.code, pick, 'Convert from')

  return (
    <div style={{ fontFamily: F }}>
      <TradeField
        label="You convert"
        picker={<TradePicker icon={<span aria-hidden style={{ fontSize: 26, lineHeight: 1 }}>{currencyFlag(row.code)}</span>} label={row.code}
          onClick={pickCurrency} ariaLabel="Choose the money to convert" disabled={held.length < 2} />}
        balance={<BalanceLine value={`${sym}${fmt(row.amount)}`} onMax={maxIn > 0 ? () => setAmount(String(maxIn)) : undefined} />}
      >
        <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, '').slice(0, 12))} inputMode="decimal" placeholder="0.00" aria-label={`Amount in ${row.code}`}
          style={tradeAmountStyle} />
      </TradeField>

      <div style={{ height: 12 }} />

      <TradeField
        label="You get"
        picker={<TradePicker icon={<TokenLogo symbol="USDC" size={28} radius={14} />} label="USDC" onClick={() => undefined} ariaLabel="USDC in your wallet on Arc" disabled />}
        balance={<span>Sent to your wallet on Arc</span>}
      >
        <TradeOutput muted={usdc <= 0} value={usdc > 0 ? fmt(usdc) : '0.00'} />
      </TradeField>

      {/* Rate and fee */}
      <div style={{ margin: '10px 2px 2px', fontSize: 13, color: T2 }}>
        <Line k="Rate" v={rate ? `$1 = ${sym}${fmt(rate, rate > 100 ? 0 : 2)}` : 'Not available'} />
        <Line k="Fee" v={row.code === 'NGN' ? '₦15 from your naira account' : 'Shown before you confirm'} />
        <Line k="You receive" v={usdc > 0 ? `about $${fmt(usdc)} USDC` : '-'} strong />
      </div>
      {n > 0 && tooMuch && <div style={{ fontSize: 13, color: '#EF4444', margin: '4px 2px' }}>More than you can convert. The most is {sym}{fmt(maxIn)}.</div>}
      {n > 0 && !tooMuch && usdc < 0.5 && !!rate && <div style={{ fontSize: 13, color: '#EF4444', margin: '4px 2px' }}>The smallest conversion is 0.50 USDC.</div>}

      <div style={{ marginTop: 6 }}><PinInput value={pin} onChange={setPin} label="Payments PIN" /></div>
      {error && <Err text={error} />}
      {waiting && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 12 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />Converting, then sending…</div>}
      <div style={{ marginTop: 10 }}><TradeButton onClick={() => void go()} ready={valid && pin.length >= PIN_LENGTH} busy={busy}>{busy ? 'Converting…' : 'Continue'}</TradeButton></div>
    </div>
  )
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0' }}><span>{k}</span><span style={{ color: TEXT, fontWeight: strong ? 700 : 500, textAlign: 'right' }}>{v}</span></div>
}
