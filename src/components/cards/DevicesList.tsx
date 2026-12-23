/** The devices that can open this wallet's cards and accounts, with a way to remove one. */
import { useCallback, useEffect, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { listDevices, removeDevice, type DeviceRow } from '../../lib/proxim-customer'
import { Err, F, T3, TEXT, errText } from './ui'
import { Group, SectionTitle, Skeleton } from './CardParts'

export function DevicesList({ address }: { address: string }) {
  const [rows, setRows] = useState<DeviceRow[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const load = useCallback(() => { listDevices(address).then(r => { setRows(r); setError('') }).catch(e => { setRows(prev => prev ?? []); setError(errText(e)) }) }, [address])
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t) }, [load])
  const remove = async (d: DeviceRow) => {
    if (!window.confirm(`Remove ${d.label}? It will need to be unlocked again to open your cards.`)) return
    setBusy(d.id); setError('')
    try { await removeDevice(address, d.id); load() } catch (e) { setError(errText(e)) }
    setBusy('')
  }
  return (
    <div style={{ fontFamily: F, paddingBottom: 8 }}>
      <SectionTitle>Your devices</SectionTitle>
      {error && <Err text={error} />}
      {rows === null ? (
        <Group>{[0, 1].map(i => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' }}><Skeleton w={38} h={38} r={19} /><div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}><Skeleton w="50%" h={13} /><Skeleton w="30%" h={11} /></div></div>)}</Group>
      ) : rows.length === 0 ? (
        !error && <div style={{ padding: '20px 16px', borderRadius: 22, background: 'var(--nan-surface)', textAlign: 'center', fontSize: 13.5, color: T3 }}>No devices to show yet.</div>
      ) : (
        <Group>
          {rows.map((d, i) => {
            const Icon = /iphone|android|phone|mobile|ipad|tablet/i.test(d.label) ? Smartphone : Monitor
            return (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', borderBottom: i === rows.length - 1 ? 'none' : '1px solid var(--nan-bdr)' }}>
                <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: 'rgba(11,79,224,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={1.9} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 500, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.label}</div>
                  <div style={{ fontSize: 12.5, color: T3, marginTop: 1 }}>{d.current ? <span style={{ color: 'var(--nan-blue)', fontWeight: 500 }}>This device</span> : 'Other device'} · Added {new Date(d.at).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
                </div>
                {rows.length > 1 && !d.current && (
                  <button onClick={() => void remove(d)} disabled={busy === d.id} style={{ border: 'none', background: 'transparent', color: '#DC4652', fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: 'pointer', flexShrink: 0 }}>{busy === d.id ? 'Removing…' : 'Remove'}</button>
                )}
              </div>
            )
          })}
        </Group>
      )}
    </div>
  )
}
