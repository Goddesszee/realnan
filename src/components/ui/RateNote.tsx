import { useDisplayCurrency, useFxRates, formatLocal } from '../../lib/display-currency'
import { currencySymbol } from '../home/shared'

/**
 * Plain summary under an amount: exactly what the recipient gets, the NAN fee, and the live rate used for the
 * local-currency figure. Display only. It never changes the amount that is sent.
 */
export function RateNote({ amount, symbol, bare }: { amount: number; symbol: string; /** No box and no gap below: it sits inside a card of its own. */ bare?: boolean }) {
  const display = useDisplayCurrency()
  const { rates } = useFxRates()
  if (!Number.isFinite(amount) || amount <= 0) return null

  // Local currency: the one chosen in the app, else naira.
  const code = display.code !== 'USD' ? display.code : 'NGN'
  const perUsd = rates?.[code]
  const eurToUsd = rates?.['EUR'] ? 1 / rates['EUR'] : 0
  const usd = symbol === 'EURC' ? amount * eurToUsd : amount // no euro rate means no local figure, never a guess
  const local = perUsd && usd > 0 ? formatLocal(usd, code, perUsd) : null
  const fmt = amount.toLocaleString('en', { maximumFractionDigits: 6 })

  const row = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, lineHeight: 1.5 } as const
  return (
    <div aria-label="Transfer summary" style={bare ? undefined : { marginBottom: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--nan-surface2)', border: '1px solid var(--nan-bdr)' }}>
      <div style={row}><span style={{ color: 'var(--nan-text3)' }}>Recipient gets</span><strong style={{ color: 'var(--nan-text)' }}>{fmt} {symbol}</strong></div>
      <div style={row}><span style={{ color: 'var(--nan-text3)' }}>Nαn fee</span><strong style={{ color: 'var(--nan-text)' }}>Free</strong></div>
      {local && perUsd && (
        <div style={row}>
          <span style={{ color: 'var(--nan-text3)' }}>Worth about</span>
          <strong style={{ color: 'var(--nan-text)' }}>{local}</strong>
        </div>
      )}
      {local && perUsd && (
        <div style={{ marginTop: 4, fontSize: 11.5, color: 'var(--nan-text3)', lineHeight: 1.45 }}>
          At the live rate of {currencySymbol(code) || ''}{perUsd.toLocaleString('en', { maximumFractionDigits: 2 })} per $1. A small network fee is paid separately.
        </div>
      )}
    </div>
  )
}
