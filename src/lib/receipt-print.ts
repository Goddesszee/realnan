/**
 * Prints a receipt picture on A4 paper. The picture already carries the Nαn logo, the watermark and the bank details, so what prints is exactly what is shared.
 * Printed from a hidden page so nothing else from the app lands on the paper.
 */
import { toast } from 'sonner'

export function printReceiptImage(blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const cleanup = (frame?: HTMLIFrameElement) => { setTimeout(() => { frame?.remove(); URL.revokeObjectURL(url) }, 60_000) }
  const fallback = () => {
    // A browser that cannot print from a hidden page (some in-app browsers): open the picture so its own menu can print it.
    const w = window.open(url, '_blank', 'noopener')
    if (!w) toast.error('Printing is not available here. Download the receipt and print it from your files.')
    cleanup()
  }
  try {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('title', 'Nαn receipt')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;'
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>Nαn receipt</title><style>
      @page { size: A4 portrait; margin: 10mm; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      html, body { margin: 0; background: #fff; }
      img { display: block; margin: 0 auto; width: auto; height: auto; max-width: 190mm; max-height: 275mm; }
    </style></head><body><img id="r" alt="Nαn receipt" src="${url}"></body></html>`
    frame.onload = () => {
      const win = frame.contentWindow
      const img = frame.contentDocument?.getElementById('r') as HTMLImageElement | null
      if (!win || !img) { frame.remove(); fallback(); return }
      const go = () => {
        try { win.focus(); win.print() } catch { frame.remove(); fallback(); return }
        cleanup(frame)
      }
      if (img.complete && img.naturalWidth > 0) go()
      else { img.onload = go; img.onerror = () => { frame.remove(); fallback() } }
    }
    document.body.appendChild(frame)
  } catch {
    fallback()
  }
}
