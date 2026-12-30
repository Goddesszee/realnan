/** The smallest amount the card provider accepts for a card load (creating a card or topping one up), in dollars. Free of `import.meta.env` so the server can use it too. */
export const CARD_MIN_USD = 5

/**
 * The smallest amount of held money (in dollars) that can be converted to USDC. The banking partner (Flutterwave, for foreign accounts) refuses less, so a smaller
 * balance stays where it is, in its own currency, and counts in the Unified balance until it reaches this much. Updated by the partner on 30 Dec 2026.
 */
export const CONVERT_MIN_USD = 5

/** The smallest amount that can be sent from a card to a wallet on the network, in dollars. The partner refuses anything below it after the money has left the card. */
export const WITHDRAW_MIN_USD = 1
