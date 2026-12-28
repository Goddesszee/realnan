/**
 * humanizeError - turns whatever a wallet, the network or a payment kit threw into one short sentence a person can act on.
 * Technical details (RPC bodies, contract arguments, library versions) never reach the screen.
 */
export function humanizeError(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  if (!raw.trim()) return fallback
  const m = raw.toLowerCase()
  if (/user rejected|user denied|rejected the request|request rejected|denied transaction|user cancel/.test(m)) return 'You cancelled the request.'
  // The public network node is busy: a short wait fixes it.
  if (/rate limit|exceeds defined limit|too many requests|\b429\b|-32005|limit exceeded/.test(m)) return 'The network is busy right now. Please wait a few seconds and try again.'
  // The call to the network failed or did not answer. Nothing was sent.
  if (/permit generation failed|eip-2612|failed to fetch|read contract|raw call arguments|http request failed|fetch failed|networkerror|network error|timed out|timeout|eth_call|eth_gasprice|eth_estimategas|eth_getlogs|viem@|request body|internal json-rpc/.test(m)) return 'The network was slow to respond. Nothing was sent. Please try again.'
  if (/insufficient funds for gas|gas required exceeds|insufficient funds for transfer/.test(m)) return 'Not enough USDC to pay the network fee.'
  // Anything that still reads like code or a stack of details is hidden.
  if (/0x[0-9a-f]{40,}|details:|version:|\bargs:|contract call|\{"|\bat \w+\./i.test(raw) || raw.length > 200) return fallback
  return raw
}
