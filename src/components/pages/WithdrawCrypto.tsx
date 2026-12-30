import { Check } from 'lucide-react'
import { BlueSheetPage } from '../ui/BlueSheetPage'
import { Line } from '../cards/ui'

const SANS = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const fmt = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface WithdrawCryptoProps {
  onBack: () => void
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

/** Withdraw USDC to another blockchain: the network and address on the blue card, the shared Nαn money page below it. The PIN is asked right after the slide. */
export function WithdrawCrypto(p: WithdrawCryptoProps) {
  const amt = Number(p.amount)
  const message = !p.to ? null
    : !p.addrOk ? { text: `That is not a valid ${p.chain} address`, bad: true }
    : p.amount && !p.amountOk ? { text: 'The smallest withdrawal is 0.50 USDC', bad: true }
    : p.amountOk && amt > p.balance + 0.0001 ? { text: 'Not enough USDC. Tap + to add money.', bad: true }
    : null

  return (
    <BlueSheetPage title="Withdraw to crypto" onBack={p.onBack}
      strip={(
        <>
          <div style={{ fontSize: 12.5, fontWeight: 500, opacity: 0.85, marginBottom: 8 }}>{p.done ? 'Sent to' : 'Send to'}</div>
          {!p.fixedChain && !p.done && (
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8 }}>
              {p.chains.map(c => {
                const live = /^arc$/i.test(c)
                return (
                  <button key={c} onClick={() => { if (live) p.onChain(c) }} disabled={!live} aria-pressed={p.chain === c}
                    style={{ flexShrink: 0, height: 30, padding: '0 13px', borderRadius: 15, border: 'none', fontFamily: SANS, fontSize: 13, fontWeight: 600, cursor: live ? 'pointer' : 'not-allowed', display: 'inline-flex', alignItems: 'center', gap: 6, background: p.chain === c ? '#fff' : 'rgba(255,255,255,0.18)', color: p.chain === c ? '#1259F5' : '#fff', opacity: live ? 1 : 0.6 }}>
                    {c}{!live && <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', padding: '1px 6px', borderRadius: 8, background: 'rgba(255,255,255,0.25)' }}>Soon</span>}
                  </button>
                )
              })}
            </div>
          )}
          {p.done
            ? <div style={{ fontSize: 17, fontWeight: 600 }}>{p.done.chain}</div>
            : <input value={p.to} onChange={e => p.onTo(e.target.value.trim().slice(0, 100))} placeholder={`${p.chain} wallet address`} aria-label="Destination address" autoComplete="off" spellCheck={false}
                style={{ width: '100%', boxSizing: 'border-box', height: 42, padding: '0 14px', borderRadius: 13, border: `1.5px solid ${p.to && !p.addrOk ? '#FFB4B4' : 'transparent'}`, background: 'rgba(255,255,255,0.2)', color: '#fff', fontFamily: MONO, fontSize: 13, outline: 'none' }} />}
        </>
      )}
      balance={`$${fmt(p.balance)}`} onAdd={p.onAddMoney}
      amountLabel="Withdraw amount" amount={p.amount} onAmount={p.onAmount} prefix="$"
      message={message}
      fees={p.amountOk ? [
        { label: 'Network fee', value: `$${fmt(Math.max(0, p.fee - p.nanFee))}` },
        { label: 'Nαn fee 0.5%', value: p.nanFee > 0 ? `$${fmt(p.nanFee)}` : 'None' },
        { label: 'You get', value: `$${fmt(Math.max(0, amt - p.fee))}`, strong: true },
      ] : [
        { label: 'Network fee', value: 'Shown here' },
        { label: 'Nαn fee 0.5%', value: 'Shown here' },
        { label: 'You get', value: '$0.00', strong: true },
      ]}
      swipeLabel="Swipe to withdraw" blocked={!p.addrOk || !p.amountOk || amt > p.balance + 0.0001} busy={p.busy} onSwipe={p.onSwipe}
      done={p.done ? (
        <div style={{ textAlign: 'center', padding: '10px 0 6px' }}>
          <div style={{ width: 60, height: 60, borderRadius: 30, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(16,185,129,0.12)' }}><Check size={30} color="#10B981" /></div>
          <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>${fmt(p.done.amount)} on its way</div>
          <div style={{ fontSize: 14, color: 'var(--nan-text2)', margin: '4px 0 14px' }}>To {p.done.chain}. It can take a few minutes to arrive.</div>
          {p.done.ref && <div style={{ textAlign: 'left' }}><Line k="Reference" v={p.done.ref} mono copy /></div>}
          <button onClick={p.onAgain} style={{ width: '100%', height: 54, borderRadius: 27, border: 'none', marginTop: 14, background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Make another withdrawal</button>
        </div>
      ) : undefined}
    />
  )
}
