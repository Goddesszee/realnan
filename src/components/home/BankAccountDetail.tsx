import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { FlagBadge } from '../ui/FlagBadge'
import { toast } from 'sonner'
import { NairaToUsdc } from '../ramp/NairaToUsdc'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BankSetup } from '../cards/BankSetup'
import { BANK_TITLES, displayCode } from '../../hooks/useProximAccounts'
import { useFxRates } from '../../lib/display-currency'
import { F, MONO, NUM } from './shared'
import { AccountFeatures } from './AccountFeatures'
import { ReceiveFeeNote, receiveFeeApplies, receiveFeeToast } from './ReceiveFeeNote'

const COPY_ROWS = new Set(['Account number', 'Routing number', 'Sort code', 'IBAN', 'SWIFT / BIC'])

/** The live market rate for this currency against the dollar, with the time it was fetched. Nothing is shown for USD or while the rate loads. */
export function RateLine({ C, code }: { C: NanTheme; code: string }) {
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

interface Props { C: NanTheme; code: string; /** Show only the account number and its details (the naira page draws its own rate and one-time transfer around it). */ accountOnly?: boolean; acct?: Acct; unavailable?: boolean; onChanged: () => void; /** The person's wallet. With it, the naira page offers the one-time transfer that pays out as USDC. */ address?: string; /** What the account holds, when Proxim reports it, so a held balance shows even before the account details are ready. */ held?: number }

/** One currency account on its own page: every deposit detail with a copy button, or the steps to open it. */
export function BankAccountDetail({ C, code, acct, onChanged, address, held, accountOnly }: Props) {
  /** NGN2 is the global naira account of a fully verified person: shown and priced as naira. */
  const cur = displayCode(code)
  const [copied, setCopied] = useState('')
  /** True while a one-time naira transfer is open: nothing else on the naira page is shown beside it. */
  const [ordering, setOrdering] = useState(false)
  const hideRest = code === 'NGN' && !!address && ordering
  const copy = (v: string) => { void navigator.clipboard.writeText(v).then(() => { setCopied(v); setTimeout(() => setCopied(''), 1800); if (receiveFeeApplies(code)) toast.info(receiveFeeToast(cur)) }).catch(() => toast.error('Could not copy')) }

  return (
    <div style={{ fontFamily: F }}>
      {!accountOnly && <RateLine C={C} code={cur} />}
      {code === 'NGN' && address && !accountOnly && (
        <>
          <NairaToUsdc address={address} onActive={setOrdering} />
          {acct && !hideRest && <div style={{ fontSize: 13, fontWeight: 600, color: C.t2, margin: '18px 2px 8px' }}>Or use your naira account number (held as naira)</div>}
        </>
      )}
      {!hideRest && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: accountOnly ? 8 : 14 }}>
          <FlagBadge code={cur} size={accountOnly ? 34 : 48} />
          <span>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text }}>{BANK_TITLES[code] ?? code}</span>
            <span style={{ display: 'block', fontSize: 13, color: C.t2, ...NUM }}>
              {!acct && !(held ?? 0) ? 'Not opened yet' : acct?.pending ? 'Being set up by the bank' : (acct?.balance ?? held) === undefined ? 'Account ready' : `Balance ${cur} ${(acct?.balance ?? held ?? 0).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </span>
        </div>
      )}

      {acct && !hideRest && (
        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: accountOnly ? '2px 14px' : '4px 16px' }}>
          {(acct.pending || !accountOnly) && <div style={{ padding: accountOnly ? '8px 0 0' : '10px 0 2px', fontSize: 13, color: C.t2 }}>{acct.pending ? 'The bank is still reviewing your identity. Your account details will appear here as soon as it is active, and nobody should be sent them before then.' : `Send ${cur} to this account to add money.`}</div>}
          {acct.rows.map(([k, v], i) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: accountOnly ? '7px 0' : '12px 0', borderTop: i ? `1px solid ${C.bdr}` : 'none', fontSize: 14 }}>
              <span style={{ color: C.t2, flexShrink: 0 }}>{k}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, color: C.text, fontWeight: 600, fontFamily: COPY_ROWS.has(k) ? MONO : F, textAlign: 'right', wordBreak: 'break-all' }}>
                {v}
                <button onClick={() => copy(v)} aria-label={`Copy ${k}`} style={{ width: accountOnly ? 30 : 34, height: accountOnly ? 30 : 34, minHeight: 0, borderRadius: 17, border: 'none', background: C.surf2, padding: 0, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                  {copied === v ? <Check size={15} /> : <Copy size={15} />}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {acct && !acct.pending && !hideRest && <ReceiveFeeNote C={C} code={code} />}

      {acct && !acct.pending && !hideRest && (
        <button onClick={() => copy(acct.rows.map(([k, v]) => `${k}: ${v}`).join('\n'))} aria-label="Copy formatted bank details"
          style={{ width: '100%', height: accountOnly ? 46 : 52, marginTop: accountOnly ? 10 : 14, borderRadius: 26, border: 'none', background: C.blue, color: '#fff', fontSize: 15, fontWeight: 600, fontFamily: F, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Copy size={16} /> Copy formatted bank details
        </button>
      )}

      {!acct && !hideRest && <AccountFeatures C={C} code={cur} />}
      {!acct && !hideRest && <BankSetup code={code} onChanged={onChanged} />}
    </div>
  )
}
