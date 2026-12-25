/**
 * Business logo helper. A picked picture is shrunk to fit a small square and saved as a data URL, so it can travel with an invoice,
 * a payment request or a receipt. The limit matches the server's (api/_logo.ts).
 */
export const LOGO_MAX_CHARS = 30_000
const SIZES = [192, 160, 128, 96]
const FORMATS = ['image/webp', 'image/png'] as const

const loadImage = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a picture we can read.')) }
  img.src = url
})

/** Shrinks the picture (keeping its shape, on a transparent square) until it is small enough to keep. */
export async function logoFromFile(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) throw new Error('Choose a PNG, JPEG or WebP picture.')
  if (file.size > 8 * 1024 * 1024) throw new Error('That picture is too large. Choose one under 8 MB.')
  const img = await loadImage(file)
  for (const size of SIZES) {
    const canvas = document.createElement('canvas')
    canvas.width = size; canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Your browser cannot prepare the logo.')
    const k = Math.min(size / img.width, size / img.height)
    const w = img.width * k, h = img.height * k
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h)
    for (const type of FORMATS) {
      const url = canvas.toDataURL(type, 0.86)
      // Some browsers cannot make WebP and quietly return PNG, which is fine: the check is on what came back.
      if (/^data:image\/(png|jpeg|webp);base64,/.test(url) && url.length <= LOGO_MAX_CHARS) return url
    }
  }
  throw new Error('That logo is too detailed to keep small. Try a simpler picture.')
}
