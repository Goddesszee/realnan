import { UnlockPrompt } from '../cards/UnlockPrompt'
import { useState, type ReactNode } from 'react'
import { Banknote, ChevronRight, Coins, Gift, Layers, Wallet } from 'lucide-react'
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
  /** Business only: the business wallet is missing or being made. Shown above the USDC and EURC rows. */
  walletAction?: { creating: boolean; error: string; onCreate: () => void }
  /** USDC the bank side (Proxim) still holds, with the way to move it to the person's own wallet. */
  heldAction?: { amount: string; onMove: () => void }
  /** The naira value of the bank balance, used when the naira account does not report its own figure. */
  nairaBalance?: number
  /** What each account holds in its own currency, when Proxim reports it. */
  amounts?: Record<string, number>
  /** The balance could not be read the last time, so figures shown may be missing money. */
  balanceFailed?: boolean
  /** The server's short reason for the failed read. */
  balanceError?: string
  /** Opens the sheet that turns held fiat into USDC in the person's wallet. */
  onConvert?: () => void
  /** Reads every balance again. */
  onRefresh?: () => void
  /** The personal wallet's other chains and rewards. The business account has neither, so it leaves them out. */
  other?: { networks: number; totalUsd: string }
  onOtherChains?: () => void
  onRewards?: () => void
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
        <span style={{ display: 'block', fontSize: 15, fontWeight: 500, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: C.t2, lineHeight: 1.3, marginTop: 1 }}>{sub}</span>
      </span>
      {right && <span style={{ flexShrink: 0, maxWidth: '45%', fontSize: 15, fontWeight: 500, ...NUM, ...ellipsis }}>{right}</span>}
      {onClick && <ChevronRight size={16} color={C.t3} style={{ flexShrink: 0 }} />}
    </>
  )
  return onClick ? <button onClick={onClick} className="nan-home-hit" style={{ ...style, cursor: 'pointer' }}>{body}</button> : <div style={style}>{body}</div>
}

const Heading = ({ C, children }: { C: NanTheme; children: ReactNode }) => (
  <h2 style={{ margin: '4px 2px 10px', fontSize: 14, fontWeight: 500, color: C.t2 }}>{children}</h2>
)

