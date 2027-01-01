/**
 * useSpendFromTotal - what a payment can draw on beyond the wallet's USDC (EURC in the wallet, held bank money worth $5 or more),
 * and a function that brings it into the wallet when a payment needs it. Personal wallet only: a business keeps its own wallet.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import type { WagmiEnv } from '../lib/agent-exec'
import { useProximAccounts } from './useProximAccounts'
import { useBusinessMode } from './useBusinessMode'
import { useFxRate } from '../lib/display-currency'
import { extraSpendableUsd, readArcStables } from '../lib/stable-sources'
import { coverFromTotal } from '../lib/spend-from-total'

export function useSpendFromTotal(wallet: string | undefined) {
  const { address: from, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: from, chainId, connector, switchChainAsync }), [from, chainId, connector, switchChainAsync])
  const { business } = useBusinessMode()
  const address = wallet && /^0x[0-9a-fA-F]{40}$/.test(wallet) && !business ? wallet : ''
  const prox = useProximAccounts(address, 'personal')
  const eurPerUsd = useFxRate('EUR')
  const [eurc, setEurc] = useState(0)

  useEffect(() => {
    if (!address) return
    let on = true
    const read = () => { void readArcStables(address).then(s => { if (on) setEurc(s.eurc) }).catch(() => undefined) }
    const t = setTimeout(read, 0), id = setInterval(read, 30_000)
    return () => { on = false; clearTimeout(t); clearInterval(id) }
  }, [address])

  const fiat = (prox.portfolio?.fiatBalances ?? []).map(p => ({ currency: String(p.currency).toUpperCase(), usd: Number(p.usdEquivalent) || 0 }))
  const coverableUsd = address ? extraSpendableUsd({ eurc, eurPerUsd, fiat }) : 0

  const cover = useCallback(async (needUsdc: number, notify: (m: string) => void) => {
    if (!address) return false
    return coverFromTotal({ wallet: address, needUsdc, env, notify })
  }, [address, env])

  return { coverableUsd, cover }
}
