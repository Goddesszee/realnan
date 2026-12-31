/**
 * Proxim's own wholesale prices (GET https://proximfi.xyz/api/v1/fees, 31 Dec 2026, Starter tier), as the screens show them before a person pays.
 * They are the partner's charges, not Nαn's. `bun run proxim:check` compares them with the live schedule and says when one changes.
 */
/** A reusable virtual card costs the partner's $1.50 to make; a single-use card is free. */
export const PARTNER_CREATE_REUSABLE_USD = 1.5
export const PARTNER_CREATE_DISPOSABLE_USD = 0
/** Loading a card: 0.75% of the load, at least $0.25. */
export const PARTNER_LOAD_BPS = 75
export const PARTNER_LOAD_MIN_USD = 0.25
/** A cross-chain withdrawal: $0.35 plus 0.15%. */
export const PARTNER_BRIDGE_FLAT_USD = 0.35
export const PARTNER_BRIDGE_BPS = 15
