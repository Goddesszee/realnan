/**
 * useBusinessMode - is the business workspace open, and what is the business account's own deposit address on Arc.
 * Invoices, payroll and recurring payments use it to receive into and pay from the business account while it is open.
 */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { callCustomer, getToken } from '../lib/proxim-customer'
import { payerAddress } from '../lib/ramp-fund'
import { useAccountKind } from './useAccountKind'
import { useBusinessWallet } from './useBusinessWallet'

export function useBusinessMode() {
  const { address: wagmiAddress } = useAccount()
  let proxAddr = ''
  try { proxAddr = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [kind] = useAccountKind(proxAddr)
  const business = !!proxAddr && kind === 'business'
  const [proxArc, setProxArc] = useState('')
  const bw = useBusinessWallet(business)
  useEffect(() => {
    if (!business || !getToken(proxAddr)) return
    let on = true
    callCustomer<{ arcAddress?: string }>(proxAddr, 'me', { accountKind: 'business' }).then(r => { if (on) setProxArc(r.arcAddress ?? '') }).catch(() => { if (on) setProxArc('') })
    return () => { on = false }
  }, [business, proxAddr])
  const walletAddress = bw.wallet?.address ?? ''
  return {
    proxAddr, business,
    /** Where the business receives USDC and EURC: its own wallet when it has one, else the Proxim-held business address. */
    bizArc: business ? (walletAddress || proxArc) : '',
    /** The Proxim business account's own Arc address (the fiat side: cards, payouts). */
    proxArc: business ? proxArc : '',
    /** The business's own USDC and EURC wallet (null: none yet or not possible for this sign-in). */
    wallet: business ? (bw.wallet ?? null) : null,
    bw,
  }
}
