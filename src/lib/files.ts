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
 */
export function saveFile(blob: Blob, filename: string, title = 'Your file is ready'): void {
  if (isMobile()) { showFileSheet(blob, filename, title); return }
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

/** Open the phone's share sheet with the file attached. Falls back to saving it. */
export async function shareFile(blob: Blob, filename: string, title: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type })
  try {
    if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title })
      return
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return // the user closed the share sheet
  }
  if (isMobile()) { showFileSheet(blob, filename, title); return }
  saveFile(blob, filename, title)
  toast.success('Saved to your device', { description: 'Sharing files is not supported here, so it was saved instead.' })
}
