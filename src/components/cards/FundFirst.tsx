/** The two steps to a first card, in the order they happen: add money, then create the card. */
import type { ReactNode } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { money } from '../../lib/proxim-customer'
import { CARD_MIN_USD } from '../../lib/card-limits'
import { F, T2, TEXT } from './ui'

/** What the card wallet should hold before a first card: the smallest load, the card's creation cost and the fees, rounded up. */
export const CARD_READY_USD = CARD_MIN_USD + 2
/** The amount suggested when adding money. */
export const CARD_FUND_SUGGEST_USD = 5

/** A compact pill button for the step rows, smaller than the app's normal buttons. */
function Mini({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      style={{ height: 30, padding: '0 14px', borderRadius: 15, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 13, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, whiteSpace: 'nowrap' }}>
      {children}
    </button>
  )
}

function Step({ n, done, title, sub, children }: { n: number; done?: boolean; title: string; sub: string; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, fontFamily: F, background: done ? '#10B981' : 'rgba(18,89,245,0.10)', color: done ? '#fff' : 'var(--nan-blue)' }}>
        {done ? <Check size={14} strokeWidth={2.6} /> : n}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 600, color: TEXT }}>{title}</div>
        <div style={{ fontSize: 12.5, color: T2, marginTop: 1, lineHeight: 1.35 }}>{sub}</div>
      </div>
      {children && <div style={{ flexShrink: 0 }}>{children}</div>}
    </div>
  )
}

/**
 * Shown while there is no card yet. Step 1 is adding money to the card wallet (it pays for the card), step 2 makes the card.
 * Step 2 stays locked until the wallet holds enough, so the person is never sent to a form that would fail for lack of money.
 * `balance` is null while it is being read; then nothing is locked.
 */
export function FundFirst({ balance, arriving, onFund, onCreate, onLink }: { balance: number | null; arriving: boolean; onFund: () => void; onCreate: () => void; onLink: () => void }) {
  const funded = balance !== null && balance >= CARD_READY_USD
  const locked = balance !== null && !funded
  return (
    <div style={{ margin: '12px auto 0', maxWidth: 340, padding: '10px 12px', borderRadius: 16, background: 'var(--nan-surface)', fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Step n={1} done={funded} title={funded ? 'Money added' : 'Add money'}
        sub={funded ? `${money(balance ?? 0)} ready in your card wallet.` : arriving ? 'On its way, under a minute.' : `$${CARD_FUND_SUGGEST_USD} or more in USDC pays for your card.`}>
        {!funded && (arriving
          ? <Loader2 size={18} color="var(--nan-blue)" style={{ animation: 'spin 1s linear infinite' }} aria-label="Waiting for your money" />
          : <Mini onClick={onFund}>Add money</Mini>)}
      </Step>

      <Step n={2} title="Create your card" sub={locked ? 'Unlocks once money is added.' : 'Pick a name and an amount.'}>
        <Mini onClick={onCreate} disabled={locked}>Create</Mini>
      </Step>

      <div style={{ textAlign: 'center' }}>
        <button onClick={onLink} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--nan-blue)', fontWeight: 500, fontSize: 13, cursor: 'pointer', fontFamily: F }}>Add a card you already have</button>
      </div>
    </div>
  )
}
