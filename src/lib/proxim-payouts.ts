/**
 * Sending money abroad: reads the list of currencies, rails and recipient fields that the payout partner
 * (Proxim) supports, and the quote / payout answers. Written to accept the partner's field names in either
 * camelCase or snake_case, so a small change on their side does not empty the screen.
 */

export interface PayoutField { key: string; label: string; required: boolean; type?: string; options?: Array<{ value: string; label: string }> }
export interface PayoutRail { railKey: string; label: string; fields: PayoutField[] }
export interface PayoutCurrency { code: string; name: string; rails: PayoutRail[] }
export interface PayoutQuote { quoteId?: string; transferAmountUsd: number; transferFeeUsd: number; totalDebitUsd: number; effectiveRate?: number
  /** NAN's fee, taken from the person's account before the payout is sent. 0 when there is none. */
  nanFeeUsd: number }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const pick = (o: Obj, keys: string[]) => { for (const k of keys) { const t = text(o[k]); if (t) return t } return '' }

export const humanize = (key: string) => {
  const spaced = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : key
}

export function currencyName(code: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? code } catch { return code }
}

const SKIP_FIELDS = new Set(['amount', 'currency', 'targetcurrency', 'targetamountmajor', 'railkey', 'userid', 'pin'])

function toField(raw: unknown, mapKey?: string): PayoutField | null {
  // In a map such as { routing_number: 'text' } the key is the field and the value only describes it.
  if (!isObj(raw) && mapKey) return SKIP_FIELDS.has(mapKey.toLowerCase()) || !/^[A-Za-z0-9_]{1,40}$/.test(mapKey) ? null : { key: mapKey, label: humanize(mapKey), required: true }
  if (typeof raw === 'string') return SKIP_FIELDS.has(raw.toLowerCase()) || !/^[A-Za-z0-9_]{1,40}$/.test(raw) ? null : { key: raw, label: humanize(raw), required: true }
  if (!isObj(raw)) return null
  const key = pick(raw, ['key', 'name', 'field', 'id']) || mapKey || ''
  if (!/^[A-Za-z0-9_]{1,40}$/.test(key) || SKIP_FIELDS.has(key.toLowerCase())) return null
  const optsRaw = raw.options ?? raw.enum ?? raw.choices
  const options = Array.isArray(optsRaw)
    ? optsRaw.map(o => (isObj(o) ? { value: pick(o, ['value', 'code', 'id']), label: pick(o, ['label', 'name', 'value']) } : { value: text(o), label: text(o) })).filter(o => o.value)
    : undefined
  return {
    key, label: pick(raw, ['label', 'title', 'displayName']) || humanize(key), required: raw.required !== false,
    type: pick(raw, ['type', 'inputType']) || undefined, options: options?.length ? options : undefined,
  }
}

function toFields(raw: unknown): PayoutField[] {
  const out: PayoutField[] = []
  if (Array.isArray(raw)) for (const f of raw) { const x = toField(f); if (x) out.push(x) }
  else if (isObj(raw)) for (const [k, v] of Object.entries(raw)) { const x = toField(v, k); if (x) out.push(x) }
  return out.filter((f, i) => out.findIndex(g => g.key === f.key) === i)
}

const FIELD_KEYS = ['requiredFields', 'required_fields', 'recipientFields', 'recipient_fields', 'fields', 'recipientDetails']

function toRail(raw: unknown): PayoutRail | null {
  if (!isObj(raw)) return null
  const railKey = pick(raw, ['railKey', 'rail_key', 'key', 'id', 'rail'])
  if (!/^[A-Za-z0-9_]{2,60}$/.test(railKey)) return null
  let fields: PayoutField[] = []
  for (const k of FIELD_KEYS) if (raw[k] !== undefined) { fields = toFields(raw[k]); break }
  return { railKey, label: pick(raw, ['name', 'label', 'railName', 'title']) || humanize(railKey), fields }
}

/** Every currency the partner can pay out, with its rails and the recipient fields each rail needs. */
export function normalizeCorridors(raw: unknown): PayoutCurrency[] {
  let list: unknown = raw
  if (isObj(raw)) {
    for (const k of ['corridors', 'currencies', 'rails', 'data', 'items']) { if (raw[k] !== undefined) { list = raw[k]; break } }
  }
  const entries: Array<[string, unknown]> = Array.isArray(list)
    ? list.map(x => ['', x] as [string, unknown])
    : isObj(list) ? Object.entries(list) : []

  const byCode = new Map<string, PayoutCurrency>()
  for (const [mapKey, item] of entries) {
    if (!isObj(item)) continue
    const code = (pick(item, ['currency', 'targetCurrency', 'target_currency', 'currencyCode', 'code']) || (/^[A-Za-z]{3}$/.test(mapKey) ? mapKey : '')).toUpperCase()
    if (!/^[A-Z]{3}$/.test(code)) continue
    const railList = Array.isArray(item.rails) ? item.rails : [item]
    const cur = byCode.get(code) ?? { code, name: currencyName(code), rails: [] }
    for (const r of railList) {
      const rail = toRail(r)
      if (rail && !cur.rails.some(x => x.railKey === rail.railKey)) cur.rails.push(rail)
    }
    if (cur.rails.length) byCode.set(code, cur)
  }
  if (byCode.size === 0) crawlRails(raw, '', byCode)
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code))
}

