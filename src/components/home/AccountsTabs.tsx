import { useState, type ReactNode } from 'react'
import { Banknote, ChevronRight, Coins, Gift, Layers } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Acct } from '../cards/accounts-model'
import { BANK_CURRENCIES, BANK_TITLES } from '../../hooks/useProximAccounts'
import { TokenLogo } from '../ui/TokenLogo'
import { currencyFlag } from '../../lib/display-currency'
import { F, NUM, currencySymbol, ellipsis } from './shared'

export interface StableRow { symbol: string; name: string; amount: string; prefix: string; /** Replaces the default "<name> · Arc network" line. */ sub?: string }

interface Props {
  C: NanTheme
  hidden: boolean
  isLoading: boolean
  byCode: Record<string, Acct>
  verified: boolean
  /** Opens one currency account on its own page. */
  onOpenAccount: (code: string) => void
  stables: StableRow[]
  /** Everything the person holds (wallets and bank balance) in the display currency. */
  unified: { symbol: string; amount: string; note?: string; /** What the total is made of, as label and amount. */ parts?: Array<[string, string]> }
  /** The naira value of the bank balance, used when the naira account does not report its own figure. */
  nairaBalance?: number
  /** What each account holds in its own currency, when Proxim reports it. */
  amounts?: Record<string, number>
  /** The bank balance could not be read the last time, so the total may be missing it. */
  bankFailed?: boolean
  /** Reads every balance again. */
  onRefresh?: () => void
  other: { networks: number; totalUsd: string }
  onOtherChains: () => void
  onRewards: () => void
}

const fmt2 = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function Row({ C, icon, title, sub, right, onClick, dim }: { C: NanTheme; icon: ReactNode; title: string; sub: string; right?: ReactNode; onClick?: () => void; dim?: boolean }) {
  const style = {
    width: '100%', boxSizing: 'border-box', minHeight: 68, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12,
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, textAlign: 'left', fontFamily: F, color: C.text, opacity: dim ? 0.7 : 1,
  } as const
  const body = (
    <>
      {icon}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 700, lineHeight: 1.3, ...ellipsis }}>{title}</span>
        <span style={{ display: 'block', fontSize: 13, color: C.t2, lineHeight: 1.3, ...ellipsis }}>{sub}</span>
      </span>
      {right && <span style={{ flexShrink: 0, maxWidth: '50%', fontSize: 16, fontWeight: 600, ...NUM, ...ellipsis }}>{right}</span>}
      {onClick && <ChevronRight size={16} color={C.t3} style={{ flexShrink: 0 }} />}
    </>
  )
  return onClick ? <button onClick={onClick} className="nan-home-hit" style={{ ...style, cursor: 'pointer' }}>{body}</button> : <div style={style}>{body}</div>
}

const Heading = ({ C, children }: { C: NanTheme; children: ReactNode }) => (
  <h2 style={{ margin: '4px 2px 10px', fontSize: 15, fontWeight: 600, color: C.t2 }}>{children}</h2>
)

