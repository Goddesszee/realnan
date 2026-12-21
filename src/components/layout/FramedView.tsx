import type { ReactNode } from 'react'
import { PageShell } from '../ui/PageShell'
import { useGoBack } from '../../hooks/useGoBack'

/** Views that get the blue page header from the shell. noBack marks the main tabs. */
export const FRAMED_VIEWS: Record<string, { title: string; noBack?: boolean }> = {
  profile: { title: 'Me', noBack: true },
  wallet: { title: 'Wallet' },
  send: { title: 'Send money' },
  'send-abroad': { title: 'Send abroad' },
  verify: { title: 'Verify your identity' },
  'deposit-crypto': { title: 'Deposit crypto' },
  'withdraw-crypto': { title: 'Send to network' },
  receive: { title: 'Receive' },
  trade: { title: 'Trade' },
  bridge: { title: 'Bridge' },
  swap: { title: 'Swap' },
  settings: { title: 'Settings' },
  help: { title: 'Help' },
  activity: { title: 'Activity' },
  notifications: { title: 'Notifications' },
  contacts: { title: 'Contacts' },
  faucet: { title: 'Test USDC' },
  support: { title: 'Support' },
  faq: { title: 'FAQ' },
  about: { title: 'About NAN' },
  feedback: { title: 'Feedback' },
  suggestions: { title: 'Suggestions' },
  search: { title: 'Search' },
  favorites: { title: 'Favorites' },
  exports: { title: 'Exports' },
  'nan-name': { title: 'NAN name' },
  referral: { title: 'Refer and earn' },
  dashboard: { title: 'Dashboard' },
  onramp: { title: 'Add money' },
  terms: { title: 'Terms' },
  privacy: { title: 'Privacy' },
}

export function FramedView({ view, children }: { view: string; children: ReactNode }) {
  const goBack = useGoBack(view)
  const f = FRAMED_VIEWS[view]
  if (!f) return <>{children}</>
  return <PageShell title={f.title} noBack={f.noBack} onBack={goBack} hideInnerTitle>{children}</PageShell>
}
