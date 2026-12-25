/**
 * api/_logo.ts - a business logo is kept as a small picture inside the saved record (profile, invoice, payment request),
 * so the page that opens a pay link can show it without another request. Only a real small image is accepted.
 */
export const LOGO_MAX_CHARS = 30_000

/** The logo if it is a small PNG, JPEG or WebP data URL, otherwise an empty string. */
export function cleanLogo(v: unknown): string {
  if (typeof v !== 'string') return ''
  if (v.length > LOGO_MAX_CHARS) return ''
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : ''
}

/**
 * The logo of whoever made an invoice, read from their saved profile at the moment someone opens the pay link.
 * It is not copied into every invoice, so a new logo shows on old links too and storage stays small.
 */
export async function ownerLogo(kv: { get: <T>(k: string) => Promise<T | null> }, email?: unknown, wallet?: unknown): Promise<string> {
  for (const k of [email, wallet]) {
    const key = String(k ?? '').trim().toLowerCase()
    if (!key) continue
    const raw = await kv.get<unknown>(`profile:${key}`).catch(() => null)
    if (!raw) continue
    try {
      const p = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { logoUrl?: unknown }
      const logo = cleanLogo(p.logoUrl)
      if (logo) return logo
    } catch { /* an unreadable profile has no logo */ }
  }
  return ''
}
