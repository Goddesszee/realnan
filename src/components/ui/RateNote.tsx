import { useDisplayCurrency, useFxRates, formatLocal } from '../../lib/display-currency'
import { currencySymbol } from '../home/shared'

/**
 * Plain summary under an amount: exactly what the recipient gets, the NAN fee, and the live rate used for the
 * local-currency figure. Display only. It never changes the amount that is sent.
 */
export function RateNote({ amount, symbol }: { amount: number; symbol: string }) {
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

  return (
    <div aria-label="Transfer summary" style={{ marginBottom: 6, textAlign: 'center', fontSize: 13, lineHeight: 1.45, color: 'var(--nan-text2)' }}>
      <div>
        Recipient gets <strong style={{ color: 'var(--nan-text)' }}>{fmt} {symbol}</strong>
        {local && perUsd && <> · about <strong style={{ color: 'var(--nan-text)' }}>{local}</strong></>}
      </div>
      <div style={{ fontSize: 12, color: 'var(--nan-text3)' }}>
        Nαn fee: Free{local && perUsd ? ` · ${currencySymbol(code) || ''}${perUsd.toLocaleString('en', { maximumFractionDigits: 2 })} per $1` : ''} · network fee paid separately
      </div>
    </div>
  )
}
