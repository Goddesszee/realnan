import { GlobalAccounts } from './GlobalAccounts'
import { NairaAccount } from './NairaAccount'

/** Accounts tab: your own naira account number and your USD, GBP, EUR, CAD and AED accounts. */
export function AccountsTab({ address }: { address: string }) {
  return (
    <div>
      <NairaAccount address={address} />
      <GlobalAccounts address={address} />
    </div>
  )
}
