/** True while the business workspace is the open one. Cheap: it only reads which workspace is open. */
import { useAccount } from 'wagmi'
import { payerAddress } from '../lib/ramp-fund'
import { useAccountKind } from './useAccountKind'

export function useIsBusiness(): boolean {
  const { address } = useAccount()
  let proxAddr = ''
  try { proxAddr = payerAddress({ address }) } catch { /* not signed in */ }
  const [kind] = useAccountKind(proxAddr)
  return !!proxAddr && kind === 'business'
}
