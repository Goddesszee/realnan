import { Mail, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import type React from 'react'
import { useAppStore } from '../../store/appStore'
import { ABOUT as about, ABOUT_FEATURES } from '../../lib/about-faq-content'
import { CONTACT_EMAIL, CONTACT_MAILTO, X_HANDLE, X_URL } from '../../lib/contact'
import { rememberAboutOrigin } from '../../hooks/useGoBack'

const SANS = "var(--nan-font, 'DM Sans', sans-serif)"

const label: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '28px 0 6px' }
const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '14px 0', background: 'none', border: 'none',
  borderBottom: '1px solid var(--nan-bdr)', color: 'var(--nan-text)', textDecoration: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: SANS,
}

export function AboutPage() {
  const setActiveView = useAppStore(s => s.setActiveView)
  const previousView = useAppStore(s => s.previousView)
  // Remember the page you opened About from, so Back from Terms or Privacy does not loop between them.
  useEffect(() => { rememberAboutOrigin(previousView) }, [previousView])
  return (
    <div style={{ width: '100%', fontFamily: SANS, paddingBottom: 24 }}>
      <p style={{ fontSize: 16, lineHeight: 1.6, color: 'var(--nan-text)', margin: '4px 0 12px' }}>{about.intro}</p>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--nan-text2)', margin: 0 }}>{about.caution}</p>

      <div style={label}>What you can do</div>
      <div>
        {ABOUT_FEATURES.map(f => (
          <div key={f.title} style={{ padding: '12px 0', borderBottom: '1px solid var(--nan-bdr)' }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>{f.title}</div>
            <div style={{ fontSize: 13.5, color: 'var(--nan-text2)', lineHeight: 1.5, marginTop: 2 }}>{f.desc}</div>
          </div>
        ))}
      </div>

      <div style={label}>Contact</div>
      <p style={{ fontSize: 14, color: 'var(--nan-text2)', lineHeight: 1.6, margin: '0 0 4px' }}>{about.contact}</p>
      <a href={CONTACT_MAILTO} style={row}>
        <Mail size={18} color="var(--nan-blue)" style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500, overflowWrap: 'anywhere' }}>{CONTACT_EMAIL}</span>
      </a>
      <a href={X_URL} target="_blank" rel="noopener noreferrer" style={row}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="var(--nan-text)" style={{ flexShrink: 0 }} aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>{X_HANDLE}</span>
      </a>
      <button onClick={() => setActiveView('support')} style={row}><span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>Support</span><ChevronRight size={18} color="var(--nan-text3)" /></button>
      <button onClick={() => setActiveView('faq')} style={row}><span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>FAQ</span><ChevronRight size={18} color="var(--nan-text3)" /></button>

      <div style={label}>Legal</div>
      <button onClick={() => setActiveView('terms')} style={row}><span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>Terms of Service</span><ChevronRight size={18} color="var(--nan-text3)" /></button>
      <button onClick={() => setActiveView('privacy')} style={row}><span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>Privacy Policy</span><ChevronRight size={18} color="var(--nan-text3)" /></button>
    </div>
  )
}
