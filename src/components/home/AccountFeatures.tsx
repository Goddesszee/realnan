import { Check } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { BANK_TITLES } from '../../hooks/useProximAccounts'
import { F } from './shared'

/** What an account does, shown on its page before it is opened. */
export function AccountFeatures({ C, code }: { C: NanTheme; code: string }) {
  const items = code === 'NGN'
    ? [
        'Free to open',
        'Your own Nigerian account number, in your name',
        'Receive naira from any Nigerian bank',
        'Verify once with your BVN or NIN',
      ]
    : [
        `Local ${BANK_TITLES[code] ?? code} bank details, so people and companies can pay you like a local`,
        `Keep a ${code} balance, and move it to your wallet when you want`,
        'Copy your account details and share them in one tap',
        'The fees are shown before you open the account',
        'One identity check covers every international account',
      ]
  return (
    <div style={{ fontFamily: F, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '14px 16px', marginBottom: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.t2, marginBottom: 8 }}>What you get</div>
      {items.map(t => (
        <div key={t} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '5px 0', fontSize: 14, lineHeight: 1.4, color: C.text }}>
          <span aria-hidden style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, marginTop: 1, background: C.isDark ? 'rgba(16,185,129,0.18)' : '#E4F6EC', color: '#00693F', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Check size={12} strokeWidth={2.8} /></span>
          <span>{t}</span>
        </div>
      ))}
    </div>
  )
}
