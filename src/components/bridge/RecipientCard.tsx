import { useState } from 'react'
import { AlertCircle, ClipboardPaste } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { recipientProblem } from '../../lib/bridge-recipient'

/** Passkey wallets name where the money goes on the other chain, and confirm it, because a sent bridge cannot be undone. */
export function RecipientCard({ chain, value, onChange, own, confirmed, onConfirm, disabled, c }: {
  chain: string; value: string; onChange: (v: string) => void; own?: string
  confirmed: boolean; onConfirm: (v: boolean) => void; disabled?: boolean; c: NanTheme
}) {
  const [note, setNote] = useState('')
  const problem = recipientProblem(value, own, chain)
  const paste = async () => {
    try { onChange((await navigator.clipboard.readText()).trim()); setNote('') } catch { setNote('Your browser did not allow pasting. Paste into the box instead.') }
  }
  return (
    <div style={{ margin: '12px 0 0', padding: 12, borderRadius: 14, background: c.surf, border: `1px solid ${c.bdr}` }}>
      <label htmlFor="bridge-recipient" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: c.t2, marginBottom: 6 }}>Receiving address on {chain}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: c.surf2, border: `1px solid ${problem ? '#EF4444' : c.bdr}`, borderRadius: 12, padding: '0 6px 0 12px' }}>
        <input id="bridge-recipient" value={value} onChange={e => onChange(e.target.value.trim())} disabled={disabled}
          placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="text"
          style={{ flex: 1, minWidth: 0, height: 44, border: 'none', outline: 'none', background: 'transparent', color: c.text, fontFamily: 'var(--nan-mono)', fontSize: 13 }} />
        <button type="button" onClick={() => void paste()} disabled={disabled} aria-label="Paste address"
          style={{ flexShrink: 0, height: 32, padding: '0 12px', borderRadius: 16, border: 'none', background: c.blueDim, color: c.blue, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
          <ClipboardPaste size={13} /> Paste
        </button>
      </div>
      {(problem || note) && (
        <div role="alert" style={{ display: 'flex', gap: 6, marginTop: 8, fontSize: 12, color: '#EF4444', lineHeight: 1.45 }}>
          <AlertCircle size={13} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{problem || note}</span>
        </div>
      )}
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 12, fontSize: 12.5, color: c.t2, lineHeight: 1.5, cursor: 'pointer' }}>
        <input type="checkbox" checked={confirmed} onChange={e => onConfirm(e.target.checked)} disabled={disabled} style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }} />
        <span>This is a wallet I control on <b style={{ color: c.text }}>{chain}</b>. I know a bridge cannot be undone and money sent to a wrong address is lost.</span>
      </label>
    </div>
  )
}
