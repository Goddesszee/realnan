/**
 * NAN's card fee: 3% of what is loaded on a card (plus $0.25 when a reusable card is made, $1 for a single-use one), paid on chain to NAN's fee wallet BEFORE the card is made or topped up.
 * The server decides the amount and the wallet, checks the payment on the chain, and refuses the card load without it, so nothing here
 * can be skipped by changing this code. This hook only does the paying.
 */
import { useCallback, useMemo } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { ARC_USDC, formatUsdc, payerAddress, sendUsdcOnArc } from '../../lib/ramp-fund'
import { assertUsdcForPayment, ensureWalletUsdc } from '../../lib/stable-sources'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { callCustomer, CustomerError } from '../../lib/proxim-customer'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { walletOpts } from '../../lib/business-wallet'
import { ensureCircleCreds } from '../../lib/circle-session'
import { cardFee } from '../../lib/fees'

/** The one fee line shown in the sheets: Nαn's percentage fee and its creation charge together. */
export const CARD_FEE_LABEL = 'Processing fee'

interface Quote { quoteId: string; to: string; payMicro: number; payUsd: number }
interface Pending { quoteId: string; hash: string }
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
const pendingKey = (address: string, kind: string) => `nan_card_fee_pending:${address.toLowerCase()}:${kind}`
const readPending = (address: string, kind: string): Pending | null => {
  try { const p = JSON.parse(localStorage.getItem(pendingKey(address, kind)) ?? 'null') as Pending | null; return p && typeof p.quoteId === 'string' && /^0x[0-9a-fA-F]{64}$/.test(p.hash) ? p : null } catch { return null }
}
const savePending = (address: string, kind: string, p: Pending) => { try { localStorage.setItem(pendingKey(address, kind), JSON.stringify(p)) } catch { /* the claim below still runs */ } }
const clearPending = (address: string, kind: string) => { try { localStorage.removeItem(pendingKey(address, kind)) } catch { /* nothing to clear */ } }

