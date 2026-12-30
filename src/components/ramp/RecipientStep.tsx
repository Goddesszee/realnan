/** Step 1 of a bank transfer: who gets the money. Account number, bank, then Next. Recent recipients sit underneath. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Check, ChevronRight, Loader2, Search, X } from 'lucide-react'
import { spaced, type BankRecentView } from '../../lib/bank-recents'
import { successRate, type Bank, type BankTally } from '../../lib/naira-ramp'
import { accountFromText } from '../../lib/bank-detect'
import { Btn, Card, field, label } from '../cards/ui'
import { useBankLogos } from '../../lib/bank-logos'
import { BankLogo } from './BankLogo'
import { BankRateMonitor } from './BankRateMonitor'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'

/** A phone number as wallet apps (OPay, PalmPay and others) use it as an account number: without its leading 0. '' when it is not a phone number. */
const phoneToAcct = (digits: string): string => (digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits.length === 13 && digits.startsWith('234') ? digits.slice(3) : '')

export type HolderState = 'idle' | 'checking' | 'ok' | 'manual' | 'bad'

interface Props {
  banks: Bank[]
  /** `phone` is true when the number typed was a phone number (the account number is then its last ten digits). */
  acct: string; setAcct: (v: string, phone?: boolean) => void
  bankCode: string; setBankCode: (v: string) => void
  holder: string | null; holderState: HolderState; holderError: string
  typedName: string; setTypedName: (v: string) => void
  canNext: boolean; onNext: () => void
  /** Drawn inside the amount page: no frame, no Next button, no success-rate link, and the recent people as small chips instead of a list. */
  inline?: boolean
  recents: BankRecentView[]; onPickRecent: (r: BankRecentView) => void
  /** Banks that know the account number (found from the number alone), and where the search is. */
  matches: Array<{ bank: Bank; name: string; risk?: 'caution' | 'high_risk' | 'blocked' }>; detectState: 'idle' | 'busy' | 'none' | 'many'; isPhone: boolean; rate: BankTally | null; onPickMatch: (m: { bank: Bank; name: string; risk?: 'caution' | 'high_risk' | 'blocked' }) => void
}

