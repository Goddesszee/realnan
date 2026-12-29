/**
 * Held money: dollars the payment partner holds for you (a card withdrawal, a card refund, a bank deposit that was turned into USDC).
 * One place for it on Home for every kind of sign-in (wallet, passkey, Google, email). It shows what is held, lets this device be confirmed when it
 * is not yet, and moves the money to the wallet of the account that is open (business money only ever goes to the business wallet).
 */
import { Banknote } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { AccountKind } from '../../lib/proxim-customer'
import { getToken } from '../../lib/proxim-customer'
import { UnlockDevice } from '../cards/UnlockDevice'
import { HeldBalanceSheet } from './HeldBalanceSheet'
import { F } from './shared'

interface Props {
  C: NanTheme
  address: string
  kind: AccountKind
  /** Dollars held. Null until it has been read. */
  held: number | null
  failed: boolean
  /** Where it goes: the person's wallet, or the business wallet. Empty when a business has no wallet yet. */
  destination: string
  onReload: () => void
  /** Business with no wallet yet: a button to create it. */
  onCreateWallet?: () => void
  creatingWallet?: boolean
  onDone: () => void
}

const note = (C: NanTheme, text: string) => <div style={{ fontSize: 13.5, color: C.t2, lineHeight: 1.5, marginBottom: 12 }}>{text}</div>
const button = (C: NanTheme, label: string, onClick: () => void, disabled?: boolean) => (
  <button onClick={onClick} disabled={disabled} style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.6 : 1 }}>{label}</button>
)

export function HeldMoneySheet({ C, address, kind, held, failed, destination, onReload, onCreateWallet, creatingWallet, onDone }: Props) {
  const business = kind === 'business'
  const where = business ? 'business wallet' : 'wallet'
  if (!address) return note(C, 'Sign in to see your held money.')
  // A device that has not been confirmed yet cannot read the held balance: one tap confirms it (works for every sign-in).
  if (!getToken(address)) {
    return (
      <div style={{ fontFamily: F }}>
        {note(C, 'Confirm this device to see the money held for you.')}
        <UnlockDevice onDone={onReload} />
      </div>
    )
  }
  if (held === null && failed) {
    return <div style={{ fontFamily: F }}>{note(C, 'We could not read your held money just now.')}{button(C, 'Try again', onReload)}</div>
  }
  if (held === null) return note(C, 'Reading your held money…')
  if (held < 0.5) {
    return (
      <div style={{ fontFamily: F }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Banknote size={22} color={C.blue} />
          <div style={{ fontSize: 22, fontWeight: 600, color: C.text }}>${Math.max(0, held).toFixed(2)}</div>
        </div>
        {held >= 0.01
          ? note(C, `This is under $0.50, the smallest amount that can be moved by hand.${held >= 0.25 ? ` It moves to your ${where} by itself within a few minutes.` : ' It moves to your wallet once it reaches $0.25.'}`)
          : note(C, `Nothing is waiting here. Money from a card withdrawal, a refund or a bank deposit shows up here until it reaches your ${where}.${business ? ' Business money only ever goes to the business wallet.' : ''}`)}
      </div>
    )
  }
  if (!destination) {
    return (
      <div style={{ fontFamily: F }}>
        <div style={{ fontSize: 22, fontWeight: 600, color: C.text, marginBottom: 6 }}>${held.toFixed(2)}</div>
        {note(C, 'This is business money. It can only go to your business wallet, which is not set up yet. Create it, then move the money here.')}
        {onCreateWallet && button(C, creatingWallet ? 'Creating…' : 'Create business wallet', onCreateWallet, creatingWallet)}
      </div>
    )
  }
  return <HeldBalanceSheet C={C} address={address} kind={kind} held={held} destination={destination} onDone={onDone} />
}
