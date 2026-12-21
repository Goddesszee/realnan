import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BankSetup } from '../cards/BankSetup'
import { BANK_CURRENCIES, BANK_TITLES } from '../../hooks/useProximAccounts'
import { currencyFlag } from '../../lib/display-currency'
import { F, MONO, NUM } from './shared'

interface Props { C: NanTheme; byCode: Record<string, Acct>; open?: string; /** Called after an account is created so the list can refresh. */ onChanged: () => void; /** Identity check for the global accounts is approved. */ verified?: boolean; /** Add money: show only the account number, with the other bank codes one tap away. */ compact?: boolean; /** When set, tapping a currency opens its own page instead of expanding in the list. */ onOpen?: (code: string) => void }

const COPY_ROWS = new Set(['Account number', 'Routing number', 'Sort code', 'IBAN', 'SWIFT / BIC'])

/** All bank account currencies, each with its balance and, when tapped, its bank details. Missing ones offer a set-up. */
export function BankAccountsList({ C, byCode, open, onChanged, verified, compact, onOpen }: Props) {
  const [expanded, setExpanded] = useState(open ?? '')
  const [copied, setCopied] = useState('')
  const [more, setMore] = useState('')
  const copy = (v: string) => { void navigator.clipboard.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(""), 1800) }).catch(() => toast.error("Could not copy")) }

  return (
    <section aria-label="Bank accounts" style={{ fontFamily: F }}>
      {BANK_CURRENCIES.map((code, i) => {
        const a = byCode[code]
        // A global account Proxim has not issued, even though the person is verified, is not something they can set up.
        const unavailable = !a && code !== 'NGN' && !!verified
        const isOpen = (!onOpen || (!!compact && !!a)) && expanded === code && (!!a || !unavailable)
        return (
          <div key={code} style={{ borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
            <button onClick={() => (unavailable ? undefined : onOpen && (!compact || !a) ? onOpen(code) : setExpanded(isOpen ? '' : code))} className="nan-home-hit"
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 68, boxSizing: 'border-box', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text }}>
              <span style={{ width: 40, height: 40, borderRadius: 20, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>{currencyFlag(code)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{code} · {BANK_TITLES[code]}</span>
                <span style={{ display: 'block', fontSize: 13, color: C.t2, ...NUM }}>{a ? (a.balance === undefined ? 'Account ready' : `${code} ${a.balance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`) : unavailable ? 'Not available yet' : code === 'NGN' ? 'Not set up' : 'Verify to get this account'}</span>
              </span>
              {unavailable ? null : isOpen ? <ChevronDown size={18} color={C.t3} /> : a || onOpen ? <ChevronRight size={18} color={C.t3} /> : <span style={{ fontSize: 13, fontWeight: 600, color: C.blue }}>{code === 'NGN' ? 'Set up' : 'Verify'}</span>}
            </button>
            {isOpen && !a && (
              <div style={{ padding: '0 16px 6px' }}><BankSetup code={code} onChanged={onChanged} /></div>
            )}
            {isOpen && a && compact && (() => {
              const num = a.rows.find(r => r[0] === 'Account number') ?? a.rows.find(r => r[0] === 'IBAN')
              const rest = a.rows.filter(r => r !== num)
              return (
                <div style={{ padding: '0 16px 16px 68px' }}>
                  {num && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 14px', borderRadius: 14, background: C.surf2 }}>
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 12, color: C.t2 }}>{num[0]}</span>
                        <span style={{ display: 'block', fontSize: 20, fontWeight: 700, letterSpacing: '0.02em', color: C.text, fontFamily: MONO, overflowWrap: 'anywhere' }}>{num[1]}</span>
                      </span>
                      <button onClick={() => copy(num[1])} aria-label={`Copy ${num[0]}`} style={{ border: 'none', background: 'none', padding: 6, color: C.blue, display: 'flex', cursor: 'pointer', flexShrink: 0 }}>{copied === num[1] ? <Check size={20} /> : <Copy size={20} />}</button>
                    </div>
                  )}
                  {rest.length > 0 && (
                    <button onClick={() => setMore(more === code ? '' : code)} className="nan-home-hit" style={{ marginTop: 8, padding: '6px 0', border: 'none', background: 'none', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue }}>{more === code ? 'Hide other details' : 'Other bank details'}</button>
                  )}
                  {more === code && rest.map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', fontSize: 13 }}>
                      <span style={{ color: C.t2 }}>{k}</span>
                      <span style={{ color: C.text, fontWeight: 600, textAlign: 'right', wordBreak: 'break-all', fontFamily: COPY_ROWS.has(k) ? MONO : F }}>{v}</span>
                    </div>
                  ))}
                </div>
              )
            })()}
            {isOpen && a && !compact && (
              <div style={{ padding: '0 16px 14px 68px' }}>
                {a.rows.map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', fontSize: 13 }}>
                    <span style={{ color: C.t2 }}>{k}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.text, fontFamily: COPY_ROWS.has(k) ? MONO : F, fontWeight: 600, minWidth: 0, wordBreak: 'break-all', textAlign: 'right' }}>
                      {v}
                      {COPY_ROWS.has(k) && <button onClick={() => copy(v)} aria-label={`Copy ${k}`} style={{ border: 'none', background: 'none', padding: 2, color: C.blue, display: 'flex', cursor: 'pointer' }}>{copied === v ? <Check size={14} /> : <Copy size={14} />}</button>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
