/** Formats dollar amounts in the currency the person has chosen to see (their local currency, or dollars). */
import { useCallback } from 'react'
import { useDisplayCurrency } from '../lib/display-currency'
import { currencySymbol } from '../components/home/shared'

const two = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function useMoneyFmt() {
  const ccy = useDisplayCurrency()
  const local = useCallback((usd: number) => (ccy.code !== 'USD' ? ccy.localNumber(usd) : null), [ccy])
  /** For the screen: "₦1,000.00" or "$1.00". */
  const fmt = useCallback((usd: number) => { const l = local(usd); return l ? `${currencySymbol(ccy.code)}${l}` : `$${two(usd)}` }, [local, ccy.code])
  /** For a PDF, whose font has no currency symbols: "NGN 1,000.00" or "USD 1.00". */
  const fmtPdf = useCallback((usd: number) => { const l = local(usd); return l ? `${ccy.code} ${l}` : `USD ${two(usd)}` }, [local, ccy.code])
  return { fmt, fmtPdf }
}
