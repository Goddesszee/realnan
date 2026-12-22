/**
 * A small "your file is ready" sheet. Some phone browsers (in-app browsers and some Android
 * ones) ignore a download that is started from code, but always honour a real tap on a link.
 * So on Android the person taps Download, Open or Share here, and it works every time.
 */
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

const F = "'DM Sans', -apple-system, sans-serif"

function Sheet({ blob, filename, title, onClose }: { blob: Blob; filename: string; title: string; onClose: () => void }) {
  const [url] = useState(() => URL.createObjectURL(blob))
  const isImage = blob.type.startsWith('image/')
  const file = new File([blob], filename, { type: blob.type })
  const canShare = typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] })
  const [shareError, setShareError] = useState(false)

  const close = () => { setTimeout(() => URL.revokeObjectURL(url), 60_000); onClose() }
  const share = async () => {
    try { await navigator.share({ files: [file], title }) } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setShareError(true)
    }
  }
  const btn = (primary: boolean): React.CSSProperties => ({
    flex: 1, minHeight: 50, borderRadius: 25, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none',
    border: primary ? 'none' : '1px solid var(--nan-bdr, rgba(0,0,0,0.12))', cursor: 'pointer', fontFamily: F, fontSize: 15, fontWeight: 600,
    background: primary ? '#0B4FE0' : 'transparent', color: primary ? '#fff' : 'var(--nan-text, #111827)',
  })

  return (
    <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 100001, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label={title}
        style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: 'var(--nan-surface, #fff)', color: 'var(--nan-text, #111827)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: '18px 18px calc(18px + env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{title}</div>
          <button onClick={close} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, lineHeight: 1, cursor: 'pointer', color: 'var(--nan-text3, #9CA3AF)', minWidth: 40, minHeight: 40 }}>×</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--nan-text2, #6B7280)', marginBottom: 14, wordBreak: 'break-all' }}>{filename}</div>
        {isImage && <img src={url} alt="Receipt preview" style={{ width: '100%', maxHeight: '48dvh', objectFit: 'contain', borderRadius: 14, background: 'var(--nan-surface2, #F7F6F2)', marginBottom: 14 }} />}
        <div style={{ display: 'flex', gap: 10 }}>
          {canShare && <button onClick={() => { void share() }} style={btn(false)}>Share</button>}
          <a href={url} download={filename} style={btn(true)}>Download</a>
          <a href={url} target="_blank" rel="noopener noreferrer" style={btn(false)}>Open</a>
        </div>
        {shareError && <div style={{ fontSize: 13, color: '#EF4444', marginTop: 10 }}>Sharing did not work here. Use Download or Open.</div>}
        <div style={{ fontSize: 12, color: 'var(--nan-text3, #9CA3AF)', marginTop: 12, lineHeight: 1.5 }}>
          If Download does nothing, tap Open, then use your browser menu to save or share it.
        </div>
      </div>
    </div>
  )
}

export function showFileSheet(blob: Blob, filename: string, title: string): void {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(<Sheet blob={blob} filename={filename} title={title} onClose={() => { root.unmount(); host.remove() }} />)
}
