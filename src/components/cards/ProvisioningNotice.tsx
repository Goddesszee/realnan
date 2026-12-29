/**
 * Shown when the bank could not issue some account numbers yet. The bank was asked once and is not asked again by itself: this says so, and offers a
 * "Check again" button that works 30 minutes after the last ask.
 */
import { useEffect, useState } from 'react'
import { callCustomer } from '../../lib/proxim-customer'
import { Btn, Err, F, T2, TEXT, errText } from './ui'

export interface Provisioning { currencies: string[]; nextAt: number }

const minutesLeft = (nextAt: number, now: number) => Math.max(0, Math.ceil((nextAt - now) / 60_000))

export function ProvisioningNotice({ address, provisioning, action, onChecked }: { address: string; provisioning: Provisioning; /** The server step that asks the bank once more. */ action: 'african-accounts-retry' | 'naira-account'; onChecked: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id) }, [])
  const left = minutesLeft(provisioning.nextAt, now)
  const names = provisioning.currencies.join(', ')
  const check = async () => {
    setBusy(true); setError('')
    try { await callCustomer(address, action) } catch (e) { setError(errText(e)) }
    setBusy(false); onChecked()
  }
  return (
    <div style={{ background: 'var(--nan-surface2)', borderRadius: 14, padding: '12px 14px', marginBottom: 12, fontFamily: F }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: TEXT, marginBottom: 4 }}>Your {names} account {provisioning.currencies.length > 1 ? 'numbers are' : 'number is'} not ready yet</div>
      <div style={{ fontSize: 13.5, color: T2, lineHeight: 1.45, marginBottom: 10 }}>
        The bank is still setting {provisioning.currencies.length > 1 ? 'them' : 'it'} up. We will not keep asking it. {left > 0 ? `You can check again in about ${left} minute${left === 1 ? '' : 's'}.` : 'You can check again now.'}
      </div>
      {error && <Err text={error} />}
      <Btn onClick={() => void check()} disabled={busy || left > 0}>{busy ? 'Checking…' : left > 0 ? `Check again in ${left} min` : 'Check again'}</Btn>
    </div>
  )
}
