/**
 * useBusinessWallet - the business account's USDC and EURC wallet: find it, create it, and read its balances.
 * `enabled` is false in the personal workspace so nothing is looked up there.
 */
import { useCallback, useEffect, useState } from 'react'
import { useReadContracts } from 'wagmi'
import { erc20Abi, formatUnits } from 'viem'
import { getUsdc } from '@/onchain-facts'
import { ARC_EURC, businessWalletMode, explainNoSession, canHaveBusinessWallet, cachedBusinessWallet, createBusinessWallet, findBusinessWallet, type BusinessWallet } from '../lib/business-wallet'
import { getSession } from '../lib/auth-client'

const ARC = 5042

export function useBusinessWallet(enabled: boolean) {
  const can = enabled && canHaveBusinessWallet()
  const [wallet, setWallet] = useState<BusinessWallet | null | undefined>(() => (can ? cachedBusinessWallet() : undefined))
  const [creating, setCreating] = useState(false)
  // Passkey and browser-wallet sign-ins set the business wallet up with their own email and PIN, in a sheet.
  const [setupOpen, setSetupOpen] = useState(false)
  const [error, setError] = useState('')
  // The server no longer knows this sign-in, so nothing can be saved to the account until the person signs in again.
  const [signedOut, setSignedOut] = useState(false)

  useEffect(() => {
    if (!can) return
    let on = true
    findBusinessWallet().then(w => { if (on) setWallet(w) }).catch(e => { if (on) { setWallet(null); setError(e instanceof Error ? e.message : 'Could not read your business wallet') } })
    return () => { on = false }
  }, [can])

  const create = useCallback(async () => {
    if (businessWalletMode() === 'biz') {
      setError(''); setSignedOut(false)
      // The wallet is saved on the account, so check the server still has the sign-in before asking for an email code.
      const s = await getSession()
      if (s && !s.authenticated) { const why = await explainNoSession(); setSignedOut(why.signedOut); setError(why.message); return null }
      setSetupOpen(true); return null
    }
    setCreating(true); setError('')
    try { const w = await createBusinessWallet(); setWallet(w); return w }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not create your business wallet'); return null }
    finally { setCreating(false) }
  }, [])

  const onSetupDone = useCallback((w: BusinessWallet) => { setWallet(w); setSetupOpen(false) }, [])

  const usdc = getUsdc(ARC)?.address as `0x${string}` | undefined
  const addr = wallet?.address as `0x${string}` | undefined
  const reads = useReadContracts({
    allowFailure: true,
    contracts: usdc && addr ? [
      { address: usdc, abi: erc20Abi, functionName: 'balanceOf', args: [addr], chainId: ARC },
      { address: ARC_EURC, abi: erc20Abi, functionName: 'balanceOf', args: [addr], chainId: ARC },
    ] : [],
    query: { enabled: !!usdc && !!addr, refetchInterval: 8000 },
  })
  const num = (i: number) => { const r = reads.data?.[i]; return r && r.status === 'success' ? Number(formatUnits(r.result, 6)) : 0 }
  return {
    /** Signed in with a Circle account, so a business wallet is possible. */
    canHaveWallet: can,
    /** undefined while looking, null when it does not exist yet. */
    wallet, creating, error, signedOut, create, setupOpen, closeSetup: () => setSetupOpen(false), onSetupDone,
    usdc: num(0), eurc: num(1), refetchBalances: reads.refetch,
    loadingBalances: !!addr && reads.isLoading,
  }
}
