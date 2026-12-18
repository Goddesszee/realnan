import type { CSSProperties } from 'react'
import { useDisplayCurrency, useFxRates, formatLocal } from '../../lib/display-currency'

/** "About ₦12,400" for a USDC or EURC amount, at the live rate. Renders nothing when no rate is available. */
export function LocalWorth({ amount, token = 'USDC', style }: { amount: number; token?: string; style?: CSSProperties }) {
  const display = useDisplayCurrency()
  const { rates } = useFxRates()
  const sym = token.toUpperCase()
  if (!Number.isFinite(amount) || amount <= 0 || (sym !== 'USDC' && sym !== 'EURC')) return null
  const code = display.code !== 'USD' ? display.code : 'NGN'
  const perUsd = rates?.[code]
  const usd = sym === 'EURC' ? (rates?.['EUR'] ? amount / rates['EUR'] : 0) : amount
  if (!perUsd || !usd) return null
  return <span style={{ fontSize: 12.5, color: 'var(--nan-text3, #9CA3AF)', ...style }}>≈ {formatLocal(usd, code, perUsd)}</span>
}