/** Accounts split into Fiat and Stablecoin, with each wallet as its own card. */
export function AccountsTabs({ C, hidden, isLoading, byCode, verified, onOpenAccount, stables, unified, nairaBalance, amounts, bankFailed, onRefresh, other, onOtherChains, onRewards }: Props) {
  const [tab, setTab] = useState<'fiat' | 'stable'>('fiat')
  const held = BANK_CURRENCIES.filter(c => byCode[c])
  const rest = BANK_CURRENCIES.filter(c => !byCode[c])
  const mask = (v: string) => (hidden ? '••••' : v)

  const flag = (code: string) => (
    <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>{currencyFlag(code)}</span>
  )
  const disc = (Icon: typeof Layers) => (
    <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={2} /></span>
  )

  const pill = (id: 'fiat' | 'stable', label: string, Icon: typeof Banknote) => {
    const on = tab === id
    return (
      <button key={id} role="tab" aria-selected={on} onClick={() => setTab(id)} className="nan-home-hit"
        style={{ flex: 1, minHeight: 46, borderRadius: 23, border: 'none', fontFamily: F, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: on ? C.blue : C.surf2, color: on ? '#fff' : C.t2 }}>
        <Icon size={18} strokeWidth={2} /> {label}
      </button>
    )
  }

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, padding: '16px 18px', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, color: C.t2 }}>Unified balance</span>
          {onRefresh && <button onClick={onRefresh} aria-label="Refresh balances" className="nan-home-hit" style={{ border: 'none', background: 'none', padding: '4px 0 4px 12px', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue, cursor: 'pointer' }}>Refresh</button>}
        </div>
        <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.2, color: C.text, ...NUM }}>{isLoading ? '…' : mask(`${unified.symbol}${unified.amount}`)}</div>
        {unified.note && <div style={{ fontSize: 13, color: C.t2, marginTop: 2, ...NUM }}>{isLoading ? '' : mask(unified.note)}</div>}
        {unified.parts && !isLoading && (
          <div style={{ marginTop: 10, borderTop: `1px solid ${C.bdr}` }}>
            {unified.parts.map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 14, color: C.t2 }}>
                <span>{k}</span><span style={{ color: C.text, fontWeight: 600, ...NUM }}>{mask(v)}</span>
              </div>
            ))}
          </div>
        )}
        <div style={{ fontSize: 12, color: bankFailed ? C.red : C.t3, marginTop: 6 }}>{bankFailed ? 'Your bank balance could not be read, so it is not in this total. Tap Refresh to try again.' : 'Your wallets and bank balance together.'}</div>
      </div>
      <div role="tablist" aria-label="Account type" style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
        {pill('fiat', 'Fiat', Banknote)}
        {pill('stable', 'Stablecoin', Coins)}
      </div>

      {tab === 'fiat' && (
        <>
          {held.length > 0 && <Heading C={C}>Active accounts</Heading>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
            {held.map(code => {
              const a = byCode[code]
              const bal = a.balance ?? amounts?.[code] ?? (code === 'NGN' ? nairaBalance : undefined)
              return (
                <Row key={code} C={C} icon={flag(code)} title={`${code} · ${BANK_TITLES[code]}`} onClick={() => onOpenAccount(code)}
                  sub={a.pending ? 'Being set up by the bank' : bal === undefined ? 'Account ready' : 'Account balance'}
                  right={bal === undefined ? undefined : mask(`${currencySymbol(code) || `${code} `}${fmt2(bal)}`)} />
              )
            })}
          </div>

          <Heading C={C}>{held.length ? 'More currencies' : 'Supported currencies'}</Heading>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rest.map(code => {
              return (
                <Row key={code} C={C} icon={flag(code)} title={`${code} · ${BANK_TITLES[code]}`}
                  sub={code === 'NGN' ? 'Verify your BVN or NIN to open it' : verified ? 'Open this account' : 'Verify your identity to open it'}
                  onClick={() => onOpenAccount(code)}
                  right={<span style={{ fontSize: 14, color: C.blue }}>{code !== 'NGN' && verified ? 'Open' : 'Set up'}</span>} />
              )
            })}
          </div>
        </>
      )}

      {tab === 'stable' && (
        <>
          <Heading C={C}>Active wallets</Heading>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {stables.map(s => (
              <Row key={`${s.symbol}-${s.name}`} C={C} icon={<TokenLogo symbol={s.symbol} size={40} radius={20} />} title={s.symbol} sub={s.sub ?? `${s.name} · Arc network`}
                right={isLoading ? '…' : mask(`${s.prefix}${s.amount}`)} />
            ))}
            <Row C={C} icon={disc(Layers)} title="Other chains" sub={`${other.networks} ${other.networks === 1 ? 'network' : 'networks'}`} onClick={onOtherChains}
              right={isLoading ? '…' : mask(`$${other.totalUsd}`)} />
            <Row C={C} icon={disc(Gift)} title="Rewards" sub="USDC" onClick={onRewards} right={<span style={{ fontSize: 14, color: C.blue }}>View</span>} />
          </div>
        </>
      )}
    </div>
  )
}
