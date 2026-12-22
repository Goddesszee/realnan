/**
 * Logos for Nigerian banks and payment apps, from the public nigerianbanks.xyz list (name, CBN code and logo for each).
 * The list is fetched once, kept on this device for a week, and matched to a bank by its code, then by its name.
 * A bank with no match simply gets a coloured initial instead of a logo.
 */
import { useEffect, useState } from 'react'

interface Entry { name: string; code: string; logo: string }
const KEY = 'nan_bank_logos_v1'
const MAX_AGE = 7 * 24 * 3600 * 1000
const LIST_URL = 'https://nigerianbanks.xyz'

let memory: Entry[] | null = null
let inflight: Promise<Entry[]> | null = null

const clean = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(plc|ltd|limited|nigeria|nig|of|bank|microfinance|mfb|digital|services|the|and)\b/g, ' ').replace(/[^a-z0-9]+/g, '')

function readCache(): Entry[] | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const c = JSON.parse(raw) as { at: number; list: Entry[] }
    return c && Array.isArray(c.list) && Date.now() - c.at < MAX_AGE ? c.list : null
  } catch { return null }
}

export function loadBankLogos(): Promise<Entry[]> {
  if (memory) return Promise.resolve(memory)
  const cached = readCache()
  if (cached) { memory = cached; return Promise.resolve(cached) }
  if (!inflight) {
    inflight = fetch(LIST_URL)
      .then(r => r.json() as Promise<Array<{ name?: string; code?: string; logo?: string }>>)
      .then(rows => {
        const list = rows.filter(r => r.name && r.code && r.logo).map(r => ({ name: String(r.name), code: String(r.code), logo: String(r.logo) }))
        memory = list
        try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list })) } catch { /* storage full or blocked */ }
        return list
      })
      .catch(() => { memory = []; return [] as Entry[] })
      .finally(() => { inflight = null })
  }
  return inflight
}

/** The logo address for a bank, or undefined when the list has none for it. */
export function bankLogo(list: Entry[], bank: { code?: string; name?: string }): string | undefined {
  if (!list.length) return undefined
  const byCode = bank.code ? list.find(e => e.code === bank.code) : undefined
  if (byCode) return byCode.logo
  const n = clean(bank.name ?? '')
  if (!n) return undefined
  return (list.find(e => clean(e.name) === n) ?? list.find(e => { const c = clean(e.name); return c.length > 3 && (c.includes(n) || n.includes(c)) }))?.logo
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
