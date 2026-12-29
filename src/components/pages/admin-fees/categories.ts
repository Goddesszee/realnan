/**
 * The fees Nαn earns, each as its own line on the admin Fees page. One line is one kind of money in: a card fee is never added to an
 * account fee, a naira deposit is never added to a naira payout. `kinds` are the names the server counts them under.
 */
import { Globe, CreditCard, Landmark, ArrowDownToLine, ArrowUpFromLine, Repeat, Network, ReceiptText, ShoppingCart, type LucideIcon } from 'lucide-react'

export interface FeeCategory {
  id: string
  group: 'Cards' | 'Global accounts' | 'Naira' | 'International' | 'Buying and receiving' | 'Crypto'
  label: string
  /** One line saying what the person paid for. */
  what: string
  kinds: string[]
  /** The rate row on the server (`schedule`) that describes it. */
  scheduleId: string
  /** Where the money lands, so the admin knows where to withdraw it from. */
  lands: string
  icon: LucideIcon
  /** Shown only once something has been counted (an older combined line). */
  hideWhenEmpty?: boolean
}

export const FEE_CATEGORIES: FeeCategory[] = [
  { id: 'card', group: 'Cards', label: 'Card fees', what: 'Creating a card and every top-up (3%, at least $0.10, at most $50).', kinds: ['card'], scheduleId: 'card', lands: 'Fee wallet on Arc', icon: CreditCard },

  { id: 'acct_open', group: 'Global accounts', label: 'Account opening', what: 'The $1 paid once, before a global account is made.', kinds: ['acct_open'], scheduleId: 'acct', lands: 'Fee wallet on Arc (from the wallet) or the partner account', icon: Globe },
  { id: 'acct_monthly', group: 'Global accounts', label: 'Monthly account fees', what: 'Proxim\'s monthly price for the currency plus $0.50, charged on the 1st.', kinds: ['acct_monthly'], scheduleId: 'acct', lands: 'Partner account, or the fee wallet when paid ahead', icon: Repeat },
  { id: 'acct_old', group: 'Global accounts', label: 'Account fees counted before the split', what: 'Opening and monthly account fees, counted together before they had separate lines.', kinds: ['acct'], scheduleId: 'acct', lands: 'Partner account', icon: Globe, hideWhenEmpty: true },

  { id: 'naira_deposit', group: 'Naira', label: 'Naira deposits', what: 'Adding money with a bank transfer (0.6%, at most ₦15,000). An estimate: Proxim settles it.', kinds: ['naira_deposit'], scheduleId: 'naira_deposit', lands: 'Partner account (settled by Proxim)', icon: ArrowDownToLine },
  { id: 'naira_wallet', group: 'Naira', label: 'USDC to naira payouts (wallet)', what: 'Sending naira to a bank, paid in USDC from the wallet. An estimate: Proxim settles it. Includes deposits counted before they had their own line.', kinds: ['naira_markup'], scheduleId: 'naira_payout', lands: 'Partner account (settled by Proxim)', icon: ArrowUpFromLine },
  { id: 'naira_held', group: 'Naira', label: 'Naira account payouts (withdrawals)', what: 'Sending naira to a bank from the naira account or other held money. The fee is taken first, from the balance, then the payout is sent. The owner\'s own account pays none and is listed as No fee.', kinds: ['naira_first'], scheduleId: 'naira_payout', lands: 'Partner account', icon: Landmark },

  { id: 'intl', group: 'International', label: 'Payouts in other currencies', what: '3% on a payout to a bank abroad. Taken first, in USDC.', kinds: ['intl'], scheduleId: 'intl_payout', lands: 'Partner account', icon: Globe },
  { id: 'receive', group: 'International', label: 'Money received in other currencies', what: '3% of a deposit into a global account, taken when it completes.', kinds: ['receive'], scheduleId: 'receive', lands: 'Partner account', icon: ReceiptText },

  { id: 'buy', group: 'Buying and receiving', label: 'Buying USDC with card or bank', what: 'The fee owed after a purchase, paid in USDC.', kinds: ['buy'], scheduleId: 'buy', lands: 'Fee wallet on Arc', icon: ShoppingCart },

  { id: 'network', group: 'Crypto', label: 'Withdrawals to other networks', what: 'A fee on money sent out to another network through Proxim.', kinds: ['network'], scheduleId: 'network', lands: 'Partner account', icon: Network },
]

export const FEE_GROUPS: FeeCategory['group'][] = ['Cards', 'Global accounts', 'Naira', 'International', 'Buying and receiving', 'Crypto']

/** Every kind the server counts, for totals across all lines. */
export const ALL_KINDS = [...new Set(FEE_CATEGORIES.flatMap(c => c.kinds))]
