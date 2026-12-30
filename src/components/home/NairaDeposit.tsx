/**
 * NairaDeposit: adding naira, on one page. Two clearly named ways, picked with a switch at the top:
 *  1. Add naira, receive USDC: pay a one-time bank transfer in naira and USDC lands in the wallet.
 *  2. Hold naira, spend naira: the person's own naira account number. Money sent to it stays as naira and is spent as naira.
 * Both stay mounted while the switch moves, so a transfer that is open is never lost.
 */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { useFxRates } from '../../lib/display-currency'
import { RoundBack } from '../ui/RoundBack'
import { TokenLogo } from '../ui/TokenLogo'
import { NgFlag } from '../ramp/NgFlag'
import { NairaToUsdc } from '../ramp/NairaToUsdc'
import { BankAccountDetail } from './BankAccountDetail'
import { F, NUM } from './shared'

type Way = 'usdc' | 'naira'

const WAYS: Array<{ id: Way; tab: string; line: string; title: string; sub: string }> = [
  { id: 'usdc', tab: 'Receive USDC', line: 'Naira in, USDC out', title: 'Add naira, receive USDC', sub: 'Pay in naira with a one-time bank transfer. The dollars land in your wallet as USDC.' },
  { id: 'naira', tab: 'Hold naira', line: 'Naira in, naira kept', title: 'Hold naira, spend naira', sub: 'Your own naira account number. Money sent to it stays as naira, and you spend it as naira.' },
]

/** The mark for each way: the USDC logo, or the Nigerian flag. */
const mark = (id: Way, size: number) => (id === 'usdc' ? <TokenLogo symbol="USDC" size={size} /> : <NgFlag size={size} />)

/** The page content, without a frame, so it sits inside any page. */
export function NairaDeposit({ C, address, acct, held, onChanged }: { C: NanTheme; address: string; acct?: Acct; held?: number; onChanged: () => void }) {
  const [way, setWay] = useState<Way>('usdc')
  const [ordering, setOrdering] = useState(false)
  const { rates, updatedAt } = useFxRates()
  const rate = rates?.NGN
  const cur = WAYS.find(w => w.id === way) ?? WAYS[0]
  const soft = C.isDark ? C.surf : '#F5F6F8'

  return (
    <div style={{ fontFamily: F }}>
      {rate && (
        <div role="status" aria-label="Live naira rate" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 14px', marginBottom: 10, borderRadius: 14, background: soft, border: `1px solid ${C.bdr}` }}>
          <span style={{ fontSize: 13, color: C.t2 }}>Live rate</span>
          <span style={{ fontSize: 14.5, fontWeight: 600, color: C.text, ...NUM }}>$1 = ₦{rate.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          {updatedAt && <span style={{ fontSize: 12, color: C.t3, ...NUM }}>{updatedAt.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })}</span>}
        </div>
      )}

      {/* The two ways, side by side. Hidden while a transfer is open so nothing pulls the person away from it. */}
      {!ordering && (
        <div role="tablist" aria-label="How to add naira" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          {WAYS.map(w => {
            const on = w.id === way
            return (
              <button key={w.id} role="tab" aria-selected={on} onClick={() => setWay(w.id)} className="nan-home-hit"
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', minHeight: 0, borderRadius: 16, textAlign: 'left', cursor: 'pointer', fontFamily: F, color: C.text, border: `1.5px solid ${on ? C.blue : 'transparent'}`, background: on ? 'var(--nan-blue-dim)' : soft }}>
                <span aria-hidden style={{ display: 'flex', flexShrink: 0 }}>{mark(w.id, 30)}</span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{w.tab}</span>
                  <span style={{ display: 'block', fontSize: 11.5, color: C.t2, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{w.line}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}

      {!ordering && (
        <div style={{ margin: '0 2px 10px' }}>
          <div style={{ fontSize: 16.5, fontWeight: 600, letterSpacing: '-0.015em', color: C.text }}>{cur.title}</div>
          <div style={{ fontSize: 13, lineHeight: 1.4, color: C.t2, marginTop: 2 }}>{cur.sub}</div>
        </div>
      )}

      <div style={{ display: way === 'usdc' ? 'block' : 'none' }}>
        <NairaToUsdc address={address} onActive={setOrdering} />
      </div>
      <div style={{ display: way === 'naira' && !ordering ? 'block' : 'none' }}>
        <BankAccountDetail C={C} code="NGN" acct={acct} onChanged={onChanged} address={address} held={held} accountOnly />
      </div>
    </div>
  )
}

/** The same content as a full page over Home, above the bottom bar, with a back button. */
export function NairaDepositPage({ C, address, acct, held, onChanged, onClose }: { C: NanTheme; address: string; acct?: Acct; held?: number; onChanged: () => void; onClose: () => void }) {
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Add naira"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: C.bg, color: C.text, fontFamily: F, display: 'flex', justifyContent: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <div style={{ width: '100%', maxWidth: 520, height: '100%', overflowY: 'auto', scrollbarWidth: 'none', boxSizing: 'border-box', padding: '0 16px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 56 }}>
          <RoundBack onClick={onClose} />
          <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>Add naira</div>
        </div>
        <NairaDeposit C={C} address={address} acct={acct} held={held} onChanged={onChanged} />
      </div>
    </div>,
    document.body,
  )
}
