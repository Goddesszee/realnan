import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react'
import { FlagBadge } from '../ui/FlagBadge'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BankSetup } from '../cards/BankSetup'
import { BANK_CURRENCIES, BANK_TITLES, displayCode } from '../../hooks/useProximAccounts'
import { accountCurrencyOpen } from '../../lib/account-currencies'
import { F, MONO, NUM } from './shared'
import { ReceiveFeeNote, receiveFeeApplies, receiveFeeToast } from './ReceiveFeeNote'

interface Props { C: NanTheme; byCode: Record<string, Acct>; open?: string; /** Called after an account is created so the list can refresh. */ onChanged: () => void; /** Identity check for the global accounts is approved. */ verified?: boolean; /** When set, tapping a currency opens its own card instead of expanding in the list. */ onOpen?: (code: string) => void; /** Only these currencies, in this order. Without it every currency shows. */ codes?: readonly string[] }

const COPY_ROWS = new Set(['Account number', 'Routing number', 'Sort code', 'IBAN', 'SWIFT / BIC'])

/** All bank account currencies, each with its balance and, when tapped, its bank details. Missing ones offer a set-up. */
export function BankAccountsList({ C, byCode, open, onChanged, verified, onOpen, codes }: Props) {
  const [expanded, setExpanded] = useState(open ?? '')
  const [copied, setCopied] = useState('')
  const copy = (v: string, code: string) => { void navigator.clipboard.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(""), 1800); if (receiveFeeApplies(code)) toast.info(receiveFeeToast(displayCode(code))) }).catch(() => toast.error("Could not copy")) }

  // A page of its own (tapping opens the account): the accounts you have as two soft cards, then the others to open.
  if (onOpen) {
    const openIt = onOpen
    const all = codes ?? BANK_CURRENCIES
    const mine = all.filter(c => byCode[c])
    const others = all.filter(c => !byCode[c])
    const name = (c: string) => (BANK_TITLES[c] ?? c).replace(/\s*\(([^)]*)\)/, ' · $1')
    return (
      <section aria-label="International accounts" style={{ fontFamily: F, color: C.text }}>
        {mine.length > 0 && (
          <>
            <div style={{ fontSize: 16, fontWeight: 700, margin: '4px 0 12px' }}>Your accounts</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              {mine.map(c => (
                <button key={c} type="button" onClick={() => openIt(c)} aria-label={`${displayCode(c)} account details`}
                  style={{ minWidth: 0, textAlign: 'left', padding: '18px 18px 16px', borderRadius: 28, border: 'none', background: C.isDark ? C.surf2 : '#EDF4FF', fontFamily: F, color: C.text, cursor: 'pointer', display: 'flex', flexDirection: 'column' }}>
                  <FlagBadge code={displayCode(c)} size={58} />
                  <span style={{ marginTop: 'clamp(14px, 3dvh, 26px)', fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }}>{displayCode(c)}</span>
                  <span style={{ marginTop: 2, fontSize: 15, color: C.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name(c)}</span>
                  <span style={{ marginTop: 10, fontSize: 16, fontWeight: 700, color: '#2563EB' }}>View details ›</span>
                </button>
              ))}
            </div>
          </>
        )}
        {others.length > 0 && (
          <>
            <div style={{ fontSize: 16, fontWeight: 700, margin: mine.length ? '26px 0 6px' : '4px 0 6px' }}>{mine.length ? 'Open another' : 'Open an account'}</div>
            {others.map(c => {
              const paused = c === 'NGN2' && !accountCurrencyOpen('NGN')
              return (
                <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 72, borderBottom: `1px solid ${C.bdr}` }}>
                  <FlagBadge code={displayCode(c)} size={42} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 18, fontWeight: 700 }}>{displayCode(c)}</span>
                    <span style={{ display: 'block', fontSize: 15, color: C.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{paused ? 'Temporarily unavailable' : name(c)}</span>
                  </span>
                  <button type="button" disabled={paused} onClick={() => openIt(c)} aria-label={`${paused ? 'Paused' : verified || c === 'NGN' ? 'Open' : 'Verify'} ${displayCode(c)} account`}
                    style={{ minWidth: 76, height: 46, padding: '0 18px', borderRadius: 23, border: 'none', background: paused ? C.surf2 : C.isDark ? C.surf2 : '#EDF4FF', color: paused ? C.t3 : '#2563EB', fontFamily: F, fontSize: 16, fontWeight: 700, cursor: paused ? 'default' : 'pointer' }}>
                    {paused ? 'Paused' : verified || c === 'NGN' ? 'Open' : 'Verify'}
                  </button>
                </div>
              )
            })}
          </>
        )}
      </section>
    )
  }

  return (
    <section aria-label="Bank accounts" style={{ fontFamily: F }}>
      {(codes ?? BANK_CURRENCIES).map((code, i) => {
        const a = byCode[code]
        const isOpen = expanded === code
        // The global naira account is paused for now (src/lib/account-currencies.ts): say so instead of offering it.
        const paused = !a && code === 'NGN2' && !accountCurrencyOpen('NGN')
        return (
          <div key={code} style={{ border: `1px solid ${C.bdr}`, borderRadius: 18, marginTop: i ? 8 : 0, overflow: 'hidden' }}>
            <button onClick={() => setExpanded(isOpen ? '' : code)} className="nan-home-hit"
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', minHeight: 72, boxSizing: 'border-box', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text }}>
              <FlagBadge code={displayCode(code)} size={46} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{displayCode(code)} · {BANK_TITLES[code]}</span>
                <span style={{ display: 'block', fontSize: 13, color: C.t2, ...NUM }}>{a ? (a.pending ? 'Being set up by the bank' : a.balance === undefined ? 'Account ready' : `${displayCode(code)} ${a.balance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`) : paused ? 'Temporarily unavailable' : code === 'NGN' ? 'Not set up' : verified ? 'Open this account' : 'Verify to get this account'}</span>
              </span>
              {isOpen ? <ChevronDown size={18} color={C.t3} /> : a ? <ChevronRight size={18} color={C.t3} /> : <span style={{ fontSize: 13, fontWeight: 600, color: paused ? C.t3 : C.blue }}>{paused ? 'Paused' : code === 'NGN' ? 'Set up' : verified ? 'Open' : 'Verify'}</span>}
            </button>
            {isOpen && !a && (
              <div style={{ padding: '0 16px 6px' }}><BankSetup code={code} onChanged={onChanged} /></div>
            )}
            {isOpen && a && (
              <div style={{ padding: '0 16px 14px 68px' }}>
                {a.rows.map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', fontSize: 13 }}>
                    <span style={{ color: C.t2 }}>{k}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text, fontFamily: COPY_ROWS.has(k) ? MONO : F, fontWeight: 600, minWidth: 0, wordBreak: 'break-all', textAlign: 'right' }}>
                      {v}
                      {COPY_ROWS.has(k) && <button onClick={() => copy(v, code)} aria-label={`Copy ${k}`} style={{ border: 'none', background: 'none', padding: 2, color: C.blue, display: 'flex', cursor: 'pointer' }}>{copied === v ? <Check size={14} /> : <Copy size={14} />}</button>}
                    </span>
                  </div>
                ))}
                <ReceiveFeeNote C={C} code={code} />
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