export function useCardFee(address: string) {
  const { address: from, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: from, chainId, connector, switchChainAsync }), [from, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  // In the business workspace the fee is paid from the business wallet (never the personal one) once the server has confirmed that wallet with Circle.
  const { business, wallet: bizWallet } = useBusinessMode()
  const kind = business ? 'business' : 'personal'

  /** Asks the server to read the payment on the chain. Waits while the network is still showing it. Throws if it is never confirmed. */
  const claim = useCallback(async (p: Pending, notify: (m: string) => void, action = 'card-fee-claim', pk = kind) => {
    for (let i = 0; i < 40; i++) {
      try { await callCustomer(address, action, { quoteId: p.quoteId, txHash: p.hash }); clearPending(address, pk); return } catch (e) {
        if (e instanceof CustomerError && e.code === 'fee_pending') { notify('Confirming your fee payment…'); await sleep(1500); continue }
        // A claim the server will never accept (expired, not a payment from this wallet) is dropped so it cannot block the next try.
        if (e instanceof CustomerError && ['fee_quote_expired', 'fee_not_paid', 'fee_short', 'fee_used'].includes(e.code ?? '')) clearPending(address, pk)
        throw e
      }
    }
    throw new Error('Your fee payment was sent and is still being confirmed. Try again in a minute. You will not be charged twice.')
  }, [address, kind])

  /**
   * Makes sure the fee for loading `loadUsd` has been paid. Throws, and nothing is loaded, if it could not be.
   * With `deferClaim`, it returns as soon as the payment has been sent and hands back the still-running confirmation (`confirmed`), so the next step (sending the card money)
   * can start at once instead of waiting for the network to show the fee. The caller must wait for that confirmation before asking for the card to be loaded.
   */
  const ensureFeePaid = useCallback(async (loadUsd: number, notify: (m: string) => void, load: { kind: 'issue' | 'topup'; cardId?: string; attemptId: string; cardType?: string }, deferClaim = false): Promise<{ confirmed: Promise<void> }> => {
    // A payment an earlier try sent but could not confirm: finish counting it first, so it is never paid twice.
    // The business pays from its own wallet. Without it nothing is paid, so the personal wallet can never cover a business card by mistake.
    if (business && !bizWallet) throw new Error('Set up your business wallet first, then try again.')
    const earlier = readPending(address, kind)
    if (earlier) await claim(earlier, notify)
    const q = await callCustomer<Quote>(address, 'card-fee-quote', { amountUsd: loadUsd, kind: load.kind, ...(load.cardId ? { cardId: load.cardId } : {}), ...(load.cardType ? { cardType: load.cardType } : {}), attemptId: load.attemptId })
    if (!(q.payMicro > 0)) return { confirmed: Promise.resolve() }
    if (business && bizWallet) {
      // A wallet under the person's own Circle account is confirmed with that session; the business wallet's separate Circle account is confirmed by the server from its own saved session.
      if (bizWallet.session === 'biz') await callCustomer(address, 'register-biz-wallet', {})
      else { const { userToken } = await ensureCircleCreds(); if (userToken) await callCustomer(address, 'register-biz-wallet', { userToken }) }
    }
    // A wallet that holds EURC but too little USDC converts what the fee needs, so the fee is always paid first.
    if (!business) { try { if (await ensureWalletUsdc(payerAddress(env), q.payUsd, env, notify)) await sleep(2000) } catch (e) { throw new Error(e instanceof Error ? e.message : 'We could not convert your EURC to USDC. Nothing was spent.') } }
    if (!business) await assertUsdcForPayment(payerAddress(env), q.payUsd)
    notify(`Paying the Nαn fee of $${q.payUsd.toFixed(2)}…`)
    const hash = await sendUsdcOnArc({
      to: q.to, amount: formatUsdc(q.payMicro / 1e6), env, notify, viaCircle: business && !!bizWallet,
      sendFromPinWallet: async (to, amt) => {
        const h = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC', ...(business ? walletOpts(bizWallet) : {}) })
        if (!h) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
        return h
      },
    })
    const p = { quoteId: q.quoteId, hash }
    savePending(address, kind, p)
    if (deferClaim) return { confirmed: claim(p, notify) }
    await claim(p, notify)
    return { confirmed: Promise.resolve() }
  }, [address, kind, claim, env, circleTx, business, bizWallet])

  /**
   * Makes sure the $2 opening fee of a non-naira account has been paid, in USDC from the wallet, before the account is made. The same steps as the card fee:
   * the server quotes it, the payment is read from the chain, and the account is refused without it. Throws, and nothing is opened, if it could not be paid.
   */
  const ensureOpenFeePaid = useCallback(async (notify: (m: string) => void, purpose: 'open' | 'monthly' = 'open', currency?: string): Promise<void> => {
    if (business && !bizWallet) throw new Error('Set up your business wallet first, then try again.')
    const pk = `${kind}:acct`
    const earlier = readPending(address, pk)
    if (earlier) await claim(earlier, notify, 'acct-fee-claim', pk)
    const q = await callCustomer<Quote>(address, 'acct-fee-quote', { purpose, ...(currency ? { currency } : {}) })
    if (!(q.payMicro > 0)) return
    if (business && bizWallet) {
      if (bizWallet.session === 'biz') await callCustomer(address, 'register-biz-wallet', {})
      else { const { userToken } = await ensureCircleCreds(); if (userToken) await callCustomer(address, 'register-biz-wallet', { userToken }) }
    }
    if (!business) { try { if (await ensureWalletUsdc(payerAddress(env), q.payUsd, env, notify)) await sleep(2000) } catch (e) { throw new Error(e instanceof Error ? e.message : 'We could not convert your EURC to USDC. Nothing was spent.') } }
    if (!business) await assertUsdcForPayment(payerAddress(env), q.payUsd)
    notify(purpose === 'monthly' ? `Paying the monthly account fee of $${q.payUsd.toFixed(2)}…` : `Paying the account opening fee of $${q.payUsd.toFixed(2)}…`)
    const hash = await sendUsdcOnArc({
      to: q.to, amount: formatUsdc(q.payMicro / 1e6), env, notify, viaCircle: business && !!bizWallet,
      sendFromPinWallet: async (to, amt) => {
        const h = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC', ...(business ? walletOpts(bizWallet) : {}) })
        if (!h) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
        return h
      },
    })
    const p = { quoteId: q.quoteId, hash }
    savePending(address, pk, p)
    await claim(p, notify, 'acct-fee-claim', pk)
  }, [address, kind, claim, env, circleTx, business, bizWallet])

  return { ensureFeePaid, ensureOpenFeePaid, cardFee }
}
