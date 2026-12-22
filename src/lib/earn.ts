/**
 * Helpers for the Savings and Capital screens. Proxim's replies for these are read by field name, trying the names its docs use,
 * so a missing field shows nothing instead of a wrong number.
 */
export type Obj = Record<string, unknown>
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The first finite number found under any of `keys`, in `o` or one level down (`position`, `data`). */
export function pickNum(o: unknown, ...keys: string[]): number | undefined {
  if (!isObj(o)) return undefined
  for (const scope of [o, o.position, o.data, o.vault, o.order]) {
    if (!isObj(scope)) continue
    for (const k of keys) {
      const raw = scope[k]
      if (raw === null || raw === '' || typeof raw === 'boolean') continue
      const n = Number(raw)
      if (Number.isFinite(n)) return n
    }
  }
  return undefined
}

export function pickStr(o: unknown, ...keys: string[]): string | undefined {
  if (!isObj(o)) return undefined
  for (const scope of [o, o.position, o.data, o.vault, o.order]) {
    if (!isObj(scope)) continue
    for (const k of keys) {
      const v = scope[k]
      if (typeof v === 'string' && v.trim()) return v.trim()
      if (typeof v === 'number' && Number.isFinite(v)) return String(v)
    }
  }
  return undefined
}

/** Annual yield as a percentage, whether Proxim reports 0.052 (a fraction) or 5.2 (a percent). */
export function apyPercent(o: unknown): number | undefined {
  const pct = pickNum(o, 'apyPercent')
  if (pct !== undefined) return pct
  const f = pickNum(o, 'apy')
  if (f === undefined) return undefined
  return f <= 1 ? f * 100 : f
}

export const usd = (n: number | undefined) => (n === undefined ? '-' : `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
export const list = (v: unknown, ...keys: string[]): Obj[] => {
  if (Array.isArray(v)) return v.filter(isObj)
  if (isObj(v)) for (const k of keys) { const x = v[k]; if (Array.isArray(x)) return x.filter(isObj) }
  return []
}