/**
 * Fallback for replies shaped differently from the usual list: walk the whole reply and take anything that looks like a rail
 * (it has a rail key such as "gbp_fps"). The currency comes from the nearest currency field or key, else from the key's first three letters.
 */
function crawlRails(v: unknown, ctx: string, out: Map<string, PayoutCurrency>, depth = 0): void {
  if (depth > 6) return
  if (Array.isArray(v)) { for (const x of v) crawlRails(x, ctx, out, depth + 1); return }
  if (!isObj(v)) return
  const own = (pick(v, ['currency', 'targetCurrency', 'target_currency', 'currencyCode']) || '').toUpperCase()
  const code = /^[A-Z]{3}$/.test(own) ? own : ctx
  const rk = pick(v, ['railKey', 'rail_key'])
  if (/^[a-z]{3}_[a-z0-9_]+$/i.test(rk)) {
    const cc = (/^[A-Z]{3}$/.test(code) ? code : rk.slice(0, 3).toUpperCase())
    const rail = toRail(v)
    if (rail) {
      const cur = out.get(cc) ?? { code: cc, name: currencyName(cc), rails: [] }
      if (!cur.rails.some(x => x.railKey === rail.railKey)) cur.rails.push(rail)
      out.set(cc, cur)
    }
    return
  }
  for (const [k, child] of Object.entries(v)) {
    if (isObj(child) && /^[a-z]{3}_[a-z0-9_]+$/.test(k) && !pick(child, ['railKey', 'rail_key'])) {
      crawlRails({ ...child, railKey: k }, code, out, depth + 1)
    } else crawlRails(child, /^[A-Za-z]{3}$/.test(k) ? k.toUpperCase() : code, out, depth + 1)
  }
}

/** Field names and types of a reply, never values, so a reply we cannot read can be reported. */
export function describeShape(v: unknown, depth = 0): string {
  return isObj(v) && depth < 2
    ? '{' + Object.entries(v).slice(0, 12).map(([k, x]) => `${k}:${describeShape(x, depth + 1)}`).join(',') + '}'
    : Array.isArray(v) ? `array(${v.length})` : v === null ? 'null' : typeof v
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : undefined }

export function parseQuote(raw: unknown): PayoutQuote | null {
  const q = isObj(raw) ? (isObj(raw.quote) ? raw.quote : raw) : null
  if (!q) return null
  const total = num(q.totalDebitUsd), amount = num(q.transferAmountUsd), fee = num(q.transferFeeUsd)
  if (total === undefined || !(total > 0)) return null
  const nanFee = isObj(raw) ? num(raw.nanFeeUsd) : undefined
  return { quoteId: text(q.quoteId) || undefined, transferAmountUsd: amount ?? total - (fee ?? 0), transferFeeUsd: fee ?? 0, totalDebitUsd: total, effectiveRate: num(q.effectiveRate), nanFeeUsd: nanFee !== undefined && nanFee > 0 ? nanFee : 0 }
}

export function payoutReference(raw: unknown): string {
  if (!isObj(raw)) return ''
  const inner = isObj(raw.payout) ? raw.payout : isObj(raw.data) ? raw.data : raw
  return pick(inner, ['reference', 'payoutId', 'id']) || pick(raw, ['reference'])
}

export type PayoutPhase = 'sending' | 'on_the_way' | 'done' | 'failed' | 'refunded'
export function payoutPhase(raw: unknown): PayoutPhase {
  const inner = isObj(raw) ? (isObj(raw.payout) ? raw.payout : raw) : {}
  const s = pick(inner, ['status', 'state']).toLowerCase()
  if (/complete|paid|success|settled/.test(s)) return 'done'
  if (/refund/.test(s)) return 'refunded'
  if (/fail|reject|cancel/.test(s)) return 'failed'
  if (/^funding/.test(s)) return 'sending'
  if (/dispatch|transit|process/.test(s)) return 'on_the_way'
  return 'sending'
}
export const isFinalPayout = (p: PayoutPhase) => p === 'done' || p === 'failed' || p === 'refunded'
export const phaseText: Record<PayoutPhase, string> = {
  sending: 'Preparing your payment', on_the_way: 'On its way to the bank', done: 'Delivered', failed: 'Failed', refunded: 'Refunded to your wallet',
}
