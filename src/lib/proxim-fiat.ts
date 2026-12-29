/**
 * Everything Proxim holds for a person in fiat, per currency, each counted once: its pockets first (`fiatHeld`), then the per-currency figure (`held`, from the bank
 * accounts) for a currency the pockets did not list, then the dedicated naira account's own figure for naira. Only amounts above zero are kept.
 */
export function mergeProxFiat(fiatHeld: Record<string, number>, held: Record<string, number>, nairaAccountNgn?: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (const code of new Set([...Object.keys(fiatHeld), ...Object.keys(held), ...(nairaAccountNgn !== undefined ? ['NGN'] : [])])) {
    const amt = fiatHeld[code] ?? held[code] ?? (code === 'NGN' ? nairaAccountNgn : undefined)
    if (amt !== undefined && Number.isFinite(amt) && amt > 0) out[code] = amt
  }
  return out
}