/** Accounts split into Fiat and Stablecoin, with each wallet as its own card. */
export function AccountsTabs({ C, hidden, isLoading, byCode, verified, onOpenAccount, stables, walletAction, heldAction, nairaBalance, amounts, balanceFailed, balanceError, onRefresh, onConvert, other, onOtherChains, onRewards }: Props) {
  const [tab, setTab] = useState<'fiat' | 'stable'>('fiat')
  // A currency counts as active when it has an account, or when money is held in it even without an account listed.
  const isHeld = (c: string) => !!byCode[c] || (amounts?.[c] ?? 0) > 0
  // Currencies with money in them come first, in their usual order after that.
  const held = [...BANK_CURRENCIES.filter(isHeld)].sort((x, y) => ((amounts?.[y] ?? 0) > 0 ? 1 : 0) - ((amounts?.[x] ?? 0) > 0 ? 1 : 0))
  const rest = BANK_CURRENCIES.filter(c => !isHeld(c))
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
        style={{ flex: 1, minHeight: 46, borderRadius: 23, border: 'none', fontFamily: F, fontSize: 15, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: on ? C.blue : C.surf2, color: on ? '#fff' : C.t2 }}>
        <Icon size={18} strokeWidth={2} /> {label}
      </button>
    )
  }

  return (
    <div style={{ fontFamily: F }}>
      <UnlockPrompt onUnlocked={() => onRefresh?.()} />
      {balanceFailed && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12, padding: '10px 14px', borderRadius: 14, background: C.surf, border: `1px solid ${C.bdr}`, fontSize: 13, color: C.red }}>
          <span>Your bank balances could not be read, so they may show as zero.{balanceError ? <span style={{ display: 'block', fontSize: 11.5, opacity: 0.8, marginTop: 2 }}>Reason: {balanceError.replace(/_/g, ' ')}</span> : null}</span>
          {onRefresh && <button onClick={onRefresh} className="nan-home-hit" style={{ border: 'none', background: 'none', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue, cursor: 'pointer', flexShrink: 0 }}>Retry</button>}
        </div>
      )}
      <div role="tablist" aria-label="Account type" style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
        {pill('fiat', 'Fiat', Banknote)}
        {pill('stable', 'Stablecoin', Coins)}
      </div>

      {tab === 'fiat' && (
        <>
          {held.length > 0 && <Heading C={C}>Active accounts</Heading>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
            {held.map(code => {
              const a = byCode[code] as Acct | undefined
              const bal = a?.balance ?? amounts?.[code] ?? (code === 'NGN' ? nairaBalance : undefined)
              return (
                <Row key={code} C={C} icon={flag(code)} title={`${code} · ${BANK_TITLES[code]}`} onClick={() => onOpenAccount(code)}
                  sub={a?.pending ? 'Being set up by the bank' : bal === undefined ? 'Account ready' : 'Account balance'}
                  right={bal === undefined ? undefined : mask(`${currencySymbol(code) || `${code} `}${fmt2(bal)}`)} />
              )
            })}
          </div>

          {onConvert && held.length > 0 && (
            <button onClick={onConvert} className="nan-home-hit" style={{ width: '100%', minHeight: 52, marginBottom: 20, borderRadius: 26, border: 'none', cursor: 'pointer', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600 }}>
              Convert to USDC in my wallet
            </button>
          )}

          <Heading C={C}>{held.length ? 'More currencies' : 'Supported currencies'}</Heading>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rest.map(code => {
              return (
                <Row key={code} C={C} icon={flag(code)} title={`${code} · ${BANK_TITLES[code]}`}
                  sub={code === 'NGN' ? 'Verify your BVN or NIN to open it' : verified ? 'Open this account' : 'Verify your identity to open it'}
                  onClick={() => onOpenAccount(code)}
                  right={<span style={{ fontSize: 14, fontWeight: 500, color: C.blue, whiteSpace: 'nowrap' }}>{code !== 'NGN' && verified ? 'Open' : 'Set up'}</span>} />
              )
            })}
          </div>
        </>
      )}

      {tab === 'stable' && (
        <>
          {walletAction && (
            <Row C={C} icon={disc(Wallet)} title={walletAction.creating ? 'Creating your wallet…' : 'Create your business wallet'}
              sub={walletAction.error || 'Holds your USDC and EURC. You approve with your PIN.'}
              onClick={walletAction.creating ? undefined : walletAction.onCreate}
              right={<span style={{ fontSize: 14, fontWeight: 500, color: C.blue }}>{walletAction.creating ? '' : 'Create'}</span>} />
          )}
          {heldAction && (
            <Row C={C} icon={disc(Banknote)} title={`$${heldAction.amount} held on the bank side`} sub="Move it to your wallet so you hold it" onClick={heldAction.onMove}
              right={<span style={{ fontSize: 14, fontWeight: 500, color: C.blue }}>Move</span>} />
          )}
          <Heading C={C}>Active wallets</Heading>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {stables.map(s => (
              <Row key={`${s.symbol}-${s.name}`} C={C} icon={<TokenLogo symbol={s.symbol} size={40} radius={20} />} title={s.symbol} sub={s.sub ?? `${s.name} · Arc network`}
                right={isLoading ? '…' : mask(`${s.prefix}${s.amount}`)} />
            ))}
            {other && onOtherChains && <Row C={C} icon={disc(Layers)} title="Other chains" sub={`${other.networks} ${other.networks === 1 ? 'network' : 'networks'}`} onClick={onOtherChains}
              right={isLoading ? '…' : mask(`$${other.totalUsd}`)} />}
            {onRewards && <Row C={C} icon={disc(Gift)} title="Rewards" sub="USDC" onClick={onRewards} right={<span style={{ fontSize: 14, fontWeight: 500, color: C.blue }}>View</span>} />}
          </div>
        </>
      )}
    </div>
  )
}
