/** Shown while there is no card yet: one button to make it. The card is paid from the wallet or held money, picked on the next screen. */
import { F } from './ui'

/** The amount suggested when adding money to the partner account. */
export const CARD_FUND_SUGGEST_USD = 5

export function FundFirst({ onCreate, onLink }: { onCreate: () => void; onLink: () => void }) {
  return (
    <div style={{ margin: '16px auto 0', maxWidth: 340, fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <button type="button" onClick={onCreate} className="nan-home-hit"
        style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: 'var(--nan-solid-bg, #1259F5)', color: 'var(--nan-solid-fg, #fff)', fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
        Create your card
      </button>
      <button onClick={onLink} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--nan-blue)', fontWeight: 500, fontSize: 13, cursor: 'pointer', fontFamily: F }}>Add a card you already have</button>
    </div>
  )
}
