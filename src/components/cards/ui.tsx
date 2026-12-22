/** Small shared pieces for the cards and accounts screens. */
import type { CSSProperties, ReactNode } from 'react'
import { AlertTriangle, Copy } from 'lucide-react'
import { toast } from 'sonner'

export const F = "'DM Sans', -apple-system, sans-serif"
export const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
export const SURF = 'var(--nan-surface)', SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
export const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
export const RED = '#EF4444', GREEN = '#10B981'

export const label: CSSProperties = { fontSize: 11, fontWeight: 600, color: T3, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }
export const field: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', minHeight: 46, borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15, outline: 'none', marginBottom: 10 }

export function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 22, padding: 16, marginBottom: 14, fontFamily: F, ...style }}>{children}</div>
}

export function Btn({ children, onClick, disabled, ghost, small }: { children: ReactNode; onClick: () => void; disabled?: boolean; ghost?: boolean; small?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled}
      style={{ width: small ? 'auto' : '100%', height: small ? 38 : 50, padding: small ? '0 14px' : 0, borderRadius: small ? 10 : 14, border: ghost ? `1px solid ${BDR}` : 'none', background: ghost ? SURF : BLUE, color: ghost ? TEXT : '#fff', fontSize: small ? 13 : 15, fontWeight: 700, fontFamily: F, opacity: disabled ? 0.6 : 1, cursor: disabled ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {children}
    </button>
  )
}

export function Err({ text }: { text: string }) {
  return (
    <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: RED, fontSize: 13, lineHeight: 1.5, marginBottom: 14, fontFamily: F }}>
      <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{text}</span>
    </div>
  )
}

export function Line({ k, v, mono, copy }: { k: string; v?: string; mono?: boolean; copy?: boolean }) {
  if (!v) return null
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '7px 0', fontSize: 14, fontFamily: F }}>
      <span style={{ color: T2 }}>{k}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: TEXT, fontWeight: 600, fontFamily: mono ? MONO : F, textAlign: 'right', wordBreak: 'break-all' }}>
        {v}
        {copy && (
          <button aria-label={`Copy ${k}`} onClick={() => { navigator.clipboard.writeText(v).then(() => toast.success('Copied'), () => toast.error('Could not copy')) }}
            style={{ border: 'none', background: 'transparent', color: BLUE, cursor: 'pointer', padding: 4, display: 'flex' }}><Copy size={16} /></button>
        )}
      </span>
    </div>
  )
}

export const errText = (e: unknown, fallback = 'Something went wrong. Please try again.') => (e instanceof Error && e.message ? e.message : fallback)
