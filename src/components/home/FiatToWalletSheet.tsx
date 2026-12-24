/**
 * FiatToWalletSheet - convert money held in a bank account (USD, EUR, GBP, CAD, AED, NGN) into USDC in your own wallet on Arc.
 * Pick what you hold, enter the amount, see the rate, the fee and what you receive, then confirm with your PIN.
 */
import { useRef, useState } from 'react'
import { ArrowDown, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Btn, Err, F, T2, T3, TEXT, BDR, SURF, SURF2, BLUE } from '../cards/ui'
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

  const box = { background: SURF2, border: `1px solid ${BDR}`, borderRadius: 18, padding: '12px 14px' } as const
  const pill = { display: 'inline-flex', alignItems: 'center', gap: 8, height: 40, padding: '0 12px', borderRadius: 20, background: SURF, border: `1px solid ${BDR}`, fontFamily: F, fontSize: 15, fontWeight: 500, color: TEXT, flexShrink: 0 } as const

  return (
    <div style={{ fontFamily: F }}>
      {/* From */}
      <div style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, color: T3, marginBottom: 6 }}>
          <span>From</span>
          <button onClick={() => setAmount(String(maxIn))} disabled={maxIn <= 0} style={{ border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}>Max</button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, '').slice(0, 12))} inputMode="decimal" placeholder="0" aria-label={`Amount in ${row.code}`}
            style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none', fontFamily: F, fontSize: 28, fontWeight: 600, color: TEXT }} />
          <span style={pill}><span aria-hidden style={{ fontSize: 20 }}>{currencyFlag(row.code)}</span>{row.code}</span>
        </div>
        <div style={{ fontSize: 12.5, color: T3, marginTop: 4 }}>Balance {sym}{fmt(row.amount)}</div>
      </div>
      {held.length > 1 && (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '10px 0 0', scrollbarWidth: 'none' }}>
          {held.map(h => (
            <button key={h.code} onClick={() => pick(h.code)} aria-pressed={h.code === row.code}
              style={{ flexShrink: 0, height: 34, padding: '0 12px', borderRadius: 17, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, border: `1px solid ${h.code === row.code ? BLUE : BDR}`, background: h.code === row.code ? 'rgba(11,79,224,0.10)' : 'transparent', color: h.code === row.code ? BLUE : T2 }}>
              {currencyFlag(h.code)} {h.code}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'center', margin: '-6px 0', position: 'relative', zIndex: 1 }}>
        <span style={{ width: 36, height: 36, borderRadius: 18, background: SURF, border: `1px solid ${BDR}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: BLUE }}><ArrowDown size={18} /></span>
      </div>

      {/* To */}
      <div style={{ ...box, marginTop: 4 }}>
        <div style={{ fontSize: 12.5, color: T3, marginBottom: 6 }}>To</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 28, fontWeight: 600, color: usdc > 0 ? TEXT : T3, fontVariantNumeric: 'tabular-nums' }}>{usdc > 0 ? fmt(usdc) : '0'}</div>
          <span style={pill}><TokenLogo symbol="USDC" size={22} radius={11} />USDC</span>
        </div>
        <div style={{ fontSize: 12.5, color: T3, marginTop: 4 }}>Your wallet on Arc</div>
      </div>

      {/* Rate and fee */}
      <div style={{ margin: '14px 2px 6px', fontSize: 13.5, color: T2 }}>
        <Line k="Rate" v={rate ? `$1 = ${sym}${fmt(rate, rate > 100 ? 0 : 2)}` : 'Not available'} />
        <Line k="Fee" v="Shown before you confirm" />
        <Line k="You receive" v={usdc > 0 ? `about $${fmt(usdc)} USDC` : '-'} strong />
      </div>
      {n > 0 && tooMuch && <div style={{ fontSize: 13, color: '#EF4444', margin: '4px 2px' }}>More than you can convert. The most is {sym}{fmt(maxIn)}.</div>}
      {n > 0 && !tooMuch && usdc < 0.5 && !!rate && <div style={{ fontSize: 13, color: '#EF4444', margin: '4px 2px' }}>The smallest conversion is 0.50 USDC.</div>}

      <div style={{ marginTop: 12 }}><PinInput value={pin} onChange={setPin} label="Payments PIN" /></div>
      {error && <Err text={error} />}
      {waiting && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 12 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />Converting, then sending…</div>}
      <Btn onClick={() => void go()} disabled={busy || !valid || pin.length < PIN_LENGTH}>{busy ? 'Converting…' : 'Convert'}</Btn>
    </div>
  )
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0' }}><span>{k}</span><span style={{ color: TEXT, fontWeight: strong ? 700 : 500, textAlign: 'right' }}>{v}</span></div>
}
