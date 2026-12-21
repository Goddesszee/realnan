import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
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
        {/* A welcome card, the steps, then the first step itself */}
        <div style={{ borderRadius: 24, padding: '20px 18px', marginBottom: 14, color: '#fff', background: 'linear-gradient(135deg, #1677FF 0%, #0B4FD6 100%)', boxShadow: '0 10px 28px rgba(22,119,255,0.28)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ width: 58, height: 58, borderRadius: 29, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, flexShrink: 0, boxShadow: '0 4px 14px rgba(0,0,0,0.18)' }}>{currencyFlag(code)}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.8, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{BANK_TITLES[code]} account</div>
              <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>Get your {code} account number</div>
            </div>
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5, opacity: 0.92, marginTop: 12 }}>
            {code === 'NGN' ? 'Receive naira straight into NAN with your own bank account number.' : `Receive ${code} with your own local bank details.`}
          </div>
        </div>

        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, padding: '14px 16px', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.t3, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>How it works</div>
          {(code === 'NGN'
            ? [['Create your payments PIN', 'Six digits, only you know it'], ['Verify with your BVN or NIN', 'We send a code to your WhatsApp'], ['Get your account number', 'Ready to receive money']]
            : [['Create your payments PIN', 'Six digits, only you know it'], ['Verify your identity', 'A few quick steps with your ID'], ['Get your account details', 'Once approved, they appear here']]
          ).map(([t, d], i, all) => (
            <div key={t} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <span style={{ width: 26, height: 26, borderRadius: 13, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800 }}>{i + 1}</span>
                {i < all.length - 1 && <span style={{ width: 2, height: 22, background: C.bdr, margin: '3px 0' }} />}
              </div>
              <div style={{ paddingBottom: i < all.length - 1 ? 8 : 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: C.text }}>{t}</div>
                <div style={{ fontSize: 12.5, color: C.t2, marginTop: 1 }}>{d}</div>
              </div>
            </div>
          ))}
        </div>

        <BankSetup code={code} onChanged={onChanged} />
      </>)}
    </div>
  )
}
