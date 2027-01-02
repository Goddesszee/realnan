/**
 * Logos for Nigerian banks, microfinance banks, payment apps and finance companies.
 * Main list: the open ng-bank-logos collection on a public CDN (about 660 institutions, each with its bank codes, other names and a 400x400 logo).
 * Fallback list: nigerianbanks.xyz (name, code and logo). Either one alone is enough, so one being down never empties the pickers.
 * The lists are fetched once, kept on this device for a week, and matched to a bank by its code, then by its name or another name it goes by.
 * A bank with no logo simply gets a coloured initial instead of a picture.
 */
import { useEffect, useState } from 'react'

export interface Entry { name: string; codes: string[]; logo: string; aliases?: string[] }

const KEY = 'nan_bank_logos_v2'
const MAX_AGE = 7 * 24 * 3600 * 1000
const BASE = 'https://cdn.jsdelivr.net/gh/Nigerian-Bank-Logos/ng-bank-logos@main/'
const MAIN_URL = `${BASE}dist/banks_NGN.json`
const BACKUP_URL = 'https://nigerianbanks.xyz'
/** Saved lists point at the same CDN folder, so the folder is stored once as "~". */
const SHORT = '~'

let memory: Entry[] | null = null
let inflight: Promise<Entry[]> | null = null

const clean = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(plc|ltd|limited|nigeria|nig|of|bank|microfinance|mfb|digital|services|the|and)\b/g, ' ').replace(/[^a-z0-9]+/g, '')
/** A bank code without leading zeros, so "058" and "58" are the same code. */
const bare = (c: string) => c.replace(/\D/g, '').replace(/^0+/, '')

/** The main list's rows as entries. A row whose logo is the shared placeholder has no logo of its own, so it is left out (it gets the coloured initial). */
export function fromMainList(json: unknown): Entry[] {
  const rows = (json && typeof json === 'object' ? (json as { banks?: unknown }).banks : null)
  if (!Array.isArray(rows)) return []
  const out: Entry[] = []
  for (const r of rows as Array<Record<string, unknown>>) {
    const name = typeof r.name === 'string' ? r.name.trim() : ''
    const logos = (r.logos && typeof r.logos === 'object' ? r.logos : {}) as { png?: unknown }
    const logo = typeof logos.png === 'string' ? logos.png : ''
    if (!name || !logo.startsWith('https://') || logo.includes('_default')) continue
    const codes = [r.bankCode, r.scCode].filter((c): c is string => typeof c === 'string' && c.trim() !== '').map(c => c.trim())
    const aliases = Array.isArray(r.aliases) ? r.aliases.filter((a): a is string => typeof a === 'string' && a.trim() !== '') : []
    out.push({ name, codes, logo, ...(aliases.length ? { aliases } : {}) })
  }
  return out
}

/** The backup list's rows as entries. */
export function fromBackupList(json: unknown): Entry[] {
  if (!Array.isArray(json)) return []
  return (json as Array<{ name?: string; code?: string; logo?: string }>)
    .filter(r => r.name && r.code && r.logo && String(r.logo).startsWith('https://'))
    .map(r => ({ name: String(r.name), codes: [String(r.code)], logo: String(r.logo) }))
}

const pack = (list: Entry[]): Entry[] => list.map(e => ({ ...e, logo: e.logo.startsWith(BASE) ? SHORT + e.logo.slice(BASE.length) : e.logo }))
const unpack = (list: Entry[]): Entry[] => list.map(e => ({ ...e, logo: e.logo.startsWith(SHORT) ? BASE + e.logo.slice(SHORT.length) : e.logo }))

function readCache(): Entry[] | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as { at: number; list: Entry[] }
    return c && Array.isArray(c.list) && c.list.length && Date.now() - c.at < MAX_AGE ? unpack(c.list) : null
  } catch { return null }
}

const get = (url: string) => fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<unknown> })

export function loadBankLogos(): Promise<Entry[]> {
  if (memory) return Promise.resolve(memory)
  const cached = readCache()
  if (cached) { memory = cached; return Promise.resolve(cached) }
  if (!inflight) {
    inflight = Promise.allSettled([get(MAIN_URL), get(BACKUP_URL)])
      .then(([main, backup]) => {
        // The main list comes first, so it wins whenever both know a bank.
        const list = [...(main.status === 'fulfilled' ? fromMainList(main.value) : []), ...(backup.status === 'fulfilled' ? fromBackupList(backup.value) : [])]
        memory = list
        // Only a list that has something in it is kept, so a blip is asked again soon instead of staying empty for a week.
        if (list.length) { try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list: pack(list) })) } catch { /* storage full or blocked */ } }
        return list
      })
      .catch(() => { memory = []; return [] as Entry[] })
      .finally(() => { inflight = null })
  }
  return inflight
}

/** The logo address for a bank, or undefined when the lists have none for it. */
export function bankLogo(list: Entry[], bank: { code?: string; name?: string }): string | undefined {
  if (!list.length) return undefined
  const code = (bank.code ?? '').trim()
  if (code) {
    const exact = list.find(e => e.codes.includes(code))
    if (exact) return exact.logo
    const b = bare(code)
    if (b) { const near = list.find(e => e.codes.some(c => bare(c) === b)); if (near) return near.logo }
  }
  const n = clean(bank.name ?? '')
  if (!n) return undefined
  const names = (e: Entry) => [e.name, ...(e.aliases ?? [])].map(clean).filter(Boolean)
  const same = list.find(e => names(e).includes(n))
  if (same) return same.logo
  return list.find(e => names(e).some(c => c.length > 3 && n.length > 3 && (c.includes(n) || n.includes(c))))?.logo
}

/** Returns a function that finds the logo for a bank. It starts empty and fills in once the list has loaded. */
export function useBankLogos(): (bank: { code?: string; name?: string }) => string | undefined {
  const [list, setList] = useState<Entry[]>(memory ?? [])
  useEffect(() => {
    let live = true
    void loadBankLogos().then(l => { if (live) setList(l) })
    return () => { live = false }
  }, [])
  return bank => bankLogo(list, bank)
}
