/**
 * ReceiptPanel - the receipt itself, shown on the page right after a payment (not a pop-up with a button).
 * It is the same picture that is downloaded, shared and printed, with Download, Share and Print underneath. Tapping the picture shows it full screen.
 * Pass the transaction hash to add a Copy button and a link to the explorer.
 */
import { useEffect, useState } from 'react'
import { Check, Copy, Download, ExternalLink, Printer, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { buildReceiptImage, fileName, pdfFileName, type ReceiptData } from '../../lib/receipt'
import { receiptPdf } from '../../lib/receipt-pdf'
import { saveFile, shareFile } from '../../lib/files'
import { printReceiptImage } from '../../lib/receipt-print'
import { copyText, shortHash } from '../../lib/tx-confirmation'
import { buildTxExplorerUrl } from '@/onchain-facts'

const F = "'DM Sans', -apple-system, sans-serif"

/** `compact` keeps the whole receipt and its buttons on one screen: the picture shrinks to fit the height and opens full size when tapped. */
export function ReceiptPanel({ data, txHash, chainId = 5042, compact = false }: { data: ReceiptData; txHash?: string; chainId?: number; compact?: boolean }) {
  // The time is fixed the first time the receipt is drawn, so a screen that re-renders never gives it a new reference.
  const [stamp] = useState(data.timestamp)
  const shown: ReceiptData = { ...data, timestamp: stamp }
  const key = JSON.stringify(shown)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [pdf, setPdf] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [full, setFull] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true
    let made = ''
    buildReceiptImage(JSON.parse(key) as ReceiptData)
      .then(b => {
        if (!live) return
        made = URL.createObjectURL(b); setBlob(b); setUrl(made); setFailed(false)
        // The A4 PDF is made now too, so Download and Share start straight from the tap.
        void receiptPdf(b).then(p => { if (live) setPdf(p) }).catch(() => undefined)
      })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false; if (made) setTimeout(() => URL.revokeObjectURL(made), 60_000) }
  }, [key])

  const name = fileName(shown)
  const download = () => {
    if (!blob) return
    if (pdf) saveFile(pdf, pdfFileName(shown), 'Your receipt', blob)
    else saveFile(blob, name, 'Your receipt')
    if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) toast.success('Receipt saved')
  }
  // The picture is drawn ahead of time, so Share starts straight from the tap (phones refuse to share when the tap is long gone).
  const share = () => { if (blob) void shareFile(blob, name, 'Nαn receipt', pdf ? { blob: pdf, filename: pdfFileName(shown) } : undefined) }
  const print = () => { if (blob) printReceiptImage(blob) }
  const copy = async () => { if (txHash && await copyText(txHash, 'Transaction hash copied')) { setCopied(true); setTimeout(() => setCopied(false), 2000) } }

  const btn = (primary: boolean): React.CSSProperties => ({
    flex: 1, minHeight: compact ? 44 : 50, borderRadius: 25, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, fontFamily: F, fontSize: 14.5, fontWeight: 600,
    cursor: blob ? 'pointer' : 'default', opacity: blob ? 1 : 0.55,
    border: primary ? 'none' : '1px solid var(--nan-bdr)', background: primary ? 'var(--nan-blue)' : 'var(--nan-surface)', color: primary ? '#fff' : 'var(--nan-text)',
    boxShadow: primary ? '0 8px 20px rgba(18,89,245,0.28)' : 'none',
  })

  return (
    <div style={{ fontFamily: F, width: '100%', maxWidth: 440, margin: '0 auto' }}>
      {url ? (
        <img src={url} alt="Your Nαn receipt" onClick={() => setFull(true)} style={{ display: 'block', width: compact ? 'auto' : '100%', maxWidth: '100%', height: 'auto', maxHeight: compact ? 'max(260px, calc(100dvh - 370px))' : undefined, margin: '0 auto', borderRadius: 20, cursor: 'zoom-in' }} />
      ) : (
        <div role="status" aria-label="Preparing your receipt" style={{ width: '100%', aspectRatio: '720 / 1100', borderRadius: 20, background: 'var(--nan-surface2, #F1F4FA)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--nan-text3)', fontSize: 14 }}>
          {failed ? 'Could not draw the receipt. Please try again.' : 'Preparing your receipt…'}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginTop: compact ? 10 : 14 }}>
        <button onClick={download} disabled={!blob} style={btn(true)}><Download size={16} /> Download</button>
        <button onClick={share} disabled={!blob} style={btn(false)}><Share2 size={16} /> Share</button>
        <button onClick={print} disabled={!blob} style={btn(false)}><Printer size={16} /> Print</button>
      </div>

      {txHash && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
          <button onClick={() => { void copy() }} aria-label="Copy transaction hash" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 38, padding: '0 12px', borderRadius: 19, border: 'none', cursor: 'pointer', background: 'rgba(18,89,245,0.08)', color: 'var(--nan-blue)', fontFamily: F, fontSize: 13, fontWeight: 600 }}>
            {shortHash(txHash)} {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
          <a href={buildTxExplorerUrl(chainId, txHash)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 38, fontSize: 13.5, fontWeight: 600, color: 'var(--nan-blue)', textDecoration: 'none' }}>
            <ExternalLink size={15} /> View on explorer
          </a>
        </div>
      )}

      {full && url && (
        <div onClick={() => setFull(false)} role="dialog" aria-label="Receipt" style={{ position: 'fixed', inset: 0, zIndex: 99995, background: 'rgba(8,12,24,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflow: 'auto' }}>
          <button onClick={() => setFull(false)} aria-label="Close" style={{ position: 'fixed', top: 'max(14px, env(safe-area-inset-top))', right: 14, width: 44, height: 44, borderRadius: 22, border: 'none', background: 'rgba(255,255,255,0.16)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={22} /></button>
          <img src={url} alt="Your Nαn receipt" style={{ maxWidth: 'min(100%, 560px)', maxHeight: '100%', height: 'auto', borderRadius: 16 }} onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  )
}
