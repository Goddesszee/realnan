/**
 * useOnrampFee - the 1% Nαn fee on buying USDC: what is due, recording a deposit, and paying it.
 * The server decides the amount and the wallet and checks both payments on the chain. This hook only reports and pays.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../lib/ramp-fund'
import { claimOnrampFeePayment, fetchOnrampFee, OnrampFeeError, recordOnrampDeposit, type OnrampFeeStatus } from '../lib/onramp-fee'
import { useCircleTransaction } from './useCircleTransaction'
import type { WagmiEnv } from '../lib/agent-exec'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
const pendingKey = (a: string) => `nan_onramp_fee_pending:${a.toLowerCase()}`
const HASH = /^0x[0-9a-fA-F]{64}$/
const readPending = (a: string): string | null => { try { const h = localStorage.getItem(pendingKey(a)); return h && HASH.test(h) ? h : null } catch { return null } }
const savePending = (a: string, h: string) => { try { localStorage.setItem(pendingKey(a), h) } catch { /* the claim below still runs */ } }
const clearPending = (a: string) => { try { localStorage.removeItem(pendingKey(a)) } catch { /* nothing to clear */ } }
const GIVE_UP = ['fee_not_paid', 'fee_used', 'bad_request']

export function useOnrampFee(address: string | undefined) {
  const { address: from, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: from, chainId, connector, switchChainAsync }), [from, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  const [status, setStatus] = useState<OnrampFeeStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!address) return
    try { setStatus(await fetchOnrampFee(address)) } catch { /* the page still works; the server holds the next purchase if a fee is due */ }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void refresh() }, 0); return () => clearTimeout(t) }, [refresh])

  /** Tells the server about a deposit. Waits while the network is still showing it. Never throws: a purchase is not undone by this. */
  const record = useCallback(async (txHash: string): Promise<void> => {
    if (!address || !HASH.test(txHash)) return
    for (let i = 0; i < 20; i++) {
      try { setStatus(await recordOnrampDeposit(address, txHash)); return } catch (e) {
        if (e instanceof OnrampFeeError && e.code === 'deposit_pending') { await sleep(3000); continue }
        return
      }
    }
  }, [address])

  /** Counts a payment the server has not confirmed yet. Waits while the network is still showing it. */
  const claim = useCallback(async (hash: string): Promise<void> => {
    if (!address) return
    for (let i = 0; i < 20; i++) {
      try { setStatus(await claimOnrampFeePayment(address, hash)); clearPending(address); return } catch (e) {
        if (e instanceof OnrampFeeError && e.code === 'fee_pending') { setNote('Confirming your fee payment…'); await sleep(3000); continue }
        if (e instanceof OnrampFeeError && GIVE_UP.includes(e.code ?? '')) clearPending(address)
        throw e
      }
    }
    throw new Error('Your fee payment was sent and is still being confirmed. Try again in a minute. You will not be charged twice.')
  }, [address])

  /** Pays what is due to the fee wallet the server named. */
  const pay = useCallback(async (): Promise<boolean> => {
    if (!address || !status || !(status.dueUsd > 0) || !status.to) return false
    setBusy(true); setError(''); setNote('')
    try {
      // A payment an earlier try sent but could not confirm is counted first, so it is never paid twice.
      const earlier = readPending(address)
      if (earlier) await claim(earlier)
      const fresh = await fetchOnrampFee(address)
      setStatus(fresh)
      if (!(fresh.dueUsd > 0)) return true
      const hash = await sendUsdcOnArc({
        to: fresh.to, amount: formatUsdc(fresh.dueUsd), env, notify: setNote,
        sendFromPinWallet: async (to, amt) => {
          const h = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!h) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return h
        },
      })
      savePending(address, hash)
      await claim(hash)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The fee payment did not go through.')
      return false
    } finally { setBusy(false); setNote('') }
  }, [address, status, claim, env, circleTx])

  return { status, busy, note, error, refresh, record, pay }
}
