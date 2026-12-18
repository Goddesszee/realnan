import { useState } from 'react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { AccountsSheet } from './AccountsSheet'
import { F } from './shared'

/** Asks for the name shown in the Home greeting. Replaced by the NAN name once one is claimed. */
export function AddNameSheet({ C, onClose }: { C: NanTheme; onClose: () => void }) {
  const { setProfile, profile, auth } = useAppStore()
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const name = value.trim().slice(0, 40)

  const save = async () => {
    if (!name || saving) return
    setSaving(true)
    setProfile({ displayName: name })
    try {
      const token = auth?.sessionToken
      if (token) {
        await fetch('/api/account/profile', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({ displayName: name, bio: profile.bio }),
        })
      }
    } catch { /* the name is already saved on this device */ }
    setSaving(false)
    toast.success('Name saved')
    onClose()
  }

  return (
    <AccountsSheet C={C} title="What should we call you?" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); void save() }} style={{ fontFamily: F, paddingBottom: 8 }}>
        <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.5, color: C.t2 }}>
          This is the name you will see on Home. When you claim a NAN name, that name is shown instead.
        </p>
        <input
          autoFocus
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder="Your name"
          aria-label="Your name"
          maxLength={40}
          autoComplete="given-name"
          style={{ width: '100%', boxSizing: 'border-box', height: 48, padding: '0 14px', borderRadius: 12, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 16, outline: 'none' }}
        />
        <button
          type="submit"
          disabled={!name || saving}
          style={{ marginTop: 12, width: '100%', height: 48, borderRadius: 24, border: 'none', fontFamily: F, fontSize: 15, fontWeight: 600, background: name ? C.blue : C.surf2, color: name ? '#fff' : C.t3, cursor: name ? 'pointer' : 'not-allowed' }}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
    </AccountsSheet>
  )
}
