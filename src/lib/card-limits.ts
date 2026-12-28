/** The smallest amount the card provider accepts for a card load (creating a card or topping one up), in dollars. Free of `import.meta.env` so the server can use it too. */
export const CARD_MIN_USD = 2

/** The smallest amount that can be sent from a card to a wallet on the network, in dollars. The partner refuses anything below it after the money has left the card. */
export const WITHDRAW_MIN_USD = 1
