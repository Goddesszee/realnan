import { CONVERT_MIN_USD } from './card-limits'

/** Why money a person expects is not (yet) in their Unified balance, in plain words. Each item says what is happening and what, if anything, to do. */
export interface CreditReason { id: string; tone: 'wait' | 'act' | 'lost'; title: string; text: string }

export interface ReasonInput {
  /** Held money per currency, in that currency, with its dollar value (0 when unknown). */
  held: Array<{ code: string; amount: number; usd: number }>
  /** What each currency's account still has pending at the bank, in that currency. */
  pending: Array<{ code: string; pending: number }>
  conversions: Array<{ currency: string; amountMajor?: number; inReview: boolean; actionNeeded: boolean; rfiDescription?: string }>
  /** Deposits the bank's receiving fee swallowed. */
  absorbed: Array<{ code: string; gross: number; fee: number; at?: string; sender?: string }>
  /** Money owed to Nαn that is taken when held money converts (the 3% on received money). */
  owedFeeCount?: number
  readOnly?: boolean
}

const money = (code: string, n: number) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(n) } catch { return `${n.toFixed(2)} ${code}` } }

export function creditReasons(i: ReasonInput): CreditReason[] {
  const out: CreditReason[] = []
  for (const a of i.absorbed.slice(0, 5)) {
    out.push({ id: `absorbed:${a.code}:${a.at ?? ''}:${a.gross}`, tone: 'lost', title: `${money(a.code, a.gross)} was not credited`, text: `The bank's receiving fee of ${money(a.code, a.fee)} is more than this transfer, so it took the whole amount before it reached you. Send more than ${money(a.code, a.fee)} next time (we suggest ${money(a.code, Math.max(a.fee * 2, a.fee + 5))} or more).` })
  }
  for (const c of i.conversions) {
    if (c.actionNeeded) out.push({ id: `rfi:${c.currency}`, tone: 'act', title: `${c.currency} conversion needs your reply`, text: `${c.rfiDescription ? `${c.rfiDescription} ` : ''}The bank asked for more information before it can finish. Open the account to answer.` })
    else if (c.inReview) out.push({ id: `review:${c.currency}`, tone: 'wait', title: `${c.currency} conversion is being checked`, text: 'The bank is checking this conversion. It finishes by itself, usually within a few hours.' })
  }
  for (const p of i.pending) if (p.pending > 0) out.push({ id: `pending:${p.code}`, tone: 'wait', title: `${money(p.code, p.pending)} is still clearing`, text: 'The bank has the transfer but has not released it yet. It shows in your balance as soon as it does.' })
  for (const h of i.held) {
    if (!(h.amount > 0) || h.code === 'USD' && h.usd >= CONVERT_MIN_USD) continue
    if (h.usd > 0 && h.usd < CONVERT_MIN_USD) out.push({ id: `min:${h.code}`, tone: 'wait', title: `${money(h.code, h.amount)} is held in ${h.code}`, text: `Money turns into USDC only from $${CONVERT_MIN_USD}. It is safe in your ${h.code} account, and still part of your Unified balance. It converts once the balance reaches $${CONVERT_MIN_USD}.` })
  }
  if ((i.owedFeeCount ?? 0) > 0) out.push({ id: 'owed', tone: 'wait', title: 'Nαn fee waiting', text: 'Nαn takes 3% of money received in another currency when it turns into USDC. It is taken from that USDC, so what reaches your wallet is a little less.' })
  if (i.readOnly) out.push({ id: 'readonly', tone: 'act', title: 'This account is view only', text: 'It was linked by an emailed code, so money can be seen but not moved. Sign in with the account that owns it to move money.' })
  return out
}
