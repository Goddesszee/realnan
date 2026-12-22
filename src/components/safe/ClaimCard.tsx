import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Wallet } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { readClaimable } from '../../lib/escrow'
import { useEscrow } from '../../hooks/useEscrow'
import { Spin } from './kit'

/** Payments the escrow has credited to this wallet. Shown only when something is waiting, and only on escrow contracts that have a claim step. */
export function ClaimCard({ C, address, onClaimed }: { C: NanTheme; address?: string; onClaimed?: () => void }) {
  const { busy, error, clearError, claim } = useEscrow()
  const [waiting, setWaiting] = useState<bigint | null>(null)
  const [other, setOther] = useState(false)
  const [to, setTo] = useState('')

  const load = useCallback(async () => { setWaiting(address ? await readClaimable(address) : null) }, [address])
  useEffect(() => {
    const t = setTimeout(() => { void load() }, 0)
    const id = setInterval(() => { void load() }, 20_000)
    return () => { clearTimeout(t); clearInterval(id) }
  }, [load])

  if (!waiting || waiting <= 0n) return null
  const amount = (Number(waiting) / 1e6).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const go = async () => {
    clearError()
    const ok = await claim(other && to.trim() ? to.trim() : undefined)
    if (ok) { toast.success('Payment collected'); setOther(false); setTo(''); await load(); onClaimed?.() }
  }

  return (
    <section aria-label="Payments ready to collect" style={{ ...cardBox(C), padding: 20, marginBottom: 14 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Wallet size={22} /></span>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: C.text, fontFamily: F }}>${amount} ready to collect</h2>
          <p style={{ margin: '2px 0 0', fontSize: 13.5, color: C.t2, fontFamily: F }}>Confirmed sales are credited to you. Collect them to your wallet.</p>
        </div>
      </div>
      {other && (
        <input value={to} onChange={e => setTo(e.target.value)} placeholder="Wallet address to send it to (0x...)" aria-label="Wallet address"
          style={{ width: '100%', boxSizing: 'border-box', marginTop: 14, height: 46, padding: '0 14px', borderRadius: 12, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 14 }} />
      )}
      {error && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: C.red, fontFamily: F }}>{error}</div>}
      <button onClick={() => void go()} disabled={busy || (other && !to.trim())} className="nan-home-hit"
        style={{ width: '100%', marginTop: 14, height: 50, borderRadius: 14, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy || (other && !to.trim()) ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {busy ? <><Spin /> Collecting…</> : other ? 'Send to this address' : 'Collect to my wallet'}
      </button>
      <button onClick={() => setOther(o => !o)} disabled={busy} style={{ width: '100%', marginTop: 8, height: 40, border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        {other ? 'Use my own wallet instead' : 'Send to another address'}
      </button>
    </section>
  )
}
