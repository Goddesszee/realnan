/**
 * Finding the bank behind an account number, and the account number in whatever the person copied. Like the big bank apps: paste the number,
 * and the bank and the holder's name appear.
 */
import type { Bank } from './naira-ramp'

/** Name pieces of the banks most people use, most used first. A bank that matches none of these is tried after them, in the list's own order. */
const POPULAR = ['opay', 'palmpay', 'kuda', 'moniepoint', 'guaranty', 'access', 'zenith', 'united bank for africa', 'first bank', 'fidelity', 'wema', 'sterling', 'union', 'stanbic', 'fcmb', 'first city', 'polaris', 'ecobank', 'keystone', 'unity', 'providus', 'jaiz', 'taj', 'titan', 'vfd', 'carbon', 'globus', 'parallex', 'rubies', 'sparkle']

/** The banks in the order to try them: the popular ones first. */
export function banksByPopularity(banks: Bank[]): Bank[] {
  const rank = (b: Bank) => { const n = b.name.toLowerCase(); const i = POPULAR.findIndex(p => n.includes(p)); return i === -1 ? POPULAR.length : i }
  return banks.map((b, i) => ({ b, i, r: rank(b) })).sort((x, y) => x.r - y.r || x.i - y.i).map(x => x.b)
}

/**
 * The 10-digit account number inside copied text ("0123456789", "0123 456 789", "Ada, 0123456789 (GTBank)"), or '' when there is not exactly one.
 * `phones`: also accept a phone number, which wallet apps such as OPay and PalmPay use as the account number without its leading 0
 * ("08012345678" or "+2348012345678" is account 8012345678). Left off for numbers read from the clipboard without being asked.
 */
export function accountFromText(text: string, phones = false): string {
  const t = text.slice(0, 200).replace(/(?<=\d)[ -](?=\d)/g, '')
  const runs = t.match(/(?<!\d)\d{10,13}(?!\d)/g) ?? []
  const found = new Set<string>()
  for (const r of runs) {
    if (r.length === 10) found.add(r)
    else if (phones && r.length === 11 && r.startsWith('0')) found.add(r.slice(1))
    else if (phones && r.length === 13 && r.startsWith('234')) found.add(r.slice(3))
  }
  return found.size === 1 ? [...found][0] : ''
}
