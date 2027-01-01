/**
 * Reading the identity check the same way on every screen.
 * A screen must only ask someone to verify when the partner really says they are not verified. A lookup that failed, a status the screen
 * does not know, or an unrelated error message is never a reason to ask a verified person to verify again.
 */

export type IdentityReading = 'verified' | 'pending' | 'none' | 'unknown'

export interface IdentityReply { kyc?: { status?: string }; accounts?: unknown[]; kycUnavailable?: boolean }

const APPROVED = /approved|verified|active|completed/
/** Words that contain an approved word but mean the opposite ("unverified", "not_approved", "inactive"). */
const NEGATED = /unverified|unapproved|inactive|not[_ -]?(approved|verified|active)/

/** True for a status that means the check passed. */
export const isApprovedStatus = (status: string): boolean => {
  const s = status.toLowerCase()
  return APPROVED.test(s) && !NEGATED.test(s)
}

/**
 * What the check says now. Any account already opened counts as verified. `unknown` means the partner could not be asked right now:
 * the screen keeps whatever it last knew and never calls that "not verified".
 */
export function readIdentity(reply: IdentityReply | null | undefined): IdentityReading {
  if (!reply) return 'unknown'
  if (isApprovedStatus(String(reply.kyc?.status ?? '')) || (reply.accounts ?? []).length > 0) return 'verified'
  if (reply.kycUnavailable) return 'unknown'
  return /pending|review|submitted|progress/.test(String(reply.kyc?.status ?? '').toLowerCase()) ? 'pending' : 'none'
}

/**
 * Whether a failed payment call is the partner saying this person's own check is missing. Only the error's code or the fixed sentence the
 * server uses counts: free text that merely contains "verify" (a PIN that could not be verified, for example) never does.
 */
export function needsIdentity(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false
  if (/kyc|kyb|compliance|verification|not_verified/i.test(e.code ?? '')) return true
  return /^Identity verification is needed first\.?$/i.test((e.message ?? '').trim())
}
