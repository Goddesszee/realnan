/** Step 1 of a bank transfer: who gets the money. Account number, bank, then Next. Recent recipients sit underneath. */
import { useMemo, useState } from 'react'
import { Check, ChevronRight, Loader2, Search, X } from 'lucide-react'
import { spaced, type BankRecent } from '../../lib/bank-recents'
import type { Bank } from '../../lib/naira-ramp'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)', SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'

export type HolderState = 'idle' | 'checking' | 'ok' | 'manual' | 'bad'

interface Props {
  banks: Bank[]
  acct: string; setAcct: (v: string) => void
  bankCode: string; setBankCode: (v: string) => void
  holder: string | null; holderState: HolderState; holderError: string
  typedName: string; setTypedName: (v: string) => void
  canNext: boolean; onNext: () => void
  recents: BankRecent[]; onPickRecent: (r: BankRecent) => void
}

function BankPicker({ banks, onPick, onClose }: { banks: Bank[]; onPick: (b: Bank) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return s ? banks.filter(b => b.name.toLowerCase().includes(s)) : banks }, [banks, q])
  return (
    <div role="dialog" aria-modal="true" aria-label="Select bank" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1100, background: 'var(--nan-bg)', color: TEXT, fontFamily: F, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px' }}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, background: SURF2, border: `1px solid ${BDR}`, borderRadius: 14, padding: '0 12px' }}>
          <Search size={17} color={T3} />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search bank" aria-label="Search bank" style={{ flex: 1, minWidth: 0, height: 46, border: 'none', outline: 'none', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 15 }} />
        </div>
        <button onClick={onClose} aria-label="Close" style={{ width: 42, height: 42, borderRadius: 21, border: 'none', background: SURF2, color: T2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={18} /></button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 24px' }}>
        {banks.length === 0 && <div style={{ padding: 16, color: T3, fontSize: 14 }}>Loading banks…</div>}
        {banks.length > 0 && list.length === 0 && <div style={{ padding: 16, color: T3, fontSize: 14 }}>No bank matches that name.</div>}
        {list.map(b => (
          <button key={b.code} onClick={() => onPick(b)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '15px 4px', border: 'none', borderBottom: `1px solid ${BDR}`, background: 'none', color: TEXT, fontFamily: F, fontSize: 15, cursor: 'pointer' }}>{b.name}</button>
        ))}
      </div>
    </div>
  )
}

export function RecipientStep(p: Props) {
  const [picker, setPicker] = useState(false)
  const [find, setFind] = useState('')
  const [searching, setSearching] = useState(false)
  const bank = p.banks.find(b => b.code === p.bankCode)
  const shown = useMemo(() => { const s = find.trim().toLowerCase(); return s ? p.recents.filter(r => r.name.toLowerCase().includes(s) || r.bankName.toLowerCase().includes(s) || r.account.includes(s)) : p.recents }, [find, p.recents])

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 20, padding: '18px 18px 20px', marginBottom: 14 }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: TEXT, marginBottom: 14 }}>Recipient Account</div>
        <input value={p.acct} onChange={e => p.setAcct(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" placeholder="Enter 10 digits Account Number" aria-label="Account number"
          style={{ width: '100%', boxSizing: 'border-box', height: 52, border: 'none', borderBottom: `1px solid ${BDR}`, outline: 'none', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 18, letterSpacing: p.acct ? '0.04em' : 0 }} />
        <button onClick={() => setPicker(true)} aria-label="Select bank" style={{ width: '100%', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: 'none', borderBottom: `1px solid ${BDR}`, background: 'transparent', color: bank ? TEXT : T3, fontFamily: F, fontSize: 18, cursor: 'pointer', textAlign: 'left' }}>
          <span>{bank ? bank.name : 'Select Bank'}</span><ChevronRight size={20} color={T3} />
        </button>

        <div style={{ minHeight: 30, paddingTop: 10, fontSize: 14, fontWeight: 600, color: p.holderState === 'bad' ? RED : GREEN, display: 'flex', alignItems: 'center', gap: 6 }}>
          {p.holderState === 'checking' && <span style={{ color: T3, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Checking account…</span>}
          {p.holderState === 'ok' && <><Check size={15} /> {p.holder}</>}
          {p.holderState === 'bad' && p.holderError}
        </div>
        {p.holderState === 'manual' && (
          <input value={p.typedName} onChange={e => p.setTypedName(e.target.value)} placeholder="Account holder name" aria-label="Account holder name"
            style={{ width: '100%', boxSizing: 'border-box', height: 48, border: 'none', borderBottom: `1px solid ${BDR}`, outline: 'none', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 16, marginBottom: 6 }} />
        )}

        <button onClick={p.onNext} disabled={!p.canNext} style={{ width: '100%', height: 54, marginTop: 16, borderRadius: 27, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 700, opacity: p.canNext ? 1 : 0.4, cursor: p.canNext ? 'pointer' : 'not-allowed' }}>Next</button>
      </div>

      <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 20, padding: '4px 18px 6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${BDR}`, minHeight: 56 }}>
          {searching ? (
            <input autoFocus value={find} onChange={e => setFind(e.target.value)} placeholder="Search recents" aria-label="Search recents" style={{ flex: 1, height: 44, border: 'none', outline: 'none', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 16 }} />
          ) : (
            <span style={{ fontSize: 17, fontWeight: 700, color: BLUE, padding: '16px 0 14px', borderBottom: `3px solid ${BLUE}`, marginBottom: -1 }}>Recents</span>
          )}
          <button onClick={() => { setSearching(s => !s); setFind('') }} aria-label={searching ? 'Close search' : 'Search recents'} style={{ border: 'none', background: 'none', color: BLUE, display: 'flex', padding: 8, cursor: 'pointer' }}>{searching ? <X size={20} /> : <Search size={20} />}</button>
        </div>
        {shown.length === 0 && <div style={{ padding: '22px 0', fontSize: 14, color: T3 }}>{p.recents.length === 0 ? 'People you send money to will show up here.' : 'Nobody matches that search.'}</div>}
        {shown.map(r => (
          <button key={`${r.bankCode}-${r.account}`} onClick={() => p.onPickRecent(r)} style={{ width: '100%', display: 'block', textAlign: 'left', padding: '16px 0', border: 'none', borderBottom: `1px solid ${BDR}`, background: 'none', fontFamily: F, cursor: 'pointer' }}>
            <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <span style={{ display: 'block', fontSize: 14, color: T2, marginTop: 3 }}>{spaced(r.account)} | {r.bankName}</span>
          </button>
        ))}
      </div>

      {picker && <BankPicker banks={p.banks} onClose={() => setPicker(false)} onPick={b => { p.setBankCode(b.code); setPicker(false) }} />}
    </div>
  )
}
