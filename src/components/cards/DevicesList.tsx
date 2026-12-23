/** The devices that can open this wallet's cards and accounts, with a way to remove one. */
import { useCallback, useEffect, useState } from 'react'
import { listDevices, removeDevice, type DeviceRow } from '../../lib/proxim-customer'
import { Err, F, T2, T3, TEXT, errText } from './ui'

export function DevicesList({ address }: { address: string }) {
  const [rows, setRows] = useState<DeviceRow[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const load = useCallback(() => { listDevices(address).then(r => { setRows(r); setError('') }).catch(e => setError(errText(e))) }, [address])
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t) }, [load])
  const remove = async (id: string) => {
    setBusy(id); setError('')
    try { await removeDevice(address, id); load() } catch (e) { setError(errText(e)) }
    setBusy('')
  }
  if (!rows) return error ? <Err text={error} /> : null
  return (
    <div style={{ fontFamily: F, marginTop: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, marginBottom: 6 }}>Your devices</div>
      {error && <Err text={error} />}
      {rows.map(d => (
        <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '9px 0', borderTop: '1px solid var(--nan-bdr)' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.label}{d.current ? ' (this device)' : ''}</div>
            <div style={{ fontSize: 12, color: T3 }}>Added {new Date(d.at).toLocaleDateString()}</div>
          </div>
          {rows.length > 1 && !d.current && (
            <button onClick={() => void remove(d.id)} disabled={busy === d.id} style={{ border: 'none', background: 'transparent', color: T2, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{busy === d.id ? 'Removing…' : 'Remove'}</button>
          )}
        </div>
      ))}
    </div>
  )
}
