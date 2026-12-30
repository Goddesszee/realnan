import { Check, Plus, X } from 'lucide-react'
import { TokenLogo } from './TokenLogo'

const SANS = "'DM Sans', -apple-system, sans-serif"

export interface CoinOption { symbol: string; label: string }

/**
 * A bottom sheet for choosing the coin, like a wallet's payment method list: a round close button, a centred title, then one row per coin
 * with its real logo, its name or balance, and a tick on the one in use. It sits inside the page that opens it.
 */
export function CoinSheet({ title = 'Choose a coin', tokens, current, balanceText, onPick, onClose, onAdd, children }: {
  title?: string
  tokens: CoinOption[]
  current: string
  /** What is held in the current coin, shown under its name. */
  balanceText?: string
  onPick: (symbol: string) => void
  onClose: () => void
  onAdd?: () => void
  /** Drawn under the title, above the list (for example an amount field). */
  children?: React.ReactNode
}) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 5, background: 'rgba(9,11,16,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: SANS }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', borderRadius: '28px 28px 0 0', padding: '14px 16px max(16px, env(safe-area-inset-bottom, 0px))', boxShadow: '0 -10px 40px rgba(0,0,0,0.18)' }}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', height: 44, marginBottom: 8 }}>
          <button onClick={onClose} aria-label="Close" style={{ position: 'absolute', left: 0, width: 38, height: 38, borderRadius: 19, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={18} strokeWidth={2.2} /></button>
          <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</div>
        </div>
        {children}
        {tokens.map(t => (
          <button key={t.symbol} onClick={() => { onPick(t.symbol); onClose() }}
            style={{ width: '100%', minHeight: 68, display: 'flex', alignItems: 'center', gap: 14, padding: '8px 6px', border: 'none', borderRadius: 16, background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
            <TokenLogo symbol={t.symbol} size={46} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 17, fontWeight: 600 }}>{t.symbol}</span>
              <span style={{ display: 'block', fontSize: 14, color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums' }}>{t.symbol === current && balanceText ? `${balanceText} ${t.symbol}` : t.label}</span>
            </span>
            {t.symbol === current && <Check size={22} color="var(--nan-blue)" strokeWidth={2.4} />}
          </button>
        ))}
        {onAdd && (
          <button onClick={() => { onClose(); onAdd() }}
            style={{ width: '100%', minHeight: 56, marginTop: 4, display: 'flex', alignItems: 'center', gap: 14, padding: '8px 6px', border: 'none', borderRadius: 16, background: 'transparent', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 16, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>
            <span style={{ width: 46, height: 46, borderRadius: 23, background: 'var(--nan-blue-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Plus size={20} /></span>
            Add money
          </button>
        )}
      </div>
    </div>
  )
}
