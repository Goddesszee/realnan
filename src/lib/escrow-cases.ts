/**
 * Problem reports for protected orders.
 * A buyer (or the seller) explains what went wrong, with an optional photo, so NAN can step in.
 * Statements go to NAN only. Everyone with the order can see NAN's public note and how many statements were received.
 */

export interface CaseStatus {
  exists: boolean
  status: 'open' | 'closed' | null
  publicNote: string
  buyerStatements: number
  sellerStatements: number
}

export async function fetchCaseStatus(orderId: string): Promise<CaseStatus | null> {
  try {
    const r = await fetch(`/api/escrow-case?orderId=${encodeURIComponent(orderId)}`)
    if (!r.ok) return null
    const j = await r.json() as Partial<CaseStatus> & { success?: boolean }
    if (!j.success) return null
    return {
      exists: j.exists === true,
      status: j.status ?? null,
      publicNote: j.publicNote ?? '',
      buyerStatements: j.buyerStatements ?? 0,
      sellerStatements: j.sellerStatements ?? 0,
    }
  } catch { return null }
}

export interface StatementInput {
  orderId: string
  side: 'buyer' | 'seller'
  text: string
  contact: string
  wallet?: string
  /** A JPEG data URL from compressPhoto. */
  photo?: string
}

export async function submitStatement(input: StatementInput): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await fetch('/api/escrow-issue', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
    const j = await r.json().catch(() => ({})) as { success?: boolean; error?: string }
    if (r.ok && j.success) return { ok: true }
    return { ok: false, error: j.error ?? `Could not send your message (error ${r.status}).` }
  } catch { return { ok: false, error: 'Could not reach the server. Check your connection and try again.' } }
}

const CONTACT_KEY = 'nan_safe_contact'
export const rememberedContact = (): string => { try { return localStorage.getItem(CONTACT_KEY) ?? '' } catch { return '' } }
export const rememberContact = (v: string) => { try { localStorage.setItem(CONTACT_KEY, v) } catch { /* ignore */ } }

/** Shrinks a photo to a small JPEG so it uploads quickly on mobile data. Rejects when it cannot be made small enough. */
export async function compressPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a photo.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('That photo could not be read.'))
      i.src = url
    })
    for (const [maxSide, quality] of [[1000, 0.7], [800, 0.6], [640, 0.5], [480, 0.45]] as const) {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('That photo could not be processed.')
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= 340_000) return data
    }
    throw new Error('That photo is too large. Try a smaller one.')
  } finally { URL.revokeObjectURL(url) }
}
