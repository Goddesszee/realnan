/**
 * The wallet that receives every NAN fee and every payment made to NAN's own agents.
 *
 * This is the owner and fee wallet already set on the NAN escrow contract on Arc mainnet, so fees and escrow fees land in one place.
 * It is a public address, not a secret. Set VITE_FEE_WALLET (and FEE_WALLET on the server) to send fees somewhere else.
 * Kept free of `import.meta.env` so server code can import it too.
 */
export const NAN_FEE_WALLET = '0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2'

/** A valid 0x address from a setting, or null. Strips stray quotes and spaces. */
export function cleanAddress(raw: string | undefined | null): string | null {
  const v = String(raw ?? '').trim().replace(/^["']|["']$/g, '').trim()
  return /^0x[0-9a-fA-F]{40}$/.test(v) ? v : null
}
