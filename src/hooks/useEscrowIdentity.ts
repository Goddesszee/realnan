/**
 * useEscrowIdentity - which wallet Sell safely acts as: the personal wallet, or the business wallet while the business workspace is open.
 * `wallet` is undefined while it is being looked up, and null when the business has none yet.
 */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { payerAddress } from '../lib/ramp-fund'
import { cachedBusinessWallet, canHaveBusinessWallet, findBusinessWallet, type BusinessWallet } from '../lib/business-wallet'
import { useAccountKind } from './useAccountKind'

export function useEscrowIdentity(): { business: boolean; wallet: BusinessWallet | null | undefined } {
  const { address: wagmiAddress } = useAccount()
  let proxAddr = ''
  try { proxAddr = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [kind] = useAccountKind(proxAddr)
  const business = !!proxAddr && kind === 'business'
  const can = business && canHaveBusinessWallet()
  const [wallet, setWallet] = useState<BusinessWallet | null | undefined>(() => (can ? cachedBusinessWallet() : undefined))
  useEffect(() => {
    if (!can) return
    let on = true
    findBusinessWallet().then(w => { if (on) setWallet(w) }).catch(() => { if (on) setWallet(null) })
    return () => { on = false }
  }, [can])
  return { business, wallet: can ? wallet : business ? null : undefined }
}
