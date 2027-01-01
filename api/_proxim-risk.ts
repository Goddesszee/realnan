/**
 * api/_proxim-risk.ts - screens a recipient with Proxim's fraud shield (POST /risk/check-recipient) before money is sent.
 *
 * Advisory only: it fails open. A shield that is down, slow or answers in a shape this code does not know never blocks a payment; it just says
 * "not checked". Proxim's reply is generic in its spec, so the fields are read defensively (a `flagged`, `safe` or `blocked` flag, a risk level
 * word, or a count of reports).
 */
import { proximConfigured, proximRequest } from './_proxim.js'

export type RiskTarget =
  | { type: 'bank'; bankCode: string; accountNumber: string; accountName?: string }
  | { type: 'crypto'; address: string; chain?: string }
  | { type: 'email'; email: string }
  | { type: 'proxim_user'; username: string }

export interface RiskVerdict {
  /** False when the shield could not be asked or answered in an unknown shape. */
  checked: boolean
  /** True when Proxim says the recipient has fraud reports or is a threat. */
  flagged: boolean
  level?: 'low' | 'medium' | 'high'
  reports?: number
  /** A short plain sentence for the person, only when flagged. */
  message?: string
}

const NOT_CHECKED: RiskVerdict = { checked: false, flagged: false }
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Turns Proxim's reply into a verdict. Unknown shapes are "not checked", never "safe". */
export function readRiskReply(data: unknown): RiskVerdict {
  if (!isObj(data)) return NOT_CHECKED
  const d = isObj(data.result) ? data.result : isObj(data.risk) ? data.risk : data
  const word = [d.riskLevel, d.level, d.risk, d.severity].find((x): x is string => typeof x === 'string')?.toLowerCase()
  const reports = [d.reportCount, d.reports, d.fraudReports].map(x => (Array.isArray(x) ? x.length : Number(x))).find(n => Number.isFinite(n))
  const hasSignal = word !== undefined || reports !== undefined || ['flagged', 'isFlagged', 'blocked', 'safe', 'isSafe'].some(k => typeof d[k] === 'boolean')
  if (!hasSignal) return NOT_CHECKED
  const bad = d.flagged === true || d.isFlagged === true || d.blocked === true || d.safe === false || d.isSafe === false
  const high = word !== undefined && /^(high|critical|severe|blocked|dangerous|malicious)$/.test(word)
  const medium = word !== undefined && /^(medium|moderate|elevated|suspicious)$/.test(word)
  const flagged = bad || high || medium || (reports ?? 0) > 0
  const level: RiskVerdict['level'] = high || bad ? 'high' : medium || (reports ?? 0) > 0 ? 'medium' : 'low'
  return {
    checked: true,
    flagged,
    level,
    ...(reports !== undefined ? { reports } : {}),
    ...(flagged ? { message: level === 'high' ? 'This recipient has been reported for fraud. Do not send unless you are sure who they are.' : 'This recipient has been reported before. Check the details with them first.' } : {}),
  }
}

/** The request body Proxim expects for a target (only the fields that belong to its type). */
export function riskBody(t: RiskTarget): Record<string, string> {
  switch (t.type) {
    case 'bank': return { type: 'bank', bankCode: t.bankCode, accountNumber: t.accountNumber, ...(t.accountName ? { accountName: t.accountName } : {}) }
    case 'crypto': return { type: 'crypto', address: t.address, ...(t.chain ? { chain: t.chain } : {}) }
    case 'email': return { type: 'email', email: t.email }
    case 'proxim_user': return { type: 'proxim_user', username: t.username }
  }
}

export const REPORT_CATEGORIES = ['scam', 'impersonation', 'phishing', 'non_delivery', 'unauthorized', 'investment_fraud', 'other'] as const
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]

/**
 * Tells Proxim's shared fraud registry about a recipient the person believes is fraudulent (POST /risk/report). It moves no money. `reporterUserId` is the
 * person's own Proxim account, so a report is always made as that person. Returns whether Proxim took it; never throws.
 */
export async function reportRecipient(t: RiskTarget, r: { category: ReportCategory; description: string; reporterUserId: number | string; reference?: string }): Promise<boolean> {
  if (!proximConfigured()) return false
  try {
    const out = await proximRequest<{ success?: boolean }>('/risk/report', { method: 'POST', body: { ...riskBody(t), category: r.category, description: r.description.slice(0, 500), reporterUserId: r.reporterUserId, ...(r.reference ? { reference: r.reference.slice(0, 80) } : {}) }, timeoutMs: 8000 })
    return out.data?.success !== false
  } catch { return false }
}

/** Asks Proxim's shield about a recipient. Never throws. */
export async function checkRecipient(t: RiskTarget): Promise<RiskVerdict> {
  if (!proximConfigured()) return NOT_CHECKED
  try {
    const r = await proximRequest<unknown>('/risk/check-recipient', { method: 'POST', body: riskBody(t), timeoutMs: 6000 })
    return readRiskReply(r.data)
  } catch { return NOT_CHECKED }
}
