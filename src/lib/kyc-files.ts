/** Documents accepted for identity checks: photos, PDF (including PDFs saved from WPS Office) and Word files. */
export const DOC_ACCEPT = 'image/jpeg,image/png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.jpg,.jpeg,.png,.pdf,.doc,.docx'

const BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
const KNOWN = new Set(Object.values(BY_EXT))

/** The file's real type. Phones and apps like WPS often leave the type empty or generic, so fall back to the file extension. */
export function docType(file: File): string {
  const t = file.type.toLowerCase()
  if (KNOWN.has(t)) return t
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return BY_EXT[ext] ?? t
}

export const isAllowedDoc = (file: File) => KNOWN.has(docType(file))

/** Documents (PDF, Word) must stay under 3 MB: a request to the server carries them as text, and the host refuses bodies over about 4.5 MB. */
export const MAX_DOC_BYTES = 3 * 1024 * 1024
/** A phone photo can be 10 MB or more. It is shrunk before it is sent, so only an absurd file is refused up front. */
const MAX_PHOTO_BYTES = 40 * 1024 * 1024
/** The most text one file may become once encoded. A request may carry about 4.2 million characters in all, so an ID front and back get half each. */
export const MAX_ENCODED_CHARS = 4_000_000

const isImage = (file: File) => /^image\/(jpeg|png)$/.test(docType(file))

/** True when the file cannot be sent. Photos are shrunk first, so they may be large; PDF and Word files may not. */
export const docTooLarge = (file: File) => file.size > (isImage(file) ? MAX_PHOTO_BYTES : MAX_DOC_BYTES)

const readBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(typeof r.result === 'string' ? (r.result.split(',')[1] ?? '') : '')
  r.onerror = () => reject(new Error('Could not read that file.'))
  r.readAsDataURL(blob)
})

/** A photo scaled down (longest side `side` pixels) and saved as JPEG. Null when this browser cannot do it. */
async function shrinkImage(file: File, side: number, quality: number): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bmp.width * scale)); canvas.height = Math.max(1, Math.round(bmp.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    return await new Promise<Blob | null>(res => canvas.toBlob(b => res(b), 'image/jpeg', quality))
  } catch { return null }
}

/**
 * Reads a document ready to send: `{ fileType, fileBase64 }`. A photo bigger than about 1 MB is scaled down first (a phone camera's 5 to 10 MB picture would otherwise be refused),
 * and then its type is `image/jpeg`. Throws a plain message when the result is still too big to send.
 */
export async function readDoc(file: File, maxChars = MAX_ENCODED_CHARS): Promise<{ fileType: string; fileBase64: string }> {
  let blob: Blob = file
  let fileType = docType(file)
  if (isImage(file) && file.size > 1_000_000) {
    const small = (await shrinkImage(file, 2200, 0.85)) ?? null
    const smaller = small && small.size > 1_400_000 ? (await shrinkImage(file, 1600, 0.7)) ?? small : small
    if (smaller && smaller.size < file.size) { blob = smaller; fileType = 'image/jpeg' }
  }
  const fileBase64 = await readBase64(blob)
  if (!fileBase64 || fileBase64.length > maxChars) throw new Error('That file is too large to send. Take a clearer, smaller photo or use a PDF under 1 MB.')
  return { fileType, fileBase64 }
}
