import type { ReactNode } from 'react'
import { PageShell } from '../ui/PageShell'
import { useGoBack } from '../../hooks/useGoBack'
import { NotificationsMenu } from '../pages/NotificationsPage'

/** Views that get the blue page header from the shell. noBack marks the main tabs. */
export const FRAMED_VIEWS: Record<string, { title: string; noBack?: boolean }> = {
  wallet: { title: 'Wallet' },
  send: { title: 'Send money' },
  'send-abroad': { title: 'Send abroad' },
  verify: { title: 'Verify your identity' },
  receive: { title: 'Receive' },
  settings: { title: 'Settings' },
  help: { title: 'Help' },
  activity: { title: 'Activity' },
  notifications: { title: 'Notifications' },
  contacts: { title: 'Contacts' },
  faucet: { title: 'Test USDC' },
  support: { title: 'Support' },
  faq: { title: 'FAQ' },
  about: { title: 'About Nαn' },
  feedback: { title: 'Feedback' },
  suggestions: { title: 'Suggestions' },
  search: { title: 'Search' },
  favorites: { title: 'Favorites' },
  exports: { title: 'Exports' },
  'nan-name': { title: 'Nαn name' },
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
  return <PageShell title={f.title} noBack={f.noBack} onBack={goBack} action={view === 'notifications' ? <NotificationsMenu /> : undefined} hideInnerTitle>{children}</PageShell>
}
