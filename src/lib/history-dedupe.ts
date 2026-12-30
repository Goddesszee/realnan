/**
 * Proxim lists a naira payout that Nαn sent from the wallet (USDC out, naira paid) as a bank row, and Nαn already saved the same payment as a wallet payment.
 * Showing both would double the payment in History. A bank payment is the same one when a wallet payment went out within a few minutes and its dollar value is close.
 */
interface Row { id: string; timestamp: Date | string; amount: number; sign: '+' | '-'; status: string }

const WINDOW_MS = 15 * 60_000
const CLOSE = 0.05

export function dropShownTwice<T extends Row>(bank: T[], wallet: Row[]): T[] {
  const out = wallet.filter(w => w.sign === '-' && w.amount > 0).map(w => ({ at: new Date(w.timestamp).getTime(), usd: Math.abs(Number(w.amount)) }))
  if (!out.length) return bank
  return bank.filter(b => {
    if (b.sign !== '-' || !(b.amount > 0)) return true
    const t = new Date(b.timestamp).getTime()
    return !out.some(w => Math.abs(w.at - t) <= WINDOW_MS && Math.abs(w.usd - b.amount) / Math.max(w.usd, b.amount) <= CLOSE)
  })
}
