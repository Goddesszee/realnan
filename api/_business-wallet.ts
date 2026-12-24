/**
 * api/_business-wallet.ts - the business account's own USDC and EURC wallet.
 *
 * It is a second Circle user-controlled wallet on Arc under the same signed-in person, so the person's own PIN approves every payment
 * and Nαn holds no key. It is told apart from the personal wallet by its reference id. Proxim keeps only the fiat side (bank accounts,
 * cards, payouts) for the business account.
 */

/** The reference id every business wallet is made with. */
export const BUSINESS_WALLET_REF = 'nan-business'
export const BUSINESS_WALLET_NAME = 'Nαn Business'

export interface WalletRow { id?: string; address?: string; blockchain?: string; refId?: string; name?: string; state?: string }

/** The business wallet among a person's wallets: on Arc, with the business reference id. Never the personal wallet, whatever order they come in. */
export function findBusinessWallet(wallets: WalletRow[]): { walletId: string; address: string } | null {
  for (const w of wallets) {
    if (!w.id || !w.address || !/^ARC/i.test(String(w.blockchain ?? ''))) continue
    if (w.state && !/^LIVE$/i.test(w.state)) continue
    if (w.refId === BUSINESS_WALLET_REF) return { walletId: w.id, address: w.address }
  }
  return null
}

/** Asks Circle, with the person's own session token, which wallet is their business wallet. Injectable so it can be tested. */
export type ListWallets = (userToken: string) => Promise<WalletRow[]>

export async function businessWalletForToken(userToken: string, list?: ListWallets): Promise<{ walletId: string; address: string } | null> {
  if (!userToken) return null
  const lister: ListWallets = list ?? (async t => {
    const { initiateUserControlledWalletsClient } = await import('@circle-fin/user-controlled-wallets')
    const { requireCircleKey } = await import('./_circle-key.js')
    const r = await initiateUserControlledWalletsClient({ apiKey: requireCircleKey() }).listWallets({ userToken: t })
    return (r.data?.wallets ?? [])
  })
  return findBusinessWallet(await lister(userToken))
}
