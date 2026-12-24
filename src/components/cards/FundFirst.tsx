/** The two steps to a first card, in the order they happen: add money, then create the card. */
import type { ReactNode } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { money } from '../../lib/proxim-customer'
import { CARD_MIN_USD } from '../../lib/card-limits'
import { Btn, F, T2, T3, TEXT } from './ui'

/** What the card wallet should hold before a first card: the smallest load, the card's creation cost and the fees, rounded up. */
export const CARD_READY_USD = CARD_MIN_USD + 2
/** The amount suggested when adding money. */
export const CARD_FUND_SUGGEST_USD = 5

function Step({ n, done, title, sub, children }: { n: number; done?: boolean; title: string; sub: string; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <span aria-hidden style={{ width: 28, height: 28, borderRadius: 14, flexShrink: 0, marginTop: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600, fontFamily: F, background: done ? '#10B981' : 'rgba(18,89,245,0.10)', color: done ? '#fff' : 'var(--nan-blue)' }}>
        {done ? <Check size={16} strokeWidth={2.6} /> : n}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>{title}</div>
        <div style={{ fontSize: 13, color: T2, marginTop: 2, lineHeight: 1.45 }}>{sub}</div>
        {children && <div style={{ marginTop: 10 }}>{children}</div>}
      </div>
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
    <div style={{ margin: '16px auto 4px', maxWidth: 340, padding: 16, borderRadius: 22, background: 'var(--nan-surface)', fontFamily: F }}>
      <div style={{ fontSize: 17, fontWeight: 600, color: TEXT, marginBottom: 2 }}>Get your card in 2 steps</div>
      <div style={{ fontSize: 13, color: T3, marginBottom: 16 }}>Fund your card wallet first, then create the card.</div>

      <Step n={1} done={funded} title={funded ? 'Money added' : 'Add money'}
        sub={funded ? `${money(balance ?? 0)} is ready in your card wallet.` : arriving ? 'Your money is on its way. This takes under a minute.' : `Add $${CARD_FUND_SUGGEST_USD} or more in USDC. It pays for your card.`}>
        {!funded && (arriving
          ? <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--nan-blue)', fontWeight: 500 }}><Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} /> Waiting for it to arrive…</div>
          : <Btn onClick={onFund}>Add money</Btn>)}
      </Step>

      <div aria-hidden style={{ width: 2, height: 16, margin: '4px 0 4px 13px', background: 'var(--nan-bdr2, rgba(0,0,0,0.12))' }} />

      <Step n={2} title="Create your card" sub={locked ? 'Unlocks once your money is added.' : 'Pick a name and an amount to put on it.'}>
        <Btn onClick={onCreate} disabled={locked}>Create card</Btn>
      </Step>

      <div style={{ textAlign: 'center', marginTop: 14 }}>
        <button onClick={onLink} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--nan-blue)', fontWeight: 500, fontSize: 13.5, cursor: 'pointer', fontFamily: F }}>Add a card you already have</button>
      </div>
    </div>
  )
}
