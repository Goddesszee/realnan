/**
 * Where a card load is paid from. The person picks from what they actually hold, and a choice with nothing in it is not shown:
 *  - Wallet: the USDC in their Nαn wallet (the business wallet while business is open). Nαn's card fee is paid on chain from the wallet, with the load.
 *  - Held money: what the payment partner holds for them: USDC and dollars, euros, pounds, Canadian dollars, dirhams or naira in a global account.
 *    The partner converts it to dollars itself when the card is loaded. Nαn's card fee is taken FIRST from the same held money, before the card is loaded.
 * The dedicated naira account is not a card source: its money goes to the wallet on its own.
 */
import { useMemo } from 'react'
import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'
import { ARC_USDC } from '../../lib/ramp-fund'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { useFxRates } from '../../hooks/useFxRates'
import { money } from '../../lib/proxim-customer'
import { cardFundingFromPockets } from '../../lib/held-pockets'
import { BDR, BLUE, F, T2, TEXT } from './ui'

const ARC_ID = 5042
export type CardSource = 'wallet' | 'held'

export interface CardSources {
  walletUsd: number
  /** USDC already sitting in the card account (for example money taken off a card that has not gone on to the wallet). It counts toward a card load. */
  cardWalletUsd: number
  heldUsd: number
  /** What the held money is made of, for example "Naira ₦12,000". */
  heldParts: string[]
  /** The balances have been read at least once. */
  ready: boolean
}

export function useCardSources(address: string): CardSources {
  const { business, wallet: bizWallet } = useBusinessMode()
  const payer = business ? (bizWallet?.address ?? '') : address
  const { data: rawUsdc } = useReadContract({
    address: ARC_USDC, abi: erc20Abi, functionName: 'balanceOf', args: [payer as `0x${string}`], chainId: ARC_ID,
    query: { enabled: /^0x[0-9a-fA-F]{40}$/.test(payer), refetchInterval: 10_000 },
  })
  const prox = useProximAccounts(address)
  const { rates } = useFxRates()
  return useMemo(() => {
    const usdc = Math.max(0, prox.balanceUsd ?? 0)
    const pockets = prox.portfolio?.fiatBalances
    let fiatUsd: number, fiatParts: string[]
    if (pockets && pockets.length > 0) {
      const f = cardFundingFromPockets(pockets, rates)
      fiatUsd = f.usd
      fiatParts = f.parts.filter(x => x.usd >= 0.01).map(x => `${x.code} ${money(x.usd)}`)
    } else {
      // An older reply with no account list: dollars and naira, as before.
      const usd = Math.max(0, Number(prox.fiatHeld?.USD) || 0), ngn = Math.max(0, Number(prox.fiatHeld?.NGN) || 0)
      const rate = prox.portfolio?.usdToNgnRate || rates.NGN || 0
      fiatUsd = usd + (rate > 0 ? ngn / rate : 0)
      fiatParts = [...(usd >= 0.01 ? [`Dollars ${money(usd)}`] : []), ...(ngn >= 1 ? [`Naira ₦${Math.floor(ngn).toLocaleString('en')}`] : [])]
    }
    return {
      walletUsd: rawUsdc !== undefined ? Number(rawUsdc) / 1e6 : 0,
      cardWalletUsd: Math.floor(usdc * 100) / 100,
      heldUsd: Math.floor((usdc + fiatUsd) * 100) / 100,
      heldParts: [...(usdc >= 0.01 ? [`USDC ${money(usdc)}`] : []), ...fiatParts],
      ready: rawUsdc !== undefined || prox.balanceUsd !== null,
    }
  }, [rawUsdc, prox.balanceUsd, prox.fiatHeld, prox.portfolio, rates])
}

/** The best choice for a payment of `need` dollars: the wallet if it covers it, else held money if that does, else whichever holds more. */
export function pickSource(s: CardSources, need: number): CardSource | null {
  const wallet = s.walletUsd + s.cardWalletUsd
  if (wallet >= 0.01 && wallet + 0.005 >= need) return 'wallet'
  if (s.heldUsd >= 0.01 && s.heldUsd + 0.005 >= need) return 'held'
  if (wallet < 0.01 && s.heldUsd < 0.01) return null
  return wallet >= s.heldUsd ? 'wallet' : 'held'
}

/** Whether the chosen source covers a load of `need` dollars: the wallet must also cover Nαn's fee itself, held money covers everything (the fee is taken from it first). */
export const canPay = (s: CardSources, source: CardSource | null, need: number, nanFee: number): boolean =>
  source === 'wallet' ? canPayLoad(s, need, nanFee) : source === 'held' ? s.heldUsd + 0.005 >= need : false

/** What can pay a card load: the wallet plus any USDC already in the card account. The Nαn fee is paid from the wallet itself, so the wallet must cover it. */
export const canPayLoad = (s: CardSources, need: number, nanFee: number): boolean => s.walletUsd + 0.005 >= nanFee && s.walletUsd + s.cardWalletUsd + 0.005 >= need

export function CardSourcePicker({ sources, value, onChange, need }: { sources: CardSources; value: CardSource | null; onChange: (v: CardSource) => void; need: number }) {
  const options: Array<{ id: CardSource; title: string; sub: string; usd: number }> = [
    ...(sources.walletUsd >= 0.01 || sources.cardWalletUsd >= 0.01 ? [{ id: 'wallet' as const, title: 'My wallet', sub: sources.cardWalletUsd >= 0.01 ? `USDC, with ${money(sources.cardWalletUsd)} already in your card account` : 'USDC', usd: sources.walletUsd + sources.cardWalletUsd }] : []),
    ...(sources.heldUsd >= 0.01 ? [{ id: 'held' as const, title: 'Held money', sub: sources.heldParts.join(' · '), usd: sources.heldUsd }] : []),
  ]
  if (!sources.ready) return <div style={{ fontSize: 13, color: T2, marginBottom: 12 }}>Checking what you can pay with…</div>
  if (options.length === 0) {
    return <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginBottom: 12, lineHeight: 1.45 }}>There is no money to pay with yet. Add USDC to your wallet, or money to one of your global accounts, then create or top up your card.</div>
  }
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: T2, marginBottom: 8 }}>Pay from</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {options.map(o => {
          const on = value === o.id
          const short = need > 0 && o.usd + 0.005 < need
          return (
            <button key={o.id} type="button" onClick={() => onChange(o.id)} aria-pressed={on}
              style={{ textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, cursor: 'pointer', fontFamily: F, color: TEXT, border: `1px solid ${on ? BLUE : BDR}`, background: on ? 'rgba(18,89,245,0.10)' : 'transparent' }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{o.title}</span>
                <span style={{ display: 'block', fontSize: 12, color: T2, overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.sub}</span>
              </span>
              <span style={{ textAlign: 'right', flexShrink: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{money(o.usd)}</span>
                <span style={{ display: 'block', fontSize: 11, color: short ? '#EF4444' : T2 }}>{short ? 'Not enough' : 'available'}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
