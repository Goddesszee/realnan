import { Check } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

/** What an account does, shown on its page before it is opened. */
export function AccountFeatures({ C, code }: { C: NanTheme; code: string }) {
  const items = code === 'NGN'
    ? ['Free to open', 'Your own account number', 'Receive naira from any Nigerian bank', 'Verify once with BVN or NIN']
    : ['Local bank details', `Hold a ${code} balance`, 'Move to your wallet any time', 'Fees shown before you open']
  return (
    <div style={{ fontFamily: F, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '10px 16px', marginBottom: 14 }}>
      {items.map(t => (
        <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', fontSize: 14, color: C.text }}>
          <span aria-hidden style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, background: C.isDark ? 'rgba(16,185,129,0.18)' : '#E4F6EC', color: '#00693F', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Check size={12} strokeWidth={2.8} /></span>
          <span>{t}</span>
        </div>
      ))}
    </div>
  )
}
