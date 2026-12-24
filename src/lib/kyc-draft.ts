/**
 * Keeps a half-finished identity check on this device so the person can leave and carry on later.
 * Text answers live in localStorage, chosen documents in IndexedDB (they are too big for localStorage).
 * Nothing leaves the device, it expires after a week, and it is wiped once the check is sent.
 */
const WEEK = 7 * 24 * 60 * 60 * 1000
const DB = 'nan-kyc-draft'
const STORE = 'files'

const textKey = (address: string) => `nan_kyc_draft:${address.toLowerCase()}`

export interface Draft<T> { step: number; fields: T }

export function loadDraft<T>(address: string): Draft<T> | null {
  try {
    const raw = localStorage.getItem(textKey(address))
    if (!raw) return null
    const d = JSON.parse(raw) as { at?: number; step?: number; fields?: T }
    if (!d.at || Date.now() - d.at > WEEK || !d.fields) { localStorage.removeItem(textKey(address)); return null }
    return { step: typeof d.step === 'number' ? d.step : 0, fields: d.fields }
  } catch { return null }
}

export function saveDraft<T>(address: string, step: number, fields: T): void {
  try { localStorage.setItem(textKey(address), JSON.stringify({ at: Date.now(), step, fields })) } catch { /* private mode or full: carry on without saving */ }
}

const openDb = () => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(DB, 1)
  req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error ?? new Error('storage unavailable'))
})

async function withStore<R>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<R>): Promise<R | undefined> {
  try {
    const db = await openDb()
    return await new Promise<R | undefined>((resolve) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => { resolve(req.result); db.close() }
      req.onerror = () => { resolve(undefined); db.close() }
    })
  } catch { return undefined }
}

const fileKey = (address: string, kind: string) => `${address.toLowerCase()}:${kind}`

export async function saveDraftFile(address: string, kind: 'id' | 'idback' | 'proof', file: File | null): Promise<void> {
  if (file) await withStore('readwrite', s => s.put(file, fileKey(address, kind)))
  else await withStore('readwrite', s => s.delete(fileKey(address, kind)))
}

export async function loadDraftFile(address: string, kind: 'id' | 'idback' | 'proof'): Promise<File | null> {
  // A chosen document is only kept while the written part of the draft is (it expires after a week). Anything left without one is deleted.
  let hasText = false
  try { hasText = !!localStorage.getItem(textKey(address)) } catch { /* storage blocked */ }
  if (!hasText) { await clearDraft(address); return null }
  const f = await withStore<unknown>('readonly', s => s.get(fileKey(address, kind)))
  return f instanceof File ? f : null
}

export async function clearDraft(address: string): Promise<void> {
  try { localStorage.removeItem(textKey(address)) } catch { /* nothing to clear */ }
  await saveDraftFile(address, 'id', null)
  await saveDraftFile(address, 'idback', null)
  await saveDraftFile(address, 'proof', null)
}

/** A code already sent to the person's phone: remember it for a few minutes so they can finish after leaving the page. */
const codeKey = (address: string) => `nan_naira_code:${address.toLowerCase()}`
export function loadCodeSession(address: string): { sessionId: string; phone: string } | null {
  try {
    const d = JSON.parse(localStorage.getItem(codeKey(address)) ?? 'null') as { at?: number; sessionId?: string; phone?: string } | null
    if (!d?.at || !d.sessionId || Date.now() - d.at > 15 * 60 * 1000) { localStorage.removeItem(codeKey(address)); return null }
    return { sessionId: d.sessionId, phone: d.phone ?? 'your phone' }
  } catch { return null }
}
export function saveCodeSession(address: string, sessionId: string, phone: string): void {
  try { localStorage.setItem(codeKey(address), JSON.stringify({ at: Date.now(), sessionId, phone })) } catch { /* ignore */ }
}
export function clearCodeSession(address: string): void { try { localStorage.removeItem(codeKey(address)) } catch { /* ignore */ } }

/**
 * Removes every saved identity-check answer and document on this device, for every account. Called when someone signs out, so personal
 * details (ID numbers, date of birth, ID photos) never stay behind for the next person who uses the phone.
 */
export function clearAllDrafts(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('nan_kyc_draft:') || k.startsWith('nan_naira_code:')) localStorage.removeItem(k)
  } catch { /* storage blocked */ }
  try { indexedDB.deleteDatabase(DB) } catch { /* nothing to delete */ }
}
