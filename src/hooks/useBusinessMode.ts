/**
 * useBusinessMode - is the business workspace open, and what is the business account's own deposit address on Arc.
 * Invoices, payroll and recurring payments use it to receive into and pay from the business account while it is open.
 */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { callCustomer, getToken } from '../lib/proxim-customer'
import { payerAddress } from '../lib/ramp-fund'
import { useAccountKind } from './useAccountKind'

export function useBusinessMode() {
  const { address: wagmiAddress } = useAccount()
  let proxAddr = ''
  try { proxAddr = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [kind] = useAccountKind(proxAddr)
  const business = !!proxAddr && kind === 'business'
  const [bizArc, setBizArc] = useState('')
  useEffect(() => {
    if (!business || !getToken(proxAddr)) return
    let on = true
    callCustomer<{ arcAddress?: string }>(proxAddr, 'me', { accountKind: 'business' }).then(r => { if (on) setBizArc(r.arcAddress ?? '') }).catch(() => { if (on) setBizArc('') })
    return () => { on = false }
  }, [business, proxAddr])
  return { proxAddr, business, bizArc: business ? bizArc : '' }
}
