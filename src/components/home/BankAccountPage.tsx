/**
 * BankAccountPage - one currency account as a full page: the balance, the bank details to pay into it (each with its own Copy),
 * what the receiving bank takes, and one button that copies every detail. An account that is not open yet shows the steps to open it.
 */
import { useState } from 'react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BANK_TITLES, displayCode } from '../../hooks/useProximAccounts'
import { FullPage, PageButton } from '../ui/FullPage'
import { BankAccountDetail, RateLine } from './BankAccountDetail'
import { ReceiveFeeNote, receiveFeeApplies, receiveFeeToast } from './ReceiveFeeNote'
import { currencySymbol } from './shared'
import { currencyFlag } from '../../lib/display-currency'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"
const MUTED = '#525C74'
const LINE = '#E3E8F4'

export function BankAccountPage({ C, code, acct, held, unavailable, onChanged, address, onClose }: {
  C: NanTheme; code: string; acct?: Acct; held?: number; unavailable?: boolean; onChanged: () => void; address?: string; onClose: () => void
}) {
  const cur = displayCode(code)
  const [copied, setCopied] = useState('')
  const title = `${currencyFlag(cur)} ${BANK_TITLES[code] ?? cur} account`
  const copy = (v: string) => {
    void navigator.clipboard.writeText(v).then(() => {
      setCopied(v); setTimeout(() => setCopied(''), 1800)
      if (receiveFeeApplies(code)) toast.info(receiveFeeToast(cur)); else toast.success('Copied')
    }).catch(() => toast.error('Could not copy'))
  }

  // Not open yet: the steps to open it.
  if (!acct) {
    return (
      <FullPage title={title} onBack={onClose} zIndex={1200}>
        <div style={{ paddingBottom: 24 }}><BankAccountDetail C={C} code={code} acct={acct} unavailable={unavailable} onChanged={onChanged} address={address} held={held} /></div>
      </FullPage>
    )
  }

  const balance = acct.balance ?? held ?? 0
  const sym = currencySymbol(cur) || `${cur} `
  const amount = `${sym}${balance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const how = acct.pending ? 'This account is not ready to receive money yet.' : cur === 'USD' ? 'Send USD by ACH or Fedwire to add money.' : `Send ${cur} to this account to add money.`

  return (
    <FullPage title={title} onBack={onClose} zIndex={1200}
      footer={acct.pending ? undefined : <PageButton onClick={() => copy(acct.rows.map(([k, v]) => `${k}: ${v}`).join('\n'))}>Copy bank details</PageButton>}>
      <div style={{ fontFamily: F, paddingBottom: 4, minWidth: 0 }}>
        <div style={{ fontSize: 14, color: MUTED }}>Balance</div>
        <div aria-label={`Balance ${amount}`} style={{ marginTop: 0, fontSize: 'min(46px, 6dvh)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{amount}</div>
        <div style={{ marginTop: 'clamp(4px, 1dvh, 10px)', marginBottom: 'clamp(2px, 0.8dvh, 8px)', fontSize: 14.5, lineHeight: 1.35, color: MUTED }}>{how}</div>
        <RateLine C={C} code={cur} />
        {acct.rows.map(([k, v]) => (
          <div key={k} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: 'clamp(4px, 0.9dvh, 8px) 0', borderBottom: `1px solid ${LINE}` }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, color: MUTED }}>{k}</div>
              <div style={{ marginTop: 0, fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>{v}</div>
            </div>
            <button type="button" onClick={() => copy(v)} aria-label={`Copy ${k}`} style={{ minWidth: 44, minHeight: 40, margin: '-4px 0 -4px 0', padding: '0 0 0 8px', border: 'none', background: 'none', color: '#2563EB', fontFamily: F, fontSize: 15.5, fontWeight: 700, cursor: 'pointer', textAlign: 'right' }}>
              {copied === v ? 'Copied' : 'Copy'}
            </button>
          </div>
        ))}
        {!acct.pending && <ReceiveFeeNote C={C} code={code} />}
      </div>
    </FullPage>
  )
}
