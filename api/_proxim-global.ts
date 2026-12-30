/**
 * Reads one global (USD, GBP, EUR, CAD, AED, NGN) account as Proxim reports it, whatever the field names or nesting.
 * Deposit details are looked up by many usual spellings, including inside nested objects, and any other short text
 * Proxim sends about the account is kept as extra rows so a number is never silently dropped.
 */
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '')

interface Leaf { key: string; value: string }

/** Every text or number value in the object, shallowest first, to a small depth. First one wins for a repeated name. */
function leaves(root: Obj): Map<string, Leaf> {
  const out = new Map<string, Leaf>()
  const walk = (o: Obj, depth: number) => {
    const nested: Obj[] = []
    for (const [k, v] of Object.entries(o)) {
      if ((typeof v === 'string' && v.trim()) || (typeof v === 'number' && Number.isFinite(v))) {
        const n = norm(k)
        if (!out.has(n)) out.set(n, { key: k, value: String(v).trim() })
      } else if (isObj(v)) nested.push(v)
      else if (Array.isArray(v)) for (const x of v.slice(0, 4)) if (isObj(x)) nested.push(x)
    }
    if (depth < 3) for (const n of nested) walk(n, depth + 1)
  }
  walk(root, 0)
  return out
}

const ALIASES = {
  bankName: ['bankname', 'bank', 'institutionname', 'institution', 'bankinstitution'],
  beneficiaryName: ['beneficiaryname', 'accountholdername', 'accountholder', 'accountname', 'beneficiary', 'name'],
  accountNumber: ['accountnumber', 'accountno', 'acctnumber', 'acctno', 'bankaccountnumber', 'beneficiaryaccountnumber', 'accountidentifier', 'number', 'account'],
  routingNumber: ['routingnumber', 'abaroutingnumber', 'abanumber', 'aba', 'achroutingnumber', 'wireroutingnumber', 'fedwireroutingnumber', 'routingcode', 'routing'],
  sortCode: ['sortcode', 'uksortcode', 'sort'],
  iban: ['iban', 'internationalbankaccountnumber'],
  swiftCode: ['swiftcode', 'swiftbic', 'swift', 'bic', 'biccode', 'bicswift'],
} as const

/** Names that are about the account itself, not deposit details, so they are never shown as extra rows. */
const SKIP = new Set(['balancengn', 'availablengn', 'currentbalance', 'ledgerbalance', 'balanceamount', 'id', 'accountid', 'userid', 'walletid', 'externalid', 'status', 'state', 'currency', 'ccy', 'code', 'createdat', 'updatedat', 'created', 'updated', 'type', 'balance', 'available', 'availablebalance', 'ledgerbalance', 'metadata', 'success', 'requestid', 'idempotencykey', 'customerid', 'providerid', 'accountstatus', 'accounttype', 'accountrail', 'ispending', 'isinactive', 'monthlyfee', 'entityid'])

const label = (k: string) => {
  const s = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const BALANCE_NAMES = ['balance', 'availablebalance', 'balancengn', 'availablengn', 'available', 'currentbalance', 'ledgerbalance', 'balanceamount'] as const

/** The amount an account holds, in its own currency, wherever Proxim puts it (a number, or text such as "1,013.50"). */
export function readBalance(raw: Obj): number | undefined {
  const map = leaves(raw)
  for (const n of BALANCE_NAMES) {
    const l = map.get(n)
    if (!l) continue
    const v = Number(l.value.replace(/,/g, ''))
    if (Number.isFinite(v)) return v
  }
  return undefined
}

/** A plain-text outline of an object for the admin page: names and types, numbers as they are, long digit strings hidden. */
export function describeShape(v: unknown, prefix = '', depth = 0, out: string[] = []): string[] {
  if (out.length > 60) return out
  if (isObj(v)) {
    if (depth > 3) { out.push(`${prefix}{...}`); return out }
    for (const [k, x] of Object.entries(v)) describeShape(x, prefix ? `${prefix}.${k}` : k, depth + 1, out)
  } else if (Array.isArray(v)) {
    out.push(`${prefix}[${v.length}]`)
    if (v[0] !== undefined) describeShape(v[0], `${prefix}[0]`, depth + 1, out)
  } else if (typeof v === 'string') {
    out.push(`${prefix}: ${/^[\d\s-]{6,}$/.test(v) || /^[A-Z]{2}\d{2}[A-Z0-9]{8,}$/.test(v) ? `"••••${v.slice(-2)}"` : JSON.stringify(v.slice(0, 40))}`)
  } else out.push(`${prefix}: ${String(v)}`)
  return out
}

export interface GlobalAccountOut {
  id: string; currency: string
  bankName?: string; beneficiaryName?: string; accountNumber?: string; routingNumber?: string; sortCode?: string; iban?: string; swiftCode?: string
  status?: string; balance?: number
  /** Anything else Proxim sent that a person may need to make a deposit (for example a bank address or reference). */
  extra?: Array<[string, string]>
}

export function readGlobalAccount(raw: Obj, i = 0): GlobalAccountOut {
  const map = leaves(raw)
  const used = new Set<string>()
  const find = (names: readonly string[]) => {
    for (const n of names) { const l = map.get(n); if (l) { used.add(n); return l.value } }
    return undefined
  }
  const top = (k: string) => { const v = raw[k]; return typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : undefined }
  const currency = (top('currency') ?? top('ccy') ?? top('code') ?? '').toUpperCase()
  const out: GlobalAccountOut = {
    id: top('id') ?? top('accountId') ?? top('account_id') ?? `linked_${i}`,
    currency,
    bankName: find(ALIASES.bankName), beneficiaryName: find(ALIASES.beneficiaryName), accountNumber: find(ALIASES.accountNumber),
    routingNumber: find(ALIASES.routingNumber), sortCode: find(ALIASES.sortCode), iban: find(ALIASES.iban), swiftCode: find(ALIASES.swiftCode),
    status: top('status'),
  }
  const bal = readBalance(raw)
  if (bal !== undefined) out.balance = bal
  const extra: Array<[string, string]> = []
  for (const [n, l] of map) {
    if (used.has(n) || SKIP.has(n) || l.value.length > 120 || /(key|secret|token|pin|password|webhook)/i.test(n)) continue
    if (n === norm(currency)) continue
    extra.push([label(l.key), l.value])
    if (extra.length >= 8) break
  }
  if (extra.length) out.extra = extra
  return out
}
