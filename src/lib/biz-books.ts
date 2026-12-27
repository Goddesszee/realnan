/**
 * biz-books - the business account's own bookkeeping, kept on this device for the signed-in person:
 * a category, a note and a receipt photo for each transaction, saved payees, and the tax set-aside rate.
 * Nothing here moves money. Receipts are small pictures kept in this browser, so they are not on other devices.
 */
import { useSyncExternalStore } from 'react'
import { useAppStore } from '../store/appStore'

export const CATEGORIES = ['Sales', 'Supplies', 'Rent', 'Salaries', 'Transport', 'Utilities', 'Marketing', 'Software', 'Tax', 'Other'] as const

export interface TxMeta { category?: string; note?: string; receipt?: boolean }
export interface Payee { id: string; name: string; address: string }
export interface Books { meta: Record<string, TxMeta>; payees: Payee[]; taxPct: number }

const owner = () => useAppStore.getState().auth?.uid ?? 'anon'
const booksKey = () => `nan_biz_books:${owner()}`
const receiptKey = (tx: string) => `nan_biz_receipt:${owner()}:${tx}`
const EMPTY: Books = { meta: {}, payees: [], taxPct: 0 }

let version = 0
let cache: { k: string; v: number; b: Books } | null = null
const subs = new Set<() => void>()
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

function load(): Books {
  const k = booksKey()
  if (cache && cache.k === k && cache.v === version) return cache.b
  let b: Books = EMPTY
  try {
    const raw = localStorage.getItem(k)
    if (raw) {
      const p = JSON.parse(raw) as Partial<Books>
      b = { meta: p.meta ?? {}, payees: Array.isArray(p.payees) ? p.payees : [], taxPct: Number.isFinite(p.taxPct) ? Number(p.taxPct) : 0 }
    }
  } catch { /* unreadable: start empty */ }
  cache = { k, v: version, b }
  return b
}

function save(b: Books) {
  try { localStorage.setItem(booksKey(), JSON.stringify(b)) } catch { throw new Error('Not enough space on this device to save that') }
  version += 1
  subs.forEach(f => f())
}

/** The business books for the signed-in person. Re-renders when anything changes. */
export function useBizBooks(): Books { return useSyncExternalStore(subscribe, load, () => EMPTY) }

export function setTxMeta(id: string, patch: Partial<TxMeta>) {
  const b = load()
  const next = { ...(b.meta[id] ?? {}), ...patch }
  const meta = { ...b.meta }
  if (!next.category && !next.note && !next.receipt) delete meta[id]; else meta[id] = next
  save({ ...b, meta })
}

export function addPayee(name: string, address: string): Payee {
  const b = load()
  const p: Payee = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: name.trim(), address }
  save({ ...b, payees: [p, ...b.payees.filter(x => x.address.toLowerCase() !== address.toLowerCase())] })
  return p
}

export function removePayee(id: string) { const b = load(); save({ ...b, payees: b.payees.filter(p => p.id !== id) }) }

export function setTaxPct(n: number) { save({ ...load(), taxPct: Math.min(60, Math.max(0, Math.round(n * 10) / 10)) }) }

export function getReceipt(tx: string): string | null { try { return localStorage.getItem(receiptKey(tx)) } catch { return null } }

export function saveReceipt(tx: string, dataUrl: string) {
  try { localStorage.setItem(receiptKey(tx), dataUrl) } catch { throw new Error('Not enough space on this device to keep that photo') }
  setTxMeta(tx, { receipt: true })
}

export function removeReceipt(tx: string) {
  try { localStorage.removeItem(receiptKey(tx)) } catch { /* nothing to remove */ }
  setTxMeta(tx, { receipt: false })
}

/** Shrinks a photo to a small JPEG so it fits in this device's storage. */
export function photoToReceipt(file: File, max = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Choose a photo')); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale))
      const ctx = c.getContext('2d')
      if (!ctx) { reject(new Error('Could not read that photo')); return }
      ctx.drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/jpeg', 0.72))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo')) }
    img.src = url
  })
}
