/** A bank's round logo, or its first letters on a colour when there is no logo (or it fails to load). */
import { useState } from 'react'

const COLORS = ['#1677FF', '#0EA5A4', '#7C3AED', '#E11D48', '#D97706', '#16A34A', '#475569']
const colorFor = (name: string) => { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length] }

export function BankLogo({ name, src, size = 40 }: { name: string; src?: string; size?: number }) {
  const [failed, setFailed] = useState<string | null>(null)
  const show = src && failed !== src
  const words = name.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean)
  const initials = ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '?'
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: size / 2, flexShrink: 0, overflow: 'hidden', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: show ? '#fff' : colorFor(name), border: show ? '1px solid var(--nan-bdr)' : 'none', boxSizing: 'border-box', color: '#fff', fontSize: size * 0.36, fontWeight: 700 }}>
      {show ? <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : initials}
    </span>
  )
}
