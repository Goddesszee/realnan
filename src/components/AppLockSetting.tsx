/** Settings > Security: how long a person can be away before Nαn asks them to sign in again. */
import { Check, Lock } from 'lucide-react'
import { LOCK_OPTIONS, setLockChoice, useLockChoice } from '../lib/app-lock'

const F = "'DM Sans', -apple-system, sans-serif"

export function AppLockSetting() {
  const choice = useLockChoice()
  return (
    <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 14, overflow: 'hidden', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--nan-bdr)' }}>
        <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, background: 'rgba(11,79,224,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Lock size={18} /></span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Ask me to sign in again</div>
          <div style={{ fontSize: 12.5, color: 'var(--nan-text3)', marginTop: 1, lineHeight: 1.4 }}>When you leave the app and come back after this time, you sign in again.</div>
        </div>
      </div>
      <div role="radiogroup" aria-label="Ask me to sign in again">
        {LOCK_OPTIONS.map((o, i) => {
          const on = o.value === choice
          return (
            <button key={o.value} role="radio" aria-checked={on} onClick={() => setLockChoice(o.value)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 54, border: 'none', borderBottom: i < LOCK_OPTIONS.length - 1 ? '1px solid var(--nan-bdr)' : 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500, color: 'var(--nan-text)' }}>{o.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--nan-text3)', marginTop: 1 }}>{o.sub}</span>
              </span>
              {on && <Check size={18} color="var(--nan-blue)" strokeWidth={2.4} aria-hidden />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
