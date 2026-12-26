/**
 * useBusinessMode - is the business workspace open, and what is the business account's own deposit address on Arc.
 * Invoices, payroll and recurring payments use it to receive into and pay from the business account while it is open.
 */
import { useEffect, useState } from 'react'
import { ensureCircleCreds } from '../lib/circle-session'
import { useAccount } from 'wagmi'
import { callCustomer, getToken } from '../lib/proxim-customer'
import { payerAddress } from '../lib/ramp-fund'
import { useAccountKind } from './useAccountKind'
import { useBusinessWallet } from './useBusinessWallet'

/** Business wallets already told to the server this session, so the check runs once per wallet. */
const registered = new Set<string>()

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
  // The server must know which wallet is the business wallet, so money that lands on the partner's side (bank deposits, card refunds) can be moved
  // on to it by itself. It is proven with the person's own session, never taken on trust.
  const bizWallet = bw.wallet
  useEffect(() => {
    if (!business || !bizWallet?.address || !getToken(proxAddr)) return
    const key = `${proxAddr.toLowerCase()}:${bizWallet.address.toLowerCase()}`
    if (registered.has(key)) return
    registered.add(key)
    void (async () => {
      try {
        if (bizWallet.session === 'biz') await callCustomer(proxAddr, 'register-biz-wallet', {})
        else { const { userToken } = await ensureCircleCreds(); if (userToken) await callCustomer(proxAddr, 'register-biz-wallet', { userToken }) }
      } catch { registered.delete(key) /* tried again the next time this screen opens */ }
    })()
  }, [business, bizWallet, proxAddr])
  return {
    proxAddr, business,
    /** Where the business receives USDC and EURC: only the wallet the business created with Nαn. Empty until then; no other address is ever offered. */
    bizArc: business ? walletAddress : '',
    /** The Proxim business account's own Arc address (the fiat side: cards, payouts). */
    proxArc: business ? proxArc : '',
    /** The business's own USDC and EURC wallet (null: none yet or not possible for this sign-in). */
    wallet: business ? (bw.wallet ?? null) : null,
    bw,
  }
}
