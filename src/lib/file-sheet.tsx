/**
 * A small "your file is ready" sheet. Some phone browsers (in-app browsers and some Android
 * ones) ignore a download that is started from code, but always honour a real tap on a link.
 * So on phones the person taps Share, Download or Open here. If the browser still refuses (in-app browsers inside messengers,
 * installed web apps), "Get a link" makes a private https link that lasts 15 minutes and opens in the phone's own browser.
 */
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { canMakeLink, makeFileLink } from './file-link'

const F = "'DM Sans', -apple-system, sans-serif"

function Sheet({ blob, filename, title, preview, autoLink, onClose }: { blob: Blob; filename: string; title: string; preview?: Blob; autoLink?: boolean; onClose: () => void }) {
  const [url] = useState(() => URL.createObjectURL(blob))
  // A picture of the file (or the file itself when it is a picture). Pressing and holding a picture saves it in any phone browser.
  const shown = preview ?? (blob.type.startsWith('image/') ? blob : undefined)
  const [previewUrl] = useState(() => (shown ? URL.createObjectURL(shown) : ''))
  const file = new File([blob], filename, { type: blob.type })
  const canShare = typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] })
  const [shareError, setShareError] = useState(false)
  const [link, setLink] = useState<{ open: string; download: string; expiresInSeconds: number } | null>(null)
  const [linkBusy, setLinkBusy] = useState(() => !!autoLink && canMakeLink(blob))
  const [linkError, setLinkError] = useState('')
  const [copied, setCopied] = useState(false)

  const close = () => { setTimeout(() => { URL.revokeObjectURL(url); if (previewUrl) URL.revokeObjectURL(previewUrl) }, 60_000); onClose() }
  const share = async () => {
    try { await navigator.share({ files: [file], title }) } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setShareError(true)
    }
  }
  const getLink = async () => {
    setLinkBusy(true); setLinkError('')
    try { setLink(await makeFileLink(blob, filename)) } catch (e) { setLinkError(e instanceof Error ? e.message : 'Could not make a link.') }
    setLinkBusy(false)
  }
  // Asked to share (not to save): the link is made straight away so the social buttons are ready to tap.
  useEffect(() => {
    if (!autoLink || !canMakeLink(blob)) return
    void makeFileLink(blob, filename).then(setLink, (e: unknown) => setLinkError(e instanceof Error ? e.message : 'Could not make a link.')).finally(() => setLinkBusy(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const copyLink = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link.open); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { setLinkError('Could not copy. Press and hold the link to copy it.') }
  }
  const btn = (primary: boolean): React.CSSProperties => ({
    flex: 1, minHeight: 50, borderRadius: 25, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none',
    border: primary ? 'none' : '1px solid var(--nan-bdr, rgba(0,0,0,0.12))', cursor: 'pointer', fontFamily: F, fontSize: 15, fontWeight: 600,
    background: primary ? '#1259F5' : 'transparent', color: primary ? '#fff' : 'var(--nan-text, #111827)',
  })

  return (
    <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 100001, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label={title}
        style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: 'var(--nan-surface, #fff)', color: 'var(--nan-text, #111827)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: '18px 18px calc(18px + env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 600 }}>{title}</div>
          <button onClick={close} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, lineHeight: 1, cursor: 'pointer', color: 'var(--nan-text3, #9CA3AF)', minWidth: 40, minHeight: 40 }}>×</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--nan-text2, #6B7280)', marginBottom: 14, wordBreak: 'break-all' }}>{filename}</div>
        {previewUrl && <img src={previewUrl} alt="Receipt preview" style={{ display: 'block', maxWidth: '100%', maxHeight: '40dvh', objectFit: 'contain', margin: '0 auto 8px', borderRadius: 14, background: 'var(--nan-surface2, #F3F5F9)' }} />}
        {previewUrl && <div style={{ fontSize: 12, color: 'var(--nan-text3, #9CA3AF)', textAlign: 'center', marginBottom: 14 }}>To keep it as a picture, press and hold the receipt and choose Save image.</div>}
        <div style={{ display: 'flex', gap: 10 }}>
          {canShare && <button onClick={() => { void share() }} style={btn(false)}>Share</button>}
          <a href={url} download={filename} style={btn(true)}>Download</a>
          <a href={url} target="_blank" rel="noopener noreferrer" style={btn(false)}>Open</a>
        </div>
        {shareError && <div style={{ fontSize: 13, color: '#EF4444', marginTop: 10 }}>Sharing did not work here. Use Download or Open.</div>}
        {!link && (
          <div style={{ fontSize: 12, color: 'var(--nan-text3, #9CA3AF)', marginTop: 12, lineHeight: 1.5 }}>
            If Download or Open does nothing here, tap Get a link and open it in your phone's browser.
          </div>
        )}
        {canMakeLink(blob) && !link && (
          <button onClick={() => { void getLink() }} disabled={linkBusy} style={{ ...btn(false), width: '100%', flex: 'none', marginTop: 10, opacity: linkBusy ? 0.6 : 1 }}>
            {linkBusy ? 'Making your link…' : 'Get a link'}
          </button>
        )}
        {link && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 14, background: 'var(--nan-surface2, #F3F5F9)' }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Share to</div>
            <SocialButtons url={link.open} text={title} style={btn(false)} />
            <div style={{ height: 10 }} />
            <div style={{ display: 'flex', gap: 10 }}>
              <a href={link.open} target="_blank" rel="noopener noreferrer" style={btn(true)}>Open link</a>
              <button onClick={() => { void copyLink() }} style={btn(false)}>{copied ? 'Copied' : 'Copy link'}</button>
              {typeof navigator.share === 'function' && <button onClick={() => { void navigator.share({ title, url: link.open }).catch(() => undefined) }} style={btn(false)}>Share link</button>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--nan-text3, #9CA3AF)', marginTop: 10, lineHeight: 1.5 }}>
              Anyone with this link can open the file for {link.expiresInSeconds >= 86_400 ? `${Math.round(link.expiresInSeconds / 86_400)} days` : `${Math.round(link.expiresInSeconds / 60)} minutes`}, so only send it to people you trust.
            </div>
          </div>
        )}
        {linkError && <div style={{ fontSize: 13, color: '#EF4444', marginTop: 10 }}>{linkError}</div>}
      </div>
    </div>
  )
}

/** Real links to the share screens of the common apps. Each is a plain tap, so no browser blocks it. */
function SocialButtons({ url, text, style }: { url: string; text: string; style: React.CSSProperties }) {
  const u = encodeURIComponent(url), t = encodeURIComponent(`${text}: `)
  const targets: Array<[string, string]> = [
    ['WhatsApp', `https://wa.me/?text=${t}${u}`],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${encodeURIComponent(text)}`],
    ['X', `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${u}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['Email', `mailto:?subject=${encodeURIComponent(text)}&body=${t}${u}`],
    ['Message', `sms:?&body=${t}${u}`],
  ]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
      {targets.map(([name, href]) => <a key={name} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" style={{ ...style, minHeight: 44, fontSize: 14 }}>{name}</a>)}
    </div>
  )
}

export function showFileSheet(blob: Blob, filename: string, title: string, preview?: Blob, opts?: { autoLink?: boolean }): void {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(<Sheet blob={blob} filename={filename} title={title} preview={preview} autoLink={opts?.autoLink} onClose={() => { root.unmount(); host.remove() }} />)
}
