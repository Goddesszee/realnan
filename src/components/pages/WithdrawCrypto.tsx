import { useState } from 'react'
import { Check, Delete, Plus } from 'lucide-react'
import { SwipeToConfirm } from '../ui/SwipeToConfirm'
import { Line } from '../cards/ui'

const SANS = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '.', '9', '0', 'back'] as const
const group = (v: string) => (v || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const fmt = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface WithdrawCryptoProps {
  chains: string[]
  chain: string
  fixedChain?: boolean
  onChain: (c: string) => void
  to: string
  onTo: (v: string) => void
  addrOk: boolean
  amount: string
  onAmount: (v: string) => void
  amountOk: boolean
  /** USDC the person can use now, in dollars. */
  balance: number
  fee: number
  nanFee: number
  onAddMoney: () => void
  /** Ask for the PIN and send. Called when the handle reaches the end. */
  onSwipe: () => void
  busy: boolean
  done: { ref: string; chain: string; amount: number } | null
  onAgain: () => void
}

/**
 * Withdraw USDC to another blockchain, in Nαn blue: pick the network and paste the address on the blue top, then a white sheet with the
 * wallet balance, the amount in big blue numbers, round keys and a slide-to-withdraw button. The PIN is asked right after the slide.
 */
export function WithdrawCrypto(p: WithdrawCryptoProps) {
  const [shake, setShake] = useState(false)
  const [int, dec] = p.amount.split('.')
  const hasDot = p.amount.includes('.')
  const typedDec = dec ?? ''
  const mutedDec = hasDot ? '0'.repeat(Math.max(0, 2 - typedDec.length)) : '.00'
  const amt = Number(p.amount)

  const press = (k: string) => {
    const v = p.amount
    if (k === 'back') return p.onAmount(v.slice(0, -1))
    if (k === '.') return v.includes('.') ? undefined : p.onAmount(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 6 || v.replace('.', '').length >= 10) return
    p.onAmount(v === '0' ? k : `${v}${k}`)
  }
  const swipe = () => {
    if (!p.addrOk || !p.amountOk) { setShake(true); setTimeout(() => setShake(false), 500); return }
    p.onSwipe()
  }
  const hint = !p.to ? `Paste the ${p.chain} address above`
    : !p.addrOk ? `That is not a valid ${p.chain} address`
    : p.amount && !p.amountOk ? 'The smallest withdrawal is 0.50 USDC'
    : p.amountOk && amt + 0 > p.balance + 0.0001 ? 'Not enough USDC. Add money to continue.'
    : null

  return (
    <div style={{ fontFamily: SANS, background: 'var(--nan-blue, #1259F5)', borderRadius: 32, padding: '16px 14px 14px', color: '#fff', minHeight: 'calc(100dvh - 150px)', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      <style>{`@keyframes nan-shake { 0%,100% { transform: translateX(0) } 25% { transform: translateX(-6px) } 75% { transform: translateX(6px) } } @media (prefers-reduced-motion: reduce) { .nan-shake { animation: none !important } }`}</style>
      <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', marginBottom: 14 }}>Withdraw to crypto</div>

      {/* The network card, tucked under the white sheet. */}
      <div style={{ background: 'rgba(255,255,255,0.16)', borderRadius: 24, padding: '14px 14px 38px' }}>
        <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.85, marginBottom: 8 }}>{p.done ? 'Sent to' : 'Send to network'}</div>
        {!p.fixedChain && !p.done && (
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 10 }}>
            {p.chains.map(c => (
              <button key={c} onClick={() => p.onChain(c)} aria-pressed={p.chain === c}
                style={{ flexShrink: 0, height: 32, padding: '0 14px', borderRadius: 16, border: 'none', fontFamily: SANS, fontSize: 13, fontWeight: 600, cursor: 'pointer', background: p.chain === c ? '#fff' : 'rgba(255,255,255,0.18)', color: p.chain === c ? '#1259F5' : '#fff' }}>{c}</button>
            ))}
          </div>
        )}
        {p.done
          ? <div style={{ fontSize: 17, fontWeight: 600 }}>{p.done.chain}</div>
          : <input value={p.to} onChange={e => p.onTo(e.target.value.trim().slice(0, 100))} placeholder={`${p.chain} address`} aria-label="Destination address" autoComplete="off" spellCheck={false}
              style={{ width: '100%', boxSizing: 'border-box', height: 44, padding: '0 14px', borderRadius: 14, border: `1.5px solid ${p.to && !p.addrOk ? '#FFB4B4' : 'transparent'}`, background: 'rgba(255,255,255,0.2)', color: '#fff', fontFamily: MONO, fontSize: 13, outline: 'none' }} />}
      </div>

      <div style={{ marginTop: -26, background: 'var(--nan-surface, #fff)', color: 'var(--nan-text)', borderRadius: 28, padding: '18px 16px 16px', flex: 1, display: 'flex', flexDirection: 'column' }}>
        {p.done ? (
          <div style={{ textAlign: 'center', padding: '10px 0 6px' }}>
            <div style={{ width: 60, height: 60, borderRadius: 30, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(16,185,129,0.12)' }}><Check size={30} color="#10B981" /></div>
            <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>${fmt(p.done.amount)} on its way</div>
            <div style={{ fontSize: 14, color: 'var(--nan-text2)', margin: '4px 0 14px' }}>To {p.done.chain}. It can take a few minutes to arrive.</div>
            {p.done.ref && <div style={{ textAlign: 'left' }}><Line k="Reference" v={p.done.ref} mono copy /></div>}
            <button onClick={p.onAgain} style={{ width: '100%', height: 54, borderRadius: 27, border: 'none', marginTop: 14, background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Make another withdrawal</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 13, color: 'var(--nan-text3)' }}>Available balance</div>
                <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>${fmt(p.balance)}</div>
              </div>
              <button onClick={p.onAddMoney} aria-label="Add money" style={{ width: 48, height: 48, borderRadius: 24, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Plus size={22} /></button>
            </div>
            <div aria-hidden style={{ height: 1, background: 'var(--nan-bdr)', margin: '12px 0 10px' }} />

            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 13, color: 'var(--nan-text3)' }}>Withdraw amount</div>
              <div style={{ margin: '2px 0', fontSize: 46, fontWeight: 600, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color: 'var(--nan-blue)', lineHeight: 1.15 }}>
                ${group(int ?? '')}{hasDot && '.'}{typedDec}<span style={{ opacity: 0.3 }}>{mutedDec}</span>
              </div>
              <div role="status" style={{ minHeight: 34, fontSize: 13, lineHeight: 1.4, color: hint && p.to ? '#EF4444' : 'var(--nan-text2)' }}>
                {hint ?? (p.amountOk ? `Fee $${fmt(p.fee)}${p.nanFee > 0 ? ` (incl. Nαn 0.5%)` : ''} · you receive about $${fmt(Math.max(0, amt - p.fee))} on ${p.chain}` : 'Enter an amount')}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, margin: '6px 4px 12px', justifyItems: 'center' }}>
              {KEYS.map(k => (
                <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
                  style={{ width: 'min(100%, 62px)', aspectRatio: '1', borderRadius: '50%', border: '1px solid var(--nan-bdr)', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 22, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}>
                  {k === 'back' ? <Delete size={20} strokeWidth={1.8} /> : k}
                </button>
              ))}
            </div>

            <div style={{ marginTop: 'auto' }} className={shake ? 'nan-shake' : undefined}>
              <div style={shake ? { animation: 'nan-shake .4s' } : undefined}>
                <SwipeToConfirm label="Swipe to withdraw" disabled={!p.addrOk || !p.amountOk} busy={p.busy} onConfirm={swipe} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
