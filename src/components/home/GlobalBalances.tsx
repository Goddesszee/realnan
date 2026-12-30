import { ChevronRight, Clock } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { BANK_TITLES, displayCode } from '../../hooks/useProximAccounts'
import { currencyFlag } from '../../lib/display-currency'
import { Flag } from '../ui/Flag'
import { F, NUM, currencySymbol } from './shared'

export interface GlobalBalanceRow { code: string; amount: number; usd: number }
export interface GlobalBalancesProps {
  C: NanTheme
  /** What is held in each currency, in that currency, with its dollar value. Currencies holding nothing are left out. */
  rows: GlobalBalanceRow[]
  /** Money Proxim is converting to USDC right now, in dollars. */
  arrivingUsd: number
  /** A conversion waits for the person's answer to a compliance request. */
  actionNeeded?: boolean
  hidden?: boolean
  onOpen?: () => void
  money: (usd: number) => string
}

const fmt = (code: string, n: number) => `${currencySymbol(code) || `${code} `}${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The money held in other currencies at the bank side, each in its own currency with the dollar value beside it. Part of the Unified balance, not extra. */
export function GlobalBalances({ C, rows, arrivingUsd, actionNeeded, hidden, onOpen, money }: GlobalBalancesProps) {
  if (!rows.length && !(arrivingUsd >= 0.01)) return null
  const total = rows.reduce((n, r) => n + r.usd, 0)
  const mask = (s: string) => (hidden ? '••••' : s)
  return (
    <section aria-label="Held in other currencies" style={{ marginTop: 14, borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', fontFamily: F, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '14px 16px 6px' }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Held in other currencies</span>
        <span style={{ fontSize: 13, color: C.t2, ...NUM }}>{mask(money(total + Math.max(0, arrivingUsd)))}</span>
      </div>
      {rows.map(r => (
        <button key={r.code} onClick={onOpen} className="nan-home-hit" aria-label={`${r.code} ${fmt(r.code, r.amount)}`}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text, cursor: onOpen ? 'pointer' : 'default' }}>
          <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, background: C.isDark ? C.bg : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}><Flag>{currencyFlag(displayCode(r.code))}</Flag></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>{displayCode(r.code)}</span>
            <span style={{ display: 'block', fontSize: 12.5, color: C.t2 }}>{BANK_TITLES[r.code] ?? r.code}</span>
          </span>
          <span style={{ textAlign: 'right', ...NUM }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600 }}>{mask(fmt(r.code, r.amount))}</span>
            {r.code !== 'USD' && <span style={{ display: 'block', fontSize: 12.5, color: C.t2 }}>{mask(`≈ ${money(r.usd)}`)}</span>}
          </span>
          {onOpen && <ChevronRight size={16} color={C.t3} aria-hidden />}
        </button>
      ))}
      {arrivingUsd >= 0.01 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px' }}>
          <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, background: C.isDark ? C.bg : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Clock size={17} color={C.blue} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>Arriving</span>
            <span style={{ display: 'block', fontSize: 12.5, color: actionNeeded ? C.blue : C.t2 }}>{actionNeeded ? 'Needs your reply to a request in Accounts' : 'Being converted to USDC'}</span>
          </span>
          <span style={{ fontSize: 14.5, fontWeight: 600, color: C.text, ...NUM }}>{mask(money(arrivingUsd))}</span>
        </div>
      )}
      <div style={{ height: 8 }} />
    </section>
  )
}
