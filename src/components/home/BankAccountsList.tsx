import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BankSetup } from '../cards/BankSetup'
import { BANK_CURRENCIES, BANK_TITLES, displayCode } from '../../hooks/useProximAccounts'
import { accountCurrencyOpen } from '../../lib/account-currencies'
import { currencyFlag } from '../../lib/display-currency'
import { F, MONO, NUM } from './shared'
import { Flag } from '../ui/Flag'
import { ReceiveFeeNote, receiveFeeApplies, receiveFeeToast } from './ReceiveFeeNote'

interface Props { C: NanTheme; byCode: Record<string, Acct>; open?: string; /** Called after an account is created so the list can refresh. */ onChanged: () => void; /** Identity check for the global accounts is approved. */ verified?: boolean; /** When set, tapping a currency opens its own card instead of expanding in the list. */ onOpen?: (code: string) => void; /** Only these currencies, in this order. Without it every currency shows. */ codes?: readonly string[] }

const COPY_ROWS = new Set(['Account number', 'Routing number', 'Sort code', 'IBAN', 'SWIFT / BIC'])

/** All bank account currencies, each with its balance and, when tapped, its bank details. Missing ones offer a set-up. */
export function BankAccountsList({ C, byCode, open, onChanged, verified, onOpen, codes }: Props) {
  const [expanded, setExpanded] = useState(open ?? '')
  const [copied, setCopied] = useState('')
  const copy = (v: string, code: string) => { void navigator.clipboard.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(""), 1800); if (receiveFeeApplies(code)) toast.info(receiveFeeToast(displayCode(code))) }).catch(() => toast.error("Could not copy")) }

  return (
    <section aria-label="Bank accounts" style={{ fontFamily: F }}>
      {(codes ?? BANK_CURRENCIES).map((code, i) => {
        const a = byCode[code]
        const isOpen = !onOpen && expanded === code
        // The global naira account is paused for now (src/lib/account-currencies.ts): say so instead of offering it.
        const paused = !a && code === 'NGN2' && !accountCurrencyOpen('NGN')
        return (
          <div key={code} style={{ borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
            <button onClick={() => (onOpen ? onOpen(code) : setExpanded(isOpen ? '' : code))} className="nan-home-hit"
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 68, boxSizing: 'border-box', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text }}>
              <span style={{ width: 40, height: 40, borderRadius: 20, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}><Flag>{currencyFlag(displayCode(code))}</Flag></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, lineHeight: 1.3 }}>{displayCode(code)} · {BANK_TITLES[code]}</span>
                <span style={{ display: 'block', fontSize: 13, color: C.t2, ...NUM }}>{a ? (a.pending ? 'Being set up by the bank' : a.balance === undefined ? 'Account ready' : `${displayCode(code)} ${a.balance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`) : paused ? 'Temporarily unavailable' : code === 'NGN' ? 'Not set up' : verified ? 'Open this account' : 'Verify to get this account'}</span>
              </span>
              {isOpen ? <ChevronDown size={18} color={C.t3} /> : a || onOpen ? <ChevronRight size={18} color={C.t3} /> : <span style={{ fontSize: 13, fontWeight: 600, color: paused ? C.t3 : C.blue }}>{paused ? 'Paused' : code === 'NGN' ? 'Set up' : verified ? 'Open' : 'Verify'}</span>}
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
