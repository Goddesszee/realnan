/**
 * A private link to a file the person just made, for phones that cannot save or open a file straight from the page
 * (in-app browsers inside messengers, installed web apps). The file is kept on the server for 15 minutes behind a random id
 * (api/_file-link.ts). Only made when the person taps "Get a link", never in the background.
 */

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** True for a file the link service accepts (a PDF or a CSV that is not too big). */
export const canMakeLink = (blob: Blob) => (blob.type === 'application/pdf' || blob.type === 'text/csv') && blob.size <= 580_000

/** Where to open it and where to download it, as full links. Throws a message fit to show the person. */
export async function makeFileLink(blob: Blob, filename: string): Promise<{ open: string; download: string; expiresInSeconds: number }> {
  let r: Response
  try {
    r = await fetch('/api/file', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename, type: blob.type, data: await toBase64(blob) }) })
  } catch { throw new Error('Could not reach Nαn. Check your connection and try again.') }
  const j = await r.json().catch(() => ({})) as { success?: boolean; id?: string; error?: string; expiresInSeconds?: number }
  if (!r.ok || !j.success || !j.id) throw new Error(r.status === 401 ? 'Please sign in again to get a link.' : (j.error || 'Could not make a link. Please try again.'))
  const base = `${window.location.origin}/api/file?id=${j.id}`
  return { open: base, download: `${base}&dl=1`, expiresInSeconds: j.expiresInSeconds ?? 900 }
}
