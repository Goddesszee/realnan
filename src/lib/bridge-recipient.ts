import { isAddress } from 'viem'

const ZERO = '0x0000000000000000000000000000000000000000'

/**
 * Checks the address a passkey wallet sends bridged USDC to on another chain.
 * Returns '' when it is fine, otherwise one plain sentence for the person.
 * The passkey wallet itself cannot sign on other chains, so its own address is refused: money sent there could not be moved again.
 */
export function recipientProblem(value: string, own: string | undefined, chainLabel: string): string {
  const v = value.trim()
  if (!v) return ''
  if (!/^0x[0-9a-fA-F]{40}$/.test(v) || !isAddress(v, { strict: false })) return 'That is not a full wallet address. It starts with 0x and has 42 characters.'
  if (v.toLowerCase() === ZERO) return 'That address would burn the money. Enter a wallet you control.'
  if (own && v.toLowerCase() === own.toLowerCase()) return `That is your Nαn address on Arc. Nαn cannot sign for it on ${chainLabel}. Use an address from a wallet you control on ${chainLabel}.`
  return ''
}

/** True when the address is complete and acceptable. */
export const recipientOk = (value: string, own: string | undefined, chainLabel: string): boolean =>
  value.trim().length > 0 && recipientProblem(value, own, chainLabel) === ''
