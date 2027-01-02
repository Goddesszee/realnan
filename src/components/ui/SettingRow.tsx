import type { CSSProperties, ReactNode } from 'react'

/** A plain settings row: icon, label, one short line, and a switch, value or chevron at the end. */
export const settingRow: CSSProperties = { width: '100%', display: 'flex', alignItems: 'center', gap: 14, minHeight: 56, padding: '6px 0', border: 'none', borderBottom: '1px solid var(--nan-bdr)', background: 'none', textAlign: 'left', fontFamily: "var(--nan-font, 'DM Sans', sans-serif)", color: 'var(--nan-text)', WebkitTapHighlightColor: 'transparent' }

export function SettingText({ icon, label, sub, danger, error }: { icon: ReactNode; label: string; sub?: string; danger?: boolean; error?: string }) {
  return (
    <>
      <span aria-hidden style={{ display: 'flex', flexShrink: 0, color: danger ? 'var(--nan-red)' : 'var(--nan-text2)' }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600, color: danger ? 'var(--nan-red)' : 'var(--nan-text)' }}>{label}</span>
        {(error || sub) && <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.4, color: error ? 'var(--nan-red)' : 'var(--nan-text2)' }}>{error || sub}</span>}
      </span>
    </>
  )
}

export function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden style={{ width: 46, height: 28, borderRadius: 14, flexShrink: 0, position: 'relative', background: on ? '#2563EB' : 'var(--nan-bdr2, #C9D1E0)' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </span>
  )
}
