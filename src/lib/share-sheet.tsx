/**
 * Share a link to other apps. Uses the phone's own share sheet when the browser
 * allows it; otherwise (in-app browsers, desktop) shows a small NAN share sheet
 * with WhatsApp, Telegram, X, Email, SMS and Copy link. Never opens the page itself.
 */
import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { Copy, MessageSquareText } from 'lucide-react'
import { siWhatsapp, siTelegram, siX, siFacebook, siGmail, siReddit } from 'simple-icons'

export interface ShareOptions { title: string; text: string; url: string }

const F = "'DM Sans', -apple-system, sans-serif"

function openExternal(href: string) {
  if (/^(mailto:|sms:)/.test(href)) { window.location.href = href; return }
  window.open(href, '_blank', 'noopener,noreferrer')
}

async function copy(url: string) {
  try { await navigator.clipboard.writeText(url); toast.success('Link copied')
  } catch { toast.error('Could not copy. Long-press the link to copy it.') }
}

/** The brand's own mark, drawn from its official outline in white. */
export function Brand({ icon, size = 24, color = '#fff' }: { icon: { path: string; title: string }; size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={icon.title} fill={color}>
      <path d={icon.path} />
    </svg>
  )
}

export interface ShareItem { label: string; color: string; mark: ReactNode; run: () => void }

/** The share targets with their real brand marks, so a page can show them inline as well as in the sheet. */
export function getShareItems(opts: ShareOptions): ShareItem[] {
  const msg = `${opts.text}\n${opts.url}`
  const enc = encodeURIComponent
  return [
    { label: 'WhatsApp', color: `#${siWhatsapp.hex}`, mark: <Brand icon={siWhatsapp} />, run: () => openExternal(`https://wa.me/?text=${enc(msg)}`) },
    { label: 'Telegram', color: `#${siTelegram.hex}`, mark: <Brand icon={siTelegram} />, run: () => openExternal(`https://t.me/share/url?url=${enc(opts.url)}&text=${enc(opts.text)}`) },
    { label: 'X', color: '#000000', mark: <Brand icon={siX} />, run: () => openExternal(`https://twitter.com/intent/tweet?text=${enc(opts.text)}&url=${enc(opts.url)}`) },
    { label: 'Facebook', color: `#${siFacebook.hex}`, mark: <Brand icon={siFacebook} />, run: () => openExternal(`https://www.facebook.com/sharer/sharer.php?u=${enc(opts.url)}&quote=${enc(opts.text)}`) },
    { label: 'Email', color: `#${siGmail.hex}`, mark: <Brand icon={siGmail} />, run: () => openExternal(`mailto:?subject=${enc(opts.title)}&body=${enc(msg)}`) },
    { label: 'Messages', color: '#34C759', mark: <MessageSquareText size={22} color="#fff" strokeWidth={2.2} aria-hidden />, run: () => openExternal(`sms:?&body=${enc(msg)}`) },
    { label: 'Reddit', color: `#${siReddit.hex}`, mark: <Brand icon={siReddit} />, run: () => openExternal(`https://www.reddit.com/submit?url=${enc(opts.url)}&title=${enc(opts.title)}`) },
    { label: 'Copy link', color: '#2563EB', mark: <Copy size={21} color="#fff" strokeWidth={2.2} aria-hidden />, run: () => { void copy(opts.url) } },
  ]
}

function Sheet({ opts, onClose }: { opts: ShareOptions; onClose: () => void }) {
  const items = getShareItems(opts)
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Share"
        style={{ width: '100%', maxWidth: 480, background: 'var(--nan-surface, #151B2D)', color: 'var(--nan-text, #fff)', borderTopLeftRadius: 24, borderTopRightRadius: 24, border: '1px solid var(--nan-bdr, rgba(255,255,255,0.1))', padding: '14px 16px calc(18px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Share <span aria-hidden>{'\u{1F4B8}'}</span></div>
          <button onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, margin: '-8px -10px -8px 0', background: 'none', border: 'none', color: 'var(--nan-text3, rgba(255,255,255,0.5))', fontSize: 24, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px 6px' }}>
          {items.map(it => (
            <button key={it.label} onClick={() => { it.run(); onClose() }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, minHeight: 44, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, color: 'inherit' }}>
              <span style={{ width: 48, height: 48, borderRadius: 24, background: it.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{it.mark}</span>
              <span style={{ fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap' }}>{it.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function showShareSheet(opts: ShareOptions) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const close = () => { root.unmount(); host.remove() }
  root.render(<Sheet opts={opts} onClose={close} />)
}

/** Phone share sheet first; our own sheet when that is not available. */
export async function shareLink(opts: ShareOptions): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try { await navigator.share(opts); return }
    catch (e) { if ((e as Error)?.name === 'AbortError') return }
  }
  showShareSheet(opts)
}
