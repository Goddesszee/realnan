import { useState } from 'react'
import { Check, Copy, KeyRound, Landmark, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BankSetup } from '../cards/BankSetup'
import { BANK_TITLES } from '../../hooks/useProximAccounts'
import { currencyFlag } from '../../lib/display-currency'
import { F, MONO, NUM } from './shared'

const COPY_ROWS = new Set(['Account number', 'Routing number', 'Sort code', 'IBAN', 'SWIFT / BIC'])

interface Props { C: NanTheme; code: string; acct?: Acct; unavailable?: boolean; onChanged: () => void }

/** One currency account on its own page: every deposit detail with a copy button, or the steps to open it. */
export function BankAccountDetail({ C, code, acct, unavailable, onChanged }: Props) {
  const [copied, setCopied] = useState('')
  const copy = (v: string) => { void navigator.clipboard.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(''), 1800) }).catch(() => toast.error('Could not copy')) }

  return (
    <div style={{ fontFamily: F }}>
      {(acct || unavailable) && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <span style={{ width: 48, height: 48, borderRadius: 24, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26 }}>{currencyFlag(code)}</span>
          <span>
            <span style={{ display: 'block', fontSize: 17, fontWeight: 700, color: C.text }}>{code} · {BANK_TITLES[code]}</span>
            <span style={{ display: 'block', fontSize: 13, color: C.t2, ...NUM }}>
              {acct ? (acct.balance === undefined ? 'Account ready' : `Balance ${code} ${acct.balance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`) : unavailable ? 'Not available yet' : 'Not set up'}
            </span>
          </span>
        </div>
      )}

      {acct && (
        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '4px 16px' }}>
          <div style={{ padding: '10px 0 2px', fontSize: 13, color: C.t2 }}>Send {code} to this account to add money.</div>
          {acct.rows.map(([k, v], i) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: i ? `1px solid ${C.bdr}` : 'none', fontSize: 14 }}>
              <span style={{ color: C.t2, flexShrink: 0 }}>{k}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, color: C.text, fontWeight: 600, fontFamily: COPY_ROWS.has(k) ? MONO : F, textAlign: 'right', wordBreak: 'break-all' }}>
                {v}
                {COPY_ROWS.has(k) && (
                  <button onClick={() => copy(v)} aria-label={`Copy ${k}`} style={{ border: 'none', background: 'none', padding: 4, color: C.blue, display: 'flex', cursor: 'pointer' }}>
                    {copied === v ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {!acct && unavailable && (
        <div style={{ padding: 16, borderRadius: 18, background: C.surf, border: `1px solid ${C.bdr}`, fontSize: 14, lineHeight: 1.5, color: C.t2 }}>
          Your identity is verified, but the bank partner has not opened a {code} account for you yet. It will show up here once it is ready.
        </div>
      )}

      {!acct && !unavailable && (<>
        {/* Same look as the Cards page: a quiet header, round icon discs, light text */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <span style={{ width: 46, height: 46, borderRadius: 23, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 25 }}>{currencyFlag(code)}</span>
          <span>
            <span style={{ display: 'block', fontSize: 17, fontWeight: 700, color: C.text }}>{code} · {BANK_TITLES[code]}</span>
            <span style={{ display: 'block', fontSize: 13, color: C.t2 }}>Not set up yet</span>
          </span>
        </div>

        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, padding: '6px 16px', marginBottom: 14 }}>
          {(code === 'NGN'
            ? [[KeyRound, 'Create your payments PIN', 'Six digits only you know'], [ShieldCheck, 'Verify with your BVN or NIN', 'A code is sent to your WhatsApp'], [Landmark, 'Get your account number', 'Ready to receive naira']]
            : [[KeyRound, 'Create your payments PIN', 'Six digits only you know'], [ShieldCheck, 'Verify your identity', 'A few quick steps with your ID'], [Landmark, 'Get your account details', 'They appear here once approved']]
          ).map(([Icon, t, d], i) => {
            const I = Icon as typeof KeyRound
            return (
              <div key={String(t)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
                <span style={{ width: 38, height: 38, borderRadius: 19, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.blue, flexShrink: 0 }}><I size={18} /></span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>{String(t)}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: C.t2 }}>{String(d)}</span>
                </span>
              </div>
            )
          })}
        </div>

        <BankSetup code={code} onChanged={onChanged} />
      </>)}
    </div>
  )
}
