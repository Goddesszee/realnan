/**
 * api/_acct-fee-waiver.ts - people who pay no opening fee (the $1) for a non-naira account. Only the opening fee: they still agree to and pay the monthly fee.
 *
 * The list is the ACCT_OPEN_FEE_WAIVER_EMAILS setting: verified Nαn emails, comma separated. It is read from the server's environment only, so nothing the
 * browser sends can add a person. A wallet counts only when the Nαn user it signs in with has that email AND the email is verified (not a legacy account).
 * An empty or missing setting waives nobody. Anyone not listed pays as before.
 */

/** The slice of Redis this needs. */
export interface WaiverKv { get: <T = unknown>(k: string) => Promise<T | null> }

/** The waived emails, lower-cased. */
export function waivedEmails(env: string | undefined = process.env.ACCT_OPEN_FEE_WAIVER_EMAILS): string[] {
  return (env ?? '').split(/[,\s;]+/).map(e => e.trim().toLowerCase()).filter(e => /^\S+@\S+\.\S+$/.test(e))
}

/** Account fees are ON. This is a time that has already passed; they were off until it was moved forward (see ACCT_FEES_OFF_UNTIL to pause them again). */
export const DEFAULT_FEES_OFF_UNTIL = '2026-12-29T00:00:00Z'

/**
 * Whether account fees (the $1 opening fee and the monthly fee) are off right now.
 *  - ACCT_FEES_OFF=false (or 0, no, off) brings them back at once.
 *  - ACCT_FEES_OFF_UNTIL (a date and time such as 2027-01-05T09:00:00Z) moves the moment they come back. A value that is not a date is ignored.
 *  - Otherwise they are off until DEFAULT_FEES_OFF_UNTIL.
 * The time is checked on every request, so nothing needs a redeploy or a restart when it passes.
 */
export function accountFeesOff(now: number = Date.now(), env: { off?: string; until?: string } = { off: process.env.ACCT_FEES_OFF, until: process.env.ACCT_FEES_OFF_UNTIL }): boolean {
  if (/^(false|0|no|off)$/i.test((env.off ?? '').trim())) return false
  const custom = Date.parse((env.until ?? '').trim())
  const until = Number.isFinite(custom) ? custom : Date.parse(DEFAULT_FEES_OFF_UNTIL)
  return now < until
}

/** True when this wallet pays no opening fee: everyone while the fee is off, otherwise a verified Nαn user whose email is on the waiver list. A lookup that fails never waives. */
export async function isOpenFeeWaived(kv: WaiverKv, address: string, env?: string, freeForAll: boolean = accountFeesOff()): Promise<boolean> {
  if (freeForAll) return true
  const list = waivedEmails(env)
  if (!list.length || !address) return false
  try {
    const uid = await kv.get<string>(`auth:wallet:${address.toLowerCase()}`)
    if (!uid) return false
    const user = await kv.get<{ email?: string; legacy?: boolean }>(`auth:user:${uid}`)
    if (!user?.email || user.legacy === true) return false
    return list.includes(user.email.trim().toLowerCase())
  } catch { return false }
}
