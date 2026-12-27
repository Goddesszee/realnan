/** The currency the full rates page opens with: the one the person was looking at on Home. Read once. */
let base: string | null = null

export const openRatesWith = (code: string) => { base = code }

export function takeRatesBase(): string | null {
  const v = base
  base = null
  return v
}

/** Rates are quoted from real currencies only: anything else (a token name, a blank) falls back to the dollar. */
export const rateBase = (code: string | null | undefined, rates: Record<string, number> | undefined): string => {
  const c = (code ?? '').toUpperCase()
  return c === 'USD' || (rates && rates[c] > 0) ? c : 'USD'
}

/** Units of `to` for 1 unit of `from`, from rates quoted per 1 USD. */
export const crossRate = (rates: Record<string, number>, from: string, to: string): number | null => {
  const f = from === 'USD' ? 1 : rates[from]
  const t = to === 'USD' ? 1 : rates[to]
  return f > 0 && t > 0 ? t / f : null
}

/** A rate with sensible digits: two for big figures, more for small ones. */
export const rateText = (v: number): string =>
  v.toLocaleString('en', { minimumFractionDigits: v >= 1000 ? 2 : v >= 1 ? 2 : 4, maximumFractionDigits: v >= 1000 ? 2 : v >= 1 ? 4 : 6 })
