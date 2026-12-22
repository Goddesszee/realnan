/** Personal | Business switch. The open account is kept on this device, and every screen that talks to Proxim follows it. */
import { Briefcase, User } from 'lucide-react'
import type { AccountKind } from '../../lib/proxim-customer'
import { BDR, BLUE, F, SURF2, T2 } from './ui'

const OPTIONS: Array<{ id: AccountKind; label: string; Icon: typeof User }> = [
  { id: 'personal', label: 'Personal', Icon: User },
  { id: 'business', label: 'Business', Icon: Briefcase },
]

export function AccountSwitch({ kind, onChange, onDark }: { kind: AccountKind; onChange: (k: AccountKind) => void; /** True on the blue Accounts header. */ onDark?: boolean }) {
  return (
    <div role="tablist" aria-label="Account" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 999, background: onDark ? 'rgba(255,255,255,0.16)' : SURF2, border: onDark ? 'none' : `1px solid ${BDR}`, marginBottom: 14, fontFamily: F }}>
      {OPTIONS.map(({ id, label, Icon }) => {
        const on = kind === id
        return (
          <button key={id} role="tab" aria-selected={on} onClick={() => { if (!on) onChange(id) }}
            style={{ flex: 1, height: 36, borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              background: on ? (onDark ? '#fff' : BLUE) : 'transparent', color: on ? (onDark ? '#0B5BE0' : '#fff') : (onDark ? 'rgba(255,255,255,0.85)' : T2) }}>
            <Icon size={15} /> {label}
          </button>
        )
      })}
    </div>
  )
}
