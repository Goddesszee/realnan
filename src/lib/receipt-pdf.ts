/**
 * The receipt as an A4 PDF, made in the browser from the receipt picture.
 * A PDF opens, saves, prints and shares on every phone and computer, and it is the one receipt format the private link service
 * accepts, so it works even inside in-app browsers that refuse to save a picture.
 */

const PAGE_W = 595.28 // A4 in PDF points (210 mm)
const PAGE_H = 841.89 // A4 in PDF points (297 mm)
const MARGIN = 28
/** The link service keeps files up to about 580 KB, so the picture inside is kept well under that. */
const MAX_JPEG = 440_000

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read the receipt picture')) }
    img.src = url
  })
}

const toBlob = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the picture'))), type, q))

function buildPdf(jpeg: Uint8Array, iw: number, ih: number): Blob {
  const scale = Math.min((PAGE_W - 2 * MARGIN) / iw, (PAGE_H - 2 * MARGIN) / ih)
  const w = iw * scale, h = ih * scale
  const x = (PAGE_W - w) / 2, y = PAGE_H - MARGIN - h
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (v: string | Uint8Array) => { const b = typeof v === 'string' ? enc.encode(v) : v; parts.push(b); length += b.length }
  const begin = (n: number) => { offsets[n] = length; push(`${n} 0 obj\n`) }
  const f = (n: number) => n.toFixed(2)

  push('%PDF-1.4\n')
  begin(1); push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  begin(2); push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')
  begin(3); push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`)
  const content = `q ${f(w)} 0 0 ${f(h)} ${f(x)} ${f(y)} cm /Im0 Do Q`
  begin(4); push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`)
  begin(5); push(`<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`)
  push(jpeg); push('\nendstream\nendobj\n')
  const xref = length
  push('xref\n0 6\n0000000000 65535 f \n')
  for (let n = 1; n <= 5; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}

/** An A4 PDF with the receipt picture on it, centred and as large as the page allows. */
export async function receiptPdf(picture: Blob): Promise<Blob> {
  const img = await loadImage(picture)
  const k = Math.min(1, 1240 / img.width)
  const w = Math.round(img.width * k), h = Math.round(img.height * k)
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  let q = 0.92
  let jpg = await toBlob(canvas, 'image/jpeg', q)
  while (jpg.size > MAX_JPEG && q > 0.45) { q -= 0.1; jpg = await toBlob(canvas, 'image/jpeg', q) }
  return buildPdf(new Uint8Array(await jpg.arrayBuffer()), w, h)
}