function BankPicker({ banks, onPick, onClose, logoOf }: { banks: Bank[]; onPick: (b: Bank) => void; onClose: () => void; logoOf: (b: Bank) => string | undefined }) {
  const [q, setQ] = useState('')
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return s ? banks.filter(b => b.name.toLowerCase().includes(s)) : banks }, [banks, q])
  return (
    <div role="dialog" aria-modal="true" aria-label="Select bank" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', background: 'var(--nan-bg, var(--nan-surface))', color: TEXT, borderRadius: '22px 22px 0 0', padding: '18px 18px 0', boxShadow: '0 -8px 30px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 18, fontWeight: 600 }}>Select bank</div>
          <button onClick={onClose} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: SURF2, color: T2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={17} /></button>
        </div>
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <Search size={16} color={T3} style={{ position: 'absolute', left: 14, top: 15 }} />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search bank" aria-label="Search bank" className="nan-fld" autoComplete="off"
            style={{ width: '100%', boxSizing: 'border-box', height: 46, padding: '0 14px 0 38px', borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15 }} />
        </div>
        <div style={{ overflowY: 'auto', flex: 1, margin: '0 -18px', padding: '0 18px max(22px, env(safe-area-inset-bottom))' }}>
          {banks.length === 0 && <div style={{ padding: 16, color: T3, fontSize: 14 }}>Loading banks…</div>}
          {banks.length > 0 && list.length === 0 && <div style={{ padding: 16, color: T3, fontSize: 14 }}>No bank matches that name.</div>}
          {list.length > 0 && (
            <div style={{ background: 'var(--nan-surface)', border: `1px solid ${BDR}`, borderRadius: 18, overflow: 'hidden' }}>
              {list.map((b, i) => (
                <button key={b.code} onClick={() => onPick(b)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 60, boxSizing: 'border-box', padding: '10px 16px', textAlign: 'left', border: 'none', borderTop: i ? `1px solid ${BDR}` : 'none', background: 'none', color: TEXT, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
                  <BankLogo name={b.name} src={logoOf(b)} size={38} />
                  <span style={{ flex: 1, minWidth: 0 }}>{b.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function RecipientStep(p: Props) {
  const [picker, setPicker] = useState(false)
  const [monitor, setMonitor] = useState(false)
  const [find, setFind] = useState('')
  const [searching, setSearching] = useState(false)
  const bank = p.banks.find(b => b.code === p.bankCode)
  const logoOf = useBankLogos()
  // An account number copied from a chat or a bank app is filled in when this screen opens or is returned to. Each copied number is used once,
  // so clearing the field is respected. Browsers that do not allow reading the clipboard simply skip this; pasting into the field still works.
  const acctRef = useRef(p.acct)
  const setAcctRef = useRef(p.setAcct)
  useEffect(() => { acctRef.current = p.acct; setAcctRef.current = p.setAcct })
  const lastClip = useRef('')
  const [pasteNote, setPasteNote] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  // A phone number typed or pasted is shown as typed; the account number behind it is its last ten digits.
  const [phone, setPhone] = useState('')
  const shownPhone = phone && phoneToAcct(phone) === p.acct ? phone : ''
  /** Fills in what was pasted: a phone number stays visible as a phone number. */
  const take = (text: string, n: string) => {
    const digits = text.replace(/\D/g, '')
    const isPh = !!phoneToAcct(digits) && phoneToAcct(digits) === n
    setPhone(isPh ? digits : '')
    lastClip.current = n
    p.setAcct(n, isPh)
  }
  /** The Paste button: reads the clipboard on a tap (the one way every phone allows) and fills in the account number found in it. */
  const pasteNow = async () => {
    setPasteNote('')
    try {
      const text = await navigator.clipboard.readText()
      const n = accountFromText(text, true)
      if (n) { take(text, n) } else setPasteNote('No account number found in what you copied.')
    } catch {
      // This browser does not let a page read the clipboard. Opening the keyboard instead: it offers the copied number above the keys, and holding the field offers Paste.
      inputRef.current?.focus()
      setPasteNote('Tap the number shown above your keyboard, or hold the field and tap Paste.')
    }
  }
  useEffect(() => {
    const read = async () => {
      if (acctRef.current || document.visibilityState !== 'visible' || !navigator.clipboard?.readText) return
      try {
        const n = accountFromText(await navigator.clipboard.readText())
        if (n && n !== lastClip.current) { lastClip.current = n; setAcctRef.current(n);  }
      } catch { /* not allowed, or nothing to read */ }
    }
    const run = () => { void read() }
    run()
    window.addEventListener('focus', run)
    document.addEventListener('visibilitychange', run)
    return () => { window.removeEventListener('focus', run); document.removeEventListener('visibilitychange', run) }
  }, [])
  const shown = useMemo(() => { const s = find.trim().toLowerCase(); return s ? p.recents.filter(r => r.name.toLowerCase().includes(s) || r.bankName.toLowerCase().includes(s) || r.account.includes(s)) : p.recents }, [find, p.recents])

  return (
    <div style={{ fontFamily: F }}>
      <Card style={p.inline ? { background: 'transparent', border: 'none', padding: 0, marginBottom: 0 } : undefined}>
        {!p.inline && <div style={label}>Recipient account</div>}
        <div style={p.inline ? { background: 'var(--nan-bg)', border: `1px solid ${BDR}`, borderRadius: 16, overflow: 'hidden', marginBottom: 10 } : undefined}>
        <div className="nan-bare-wrap" style={{ ...field, display: 'flex', alignItems: 'center', gap: 8, padding: '0 6px 0 14px', ...(p.inline ? { background: 'transparent', border: 'none', borderRadius: 0, marginBottom: 0 } : {}) }}>
          <input ref={inputRef} className="nan-bare-input" value={shownPhone || p.acct} onChange={e => {
            
            // A paste the page did not catch (a keyboard's clipboard strip, say) arrives here whole: read the number out of it, not just its first ten digits.
            const raw = e.target.value
            const digits = raw.replace(/\D/g, '')
            const ph = phoneToAcct(digits)
            if (ph) { setPhone(digits); p.setAcct(ph, true); return }
            setPhone('')
            p.setAcct(digits.length > 10 ? (accountFromText(raw, true) || digits.slice(0, 10)) : digits)
          }} inputMode="numeric" autoComplete="off" placeholder="Account number or phone number" aria-label="Account number or phone number"
            onPaste={e => { const text = e.clipboardData.getData('text'); const n = accountFromText(text, true); if (n) { e.preventDefault(); take(text, n) } }}
            style={{ flex: 1, minWidth: 0, height: 44, padding: 0, border: 'none', background: 'transparent', outline: 'none', color: TEXT, fontFamily: F, fontSize: 18, letterSpacing: p.acct ? '0.04em' : 0 }} />
          <button type="button" onClick={() => void pasteNow()} aria-label="Paste account number"
            style={{ flexShrink: 0, height: 32, padding: '0 14px', borderRadius: 16, border: 'none', background: 'var(--nan-blue-dim, rgba(18,89,245,0.12))', color: BLUE, fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>Paste</button>
        </div>
        {pasteNote && <div style={{ fontSize: 12.5, color: RED, margin: p.inline ? '0 14px 8px' : '-4px 0 10px' }}>{pasteNote}</div>}
        <button onClick={() => setPicker(true)} aria-label="Select bank"
          style={{ ...field, display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: bank ? TEXT : T3, cursor: 'pointer', textAlign: 'left', ...(p.inline ? { background: 'transparent', border: 'none', borderTop: `1px solid ${BDR}`, borderRadius: 0, marginBottom: 0, padding: '0 14px' } : {}) }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>{bank && <BankLogo name={bank.name} src={logoOf(bank)} size={28} />}<span>{bank ? bank.name : 'Select bank'}</span></span><ChevronRight size={18} color={T3} />
        </button>
        </div>

        {!bank && p.detectState === 'busy' && <div style={{ minHeight: 24, marginBottom: 10, fontSize: 14, color: T3, display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> {shownPhone ? 'Finding accounts linked to this number…' : 'Finding the bank…'}</div>}
        {!bank && p.detectState === 'none' && <div style={{ marginBottom: 10, fontSize: 13.5, color: T2 }}>{shownPhone ? 'No account found for this phone number.' : 'Bank not found. Select it above.'}</div>}
        {!bank && p.detectState === 'many' && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: T2, marginBottom: 6 }}>{shownPhone ? 'Choose the account.' : 'Choose the bank.'}</div>
            {p.matches.map(m => (
              <button key={m.bank.code} onClick={() => p.onPickMatch(m)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '10px 12px', marginBottom: 6, borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, fontFamily: F, cursor: 'pointer' }}>
                <BankLogo name={m.bank.name} src={logoOf(m.bank)} size={34} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name || m.bank.name}</span>
                  {m.name && <span style={{ display: 'block', fontSize: 12.5, color: T2, marginTop: 2 }}>{m.bank.name}</span>}
                  {m.risk && <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: m.risk === 'caution' ? '#B7791F' : '#D92D20', marginTop: 2 }}>{m.risk === 'caution' ? 'Check this account carefully' : 'Reported as risky. Do not send unless you know them.'}</span>}
                </span>
              </button>
            ))}
          </div>
        )}

        {p.holderState !== 'idle' && (
          <div style={{ minHeight: 24, marginBottom: 10, fontSize: 14, fontWeight: 600, color: p.holderState === 'bad' ? RED : GREEN, display: 'flex', alignItems: 'center', gap: 6 }}>
            {p.holderState === 'checking' && <span style={{ color: T3, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Checking account…</span>}
            {p.holderState === 'ok' && <><Check size={15} /> {p.holder}</>}
            {p.holderState === 'bad' && p.holderError}
          </div>
        )}
        {bank && p.rate && !p.inline && (() => {
          const r = successRate(p.rate)
          if (!r) return null
          const color = r.pct >= 95 ? GREEN : r.pct >= 85 ? '#F59E0B' : RED
          return <div style={{ marginBottom: 10, fontSize: 12.5, color: T2, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 4, background: color, flexShrink: 0 }} /><span><b style={{ color }}>{r.pct}%</b> {r.basis === 'transfers' ? `of recent transfers to ${bank.name} went through` : `${bank.name} is answering`}</span></div>
        })()}
        {p.holderState === 'manual' && (
          <input value={p.typedName} onChange={e => p.setTypedName(e.target.value)} placeholder="Account holder name" aria-label="Account holder name" style={field} />
        )}

        {!p.inline && <Btn onClick={p.onNext} disabled={!p.canNext}>Next</Btn>}
        {p.inline && !p.acct && p.recents.length > 0 && (() => {
          const r = p.recents[0]
          return (
            <button type="button" onClick={() => p.onPickRecent(r)} aria-label={`Last sent: ${r.name}, ${r.bankName}, account ending ${r.account.slice(-4)}. Use again`}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 14, border: `1px solid ${BDR}`, background: 'var(--nan-bg)', fontFamily: F, textAlign: 'left', cursor: 'pointer' }}>
              <BankLogo name={r.bankName} src={logoOf({ code: r.bankCode, name: r.bankName })} size={30} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: T3, marginTop: 1 }}>Last sent · {r.bankName} ••{r.account.slice(-4)}</span>
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: BLUE, flexShrink: 0 }}>Use</span>
            </button>
          )
        })()}
      </Card>

      {!p.inline && (<>

      <button onClick={() => setMonitor(true)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '10px 14px', marginBottom: 12, borderRadius: 18, border: `1px solid ${BDR}`, background: 'var(--nan-surface)', fontFamily: F, cursor: 'pointer' }}>
        <span style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--nan-blue-dim, rgba(18,89,245,0.12))', color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Activity size={19} /></span>
        <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: TEXT }}>Bank transfer success rate</span>
        <ChevronRight size={18} color={T3} />
      </button>

      <Card>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
          {searching ? (
            <input autoFocus value={find} onChange={e => setFind(e.target.value)} placeholder="Search recents" aria-label="Search recents" style={{ ...field, marginBottom: 0, flex: 1, minWidth: 0 }} />
          ) : (
            <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT, position: 'relative', paddingBottom: 8, display: 'inline-block' }}>Recents<span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, width: 28, height: 3, borderRadius: 2, background: BLUE }} /></span>
          )}
          <button onClick={() => { setSearching(s => !s); setFind('') }} aria-label={searching ? 'Close search' : 'Search recents'} style={{ border: 'none', background: 'none', color: BLUE, display: 'flex', padding: 8, marginTop: searching ? 0 : -8, cursor: 'pointer', flexShrink: 0 }}>{searching ? <X size={20} /> : <Search size={20} />}</button>
        </div>
        {shown.length === 0 && <div style={{ padding: '6px 0 10px', fontSize: 14, color: T3 }}>{p.recents.length === 0 ? 'People you send money to will show up here.' : 'Nobody matches that search.'}</div>}
        {shown.map((r, i) => (
          <button key={`${r.bankCode}-${r.account}`} onClick={() => p.onPickRecent(r)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '12px 0', border: 'none', borderTop: i ? `1px solid ${BDR}` : `1px solid ${BDR}`, background: 'none', fontFamily: F, cursor: 'pointer' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: TEXT, textTransform: 'capitalize', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name.toLowerCase()}</span>
              <span style={{ display: 'block', fontSize: 13, color: T2, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{spaced(r.account)} | {r.bankName}</span>
            </span>
            <BankLogo name={r.bankName} src={logoOf({ code: r.bankCode, name: r.bankName })} size={40} />
          </button>
        ))}
      </Card>

      </>)}

      {monitor && <BankRateMonitor banks={p.banks} onClose={() => setMonitor(false)} />}
      {picker && <BankPicker logoOf={logoOf} banks={p.banks} onClose={() => setPicker(false)} onPick={b => { p.setBankCode(b.code); setPicker(false) }} />}
    </div>
  )
}
