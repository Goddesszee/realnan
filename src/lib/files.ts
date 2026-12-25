/**
 * Save or share a file straight from the browser. No server and no popup needed,
 * so it works inside phone browsers and in-app tabs.
 */
import { toast } from 'sonner'
import { showFileSheet } from './file-sheet'

/** A phone or tablet. Their browsers (and the in-app browsers inside messengers) are the ones that ignore a download started from code. */
const isMobile = () => typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1))


/**
 * Download a file to the device. Must be called from a tap.
 * On phones and tablets the file sheet is shown instead (Share, Download, Open, or a private link), so one of them always works.
 * `preview` is a picture of the file shown on that sheet, so it can also be saved by pressing and holding it.
 */
export function saveFile(blob: Blob, filename: string, title = 'Your file is ready', preview?: Blob): void {
  if (isMobile()) { showFileSheet(blob, filename, title, preview); return }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/**
 * Open the phone's share sheet with the file attached. If the browser cannot share that file, the `alt` file is tried (for example a PDF
 * where a picture is refused). Falls back to the file sheet on phones and to saving on a computer.
 * Share is started before anything is awaited, so it counts as coming from the tap.
 */
export async function shareFile(blob: Blob, filename: string, title: string, alt?: { blob: Blob; filename: string }): Promise<void> {
  for (const c of alt ? [{ blob, filename }, alt] : [{ blob, filename }]) {
    const file = new File([c.blob], c.filename, { type: c.blob.type })
    try {
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title })
        return
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return // the user closed the share sheet
    }
  }
  const last = alt ?? { blob, filename }
  const preview = blob.type.startsWith('image/') ? blob : undefined
  if (isMobile()) { showFileSheet(last.blob, last.filename, title, preview, { autoLink: true }); return }
  saveFile(last.blob, last.filename, title, preview)
  toast.success('Saved to your device', { description: 'Sharing files is not supported here, so it was saved instead.' })
}
