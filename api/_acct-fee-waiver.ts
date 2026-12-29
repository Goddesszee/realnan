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

/**
 * For now nobody pays the $1 opening fee. Set ACCT_OPEN_FEE_FREE_FOR_ALL=false (or 0) on the server to bring it back for everyone
 * except the people on the waiver list.
 */
export const openFeeFreeForAll = (env: string | undefined = process.env.ACCT_OPEN_FEE_FREE_FOR_ALL): boolean => !/^(false|0|no|off)$/i.test((env ?? '').trim())

/** True when this wallet pays no opening fee: everyone while the fee is off, otherwise a verified Nαn user whose email is on the waiver list. A lookup that fails never waives. */
export async function isOpenFeeWaived(kv: WaiverKv, address: string, env?: string, freeForAll: boolean = openFeeFreeForAll()): Promise<boolean> {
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
