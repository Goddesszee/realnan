/**
 * How a bank transaction's status word (Proxim's own, or a bank statement's) is shown in History: still moving, done, or not done, and if not done,
 * why in one word (Cancelled, Expired, Refunded, Declined). The words come in any case ("PENDING", "SUCCESSFUL", "REVERSED"), so they are compared in lower case.
 * Money that is pending or not done is never counted as spent or received.
 */
export type BankStatusLabel = 'Cancelled' | 'Expired' | 'Refunded' | 'Declined' | 'Not credited'
export interface BankStatus { status: 'confirmed' | 'pending' | 'failed'; label?: BankStatusLabel }

const PENDING = /pend|process|initiat|queue|await|wait|hold|review|submitted|in[_ ]?progress|created|unpaid/
const WORDS: Array<[RegExp, BankStatusLabel]> = [
  [/absorb|not[_ ]?credited/, 'Not credited'],
  [/cancel/, 'Cancelled'],
  [/expire|timed?[_ ]?out/, 'Expired'],
  [/revers|refund|return/, 'Refunded'],
  [/declin|reject|den(y|ied)/, 'Declined'],
]

export function bankStatus(raw: string | undefined | null): BankStatus {
  const s = String(raw ?? '').trim().toLowerCase()
  for (const [re, label] of WORDS) if (re.test(s)) return { status: 'failed', label }
  if (/fail|error|invalid|unsuccess/.test(s)) return { status: 'failed' }
  if (PENDING.test(s)) return { status: 'pending' }
  return { status: 'confirmed' }
}
