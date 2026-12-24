/** Pick the coin to send: USDC or EURC, each with its logo. The chosen one is always highlighted in blue. */
import type { NanTheme } from '../../hooks/useNanTheme'
import { TokenLogo } from '../ui/TokenLogo'
import { F } from './shared'

export type SendCoin = 'USDC' | 'EURC'
const COINS: SendCoin[] = ['USDC', 'EURC']

export function TokenPills({ C, value, onChange }: { C: NanTheme; value: SendCoin; onChange: (c: SendCoin) => void }) {
  return (
    <div role="group" aria-label="Currency" style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
      {COINS.map(c => {
        const on = value === c
        return (
          <button key={c} type="button" onClick={() => onChange(c)} aria-pressed={on} className="nan-home-hit"
            style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: F, fontSize: 14, fontWeight: 600,
              border: `1.5px solid ${on ? C.blue : 'transparent'}`, background: on ? C.blueDim : C.isDark ? C.surf2 : '#F5F6F8', color: on ? C.blue : C.t2 }}>
            <TokenLogo symbol={c} size={22} radius={11} />{c}
          </button>
        )
      })}
    </div>
  )
}
