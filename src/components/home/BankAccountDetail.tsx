import { useState } from 'react'
import { Check, Copy, KeyRound, Landmark, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { NairaToUsdc } from '../ramp/NairaToUsdc'
import { NairaCheck } from './NairaCheck'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BankSetup } from '../cards/BankSetup'
import { BANK_TITLES } from '../../hooks/useProximAccounts'
import { currencyFlag, useFxRates } from '../../lib/display-currency'
import { F, MONO, NUM } from './shared'

const COPY_ROWS = new Set(['Account number', 'Routing number', 'Sort code', 'IBAN', 'SWIFT / BIC'])

/** The live market rate for this currency against the dollar, with the time it was fetched. Nothing is shown for USD or while the rate loads. */
function RateLine({ C, code }: { C: NanTheme; code: string }) {
  const { rates, updatedAt } = useFxRates()
  const r = rates?.[code]
  if (code === 'USD' || !r) return null
  const digits = r >= 100 ? 2 : 4
  return (
    <div role="status" aria-label={`Live ${code} rate`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, padding: '10px 14px', marginBottom: 14, fontSize: 13.5 }}>
      <span style={{ color: C.t2 }}>Live rate</span>
      <span style={{ color: C.text, fontWeight: 600, ...NUM }}>$1 = {code} {r.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: digits })}</span>
      {updatedAt && <span style={{ color: C.t3, fontSize: 12 }}>{updatedAt.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}</span>}
    </div>
  )
}

interface Props { C: NanTheme; code: string; acct?: Acct; unavailable?: boolean; onChanged: () => void; /** The person's wallet. With it, the naira page offers the one-time transfer that pays out as USDC. */ address?: string; /** What the account holds, when Proxim reports it, so a held balance shows even before the account details are ready. */ held?: number }

/** One currency account on its own page: every deposit detail with a copy button, or the steps to open it. */
export function BankAccountDetail({ C, code, acct, unavailable, onChanged, address, held }: Props) {
  const [copied, setCopied] = useState('')
  /** True while a one-time naira transfer is open: nothing else on the naira page is shown beside it. */
  const [ordering, setOrdering] = useState(false)
  const hideRest = code === 'NGN' && !!address && ordering
  const copy = (v: string) => { void navigator.clipboard.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(''), 1800) }).catch(() => toast.error('Could not copy')) }

  return (
    <div style={{ fontFamily: F }}>
      <RateLine C={C} code={code} />
      {code === 'NGN' && address && (
        <>
          <NairaToUsdc address={address} onActive={setOrdering} />
          {acct && !hideRest && <div style={{ fontSize: 13, fontWeight: 600, color: C.t2, margin: '18px 2px 8px' }}>Or use your naira account number (held as naira)</div>}
          {!hideRest && <NairaCheck address={address} />}
        </>
      )}
      {(acct || (held ?? 0) > 0) && !hideRest && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <span aria-hidden style={{ width: 44, height: 44, borderRadius: 22, background: C.surf2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}>{currencyFlag(code)}</span>
          <span>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text }}>{BANK_TITLES[code] ?? code}</span>
            <span style={{ display: 'block', fontSize: 13, color: C.t2, ...NUM }}>
              {acct?.pending ? 'Being set up by the bank' : (acct?.balance ?? held) === undefined ? 'Account ready' : `Balance ${code} ${(acct?.balance ?? held ?? 0).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </span>
        </div>
      )}

      {acct && !hideRest && (
        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '4px 16px' }}>
          <div style={{ padding: '10px 0 2px', fontSize: 13, color: C.t2 }}>{acct.pending ? 'This account is not ready to receive money yet.' : `Send ${code} to this account to add money.`}</div>
          {acct.rows.map(([k, v], i) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: i ? `1px solid ${C.bdr}` : 'none', fontSize: 14 }}>
              <span style={{ color: C.t2, flexShrink: 0 }}>{k}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, color: C.text, fontWeight: 600, fontFamily: COPY_ROWS.has(k) ? MONO : F, textAlign: 'right', wordBreak: 'break-all' }}>
                {v}
                <button onClick={() => copy(v)} aria-label={`Copy ${k}`} style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: C.surf2, padding: 0, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                  {copied === v ? <Check size={15} /> : <Copy size={15} />}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {acct && !hideRest && (
        <button onClick={() => copy(acct.rows.map(([k, v]) => `${k}: ${v}`).join('\n'))} aria-label="Copy formatted bank details"
          style={{ width: '100%', height: 52, marginTop: 14, borderRadius: 26, border: 'none', background: C.blue, color: '#fff', fontSize: 15, fontWeight: 700, fontFamily: F, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Copy size={16} /> Copy formatted bank details
        </button>
      )}

      {!acct && !hideRest && (<>
        {/* The page title above already names the account, so the steps start straight away */}
        {!unavailable && <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, padding: '6px 16px', marginBottom: 14 }}>
          {(code === 'NGN'
            ? [[KeyRound, 'Create your payments PIN', 'Four digits only you know'], [ShieldCheck, 'Verify with your BVN or NIN', 'A code is sent to your WhatsApp'], [Landmark, 'Get your account number', 'Ready to receive naira']]
            : [[KeyRound, 'Create your payments PIN', 'Four digits only you know'], [ShieldCheck, 'Verify your identity', 'A few quick steps with your ID'], [Landmark, 'Get your account details', 'They appear here once approved']]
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
        </div>}

        <BankSetup code={code} onChanged={onChanged} />
      </>)}
    </div>
  )
}
