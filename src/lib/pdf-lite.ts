/**
 * Tiny PDF writer for statements. Text, lines and filled rectangles on A4 pages,
 * using the built-in Helvetica fonts, so it needs no server and no extra package.
 * Coordinates are in points with the origin at the TOP-left, which is easier to lay out.
 */

// Helvetica glyph widths (1/1000 em) for ASCII 32..126.
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]

export type Rgb = [number, number, number]
export const PAGE_W = 595.28
export const PAGE_H = 841.89

/** Make text safe for the PDF's Latin-1 font. */
export function pdfSafe(input: string): string {
  return String(input ?? '')
    .replace(/…/g, '...').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/₦/g, 'NGN ').replace(/€/g, 'EUR ').replace(/£/g, 'GBP ')
    .replace(/[^\x20-\x7E\xA0-\xFF\u03B1]/g, '?')
}

export function textWidth(text: string, size: number, bold = false): number {
  let w = 0
  for (const ch of pdfSafe(text)) {
    const c = ch.charCodeAt(0)
    w += c >= 32 && c <= 126 ? W[c - 32] : c === 0x3b1 ? 631 : 556
  }
  return (w / 1000) * size * (bold ? 1.06 : 1)
}

/** Shorten text with "..." so it fits the width. */
export function fit(text: string, size: number, maxW: number, bold = false): string {
  let t = pdfSafe(text)
  if (textWidth(t, size, bold) <= maxW) return t
  while (t.length > 1 && textWidth(t + '...', size, bold) > maxW) t = t.slice(0, -1)
  return t + '...'
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
const num = (n: number) => (Math.round(n * 100) / 100).toString()
const col = (c: Rgb) => `${num(c[0] / 255)} ${num(c[1] / 255)} ${num(c[2] / 255)}`

export class Pdf {
  private pages: string[][] = [[]]

  get pageCount() { return this.pages.length }
  addPage() { this.pages.push([]) }
  private cur() { return this.pages[this.pages.length - 1] }

  /** Draw text. `x` is the left edge, or the right edge when align is 'right'. */
  text(x: number, y: number, str: string, o: { size?: number; bold?: boolean; color?: Rgb; align?: 'left' | 'right' | 'center'; page?: number } = {}) {
    const size = o.size ?? 10
    const t = pdfSafe(str)
    const w = textWidth(t, size, o.bold)
    const px = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x
    const target = o.page === undefined ? this.cur() : this.pages[o.page]
    // The brand name has a Greek alpha, which Helvetica does not have: that one letter is drawn with the built-in Symbol font.
    const f = o.bold ? 'F2' : 'F1'
    let ops = `BT ${col(o.color ?? [17, 24, 39])} rg ${num(px)} ${num(PAGE_H - y)} Td`
    t.split('\u03B1').forEach((run, i) => {
      if (i > 0) ops += ` /F3 ${num(size)} Tf (a) Tj`
      if (run) ops += ` /${f} ${num(size)} Tf (${esc(run)}) Tj`
    })
    target.push(`${ops} ET`)
  }

  rect(x: number, y: number, w: number, h: number, fill: Rgb) {
    this.cur().push(`${col(fill)} rg ${num(x)} ${num(PAGE_H - y - h)} ${num(w)} ${num(h)} re f`)
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Rgb = [229, 231, 235], width = 0.6) {
    this.cur().push(`${col(color)} RG ${num(width)} w ${num(x1)} ${num(PAGE_H - y1)} m ${num(x2)} ${num(PAGE_H - y2)} l S`)
  }

  toBlob(): Blob {
    const objs: string[] = []
    const n = this.pages.length
    // 1 catalog, 2 pages, 3 regular font, 4 bold font, then (page, content) pairs
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'
    const kids: string[] = []
    for (let i = 0; i < n; i++) kids.push(`${5 + i * 2} 0 R`)
    objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
    for (let i = 0; i < n; i++) {
      const content = this.pages[i].join('\n')
      objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 ${5 + n * 2} 0 R >> >> /Contents ${6 + i * 2} 0 R >>`
      objs[6 + i * 2] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
    }
    objs[5 + n * 2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>'
    let out = '%PDF-1.4\n'
    const offsets: number[] = []
    for (let i = 1; i < objs.length; i++) {
      offsets[i] = out.length
      out += `${i} 0 obj\n${objs[i]}\nendobj\n`
    }
    const xref = out.length
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`
    for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
    const bytes = new Uint8Array(out.length)
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff
    return new Blob([bytes], { type: 'application/pdf' })
  }
}
