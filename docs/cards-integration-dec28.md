# Cards: integration and fee routing check (28 Dec 2026)

Checked against Proxim's live docs (`full.md`, `cards.md`, `wallets.md`, `/api/v1/fees`, OpenAPI). No Proxim key is set in the build sandbox, so nothing here was run against Proxim. The checks below are code and test checks.

## Card creation
1. Screen asks Proxim for a quote (`POST /global/cards/quote`, `action: issue`) and shows its own figure when it arrives; before that it shows Proxim's published price ($1.25 reusable / $0 single use, plus 0.75% of the load, at least $0.25).
2. Nan's fee is worked out by the server (never the browser): 3% of the load, at least $0.10 and at most $50, plus $0.25 (reusable) or $1 (single use) for creating the card.
3. The person pays that to the Nan fee wallet on chain. The server reads the payment from the chain (right sender, right wallet, enough, after the quote, used once) and turns it into credit.
4. Only then does the card money move to the card account, and only then is Proxim called (`POST /global/cards/issue`, Idempotency-Key per attempt, PIN only for the owner account).
5. If Proxim plainly refuses, the Nan fee goes back as credit. An unclear failure keeps the same attempt so a retry can never make a second card.

## Top-up
Same order: Nan fee paid and confirmed, card money sent to the account the card is charged against, then `POST /global/cards/:cardId/topup`. The fee confirmation and the money transfer now overlap, so the two waits do not add up. If Proxim is slow to answer, the person sees "Top-up on its way" and the top-up finishes in the background.

## Business and personal never mix
- Business cards are paid from the business wallet only; personal cards from the personal wallet.
- For an owner account (which has a personal side and a business side) the server names the side (`accountType`) on card issue and top-up, sends the money to the account the card is charged against, and counts only that side's balance. If Proxim does not accept the extra field for cards, the same request is repeated once without it.
- A business withdrawal can never be sent to the personal wallet address (server refuses).
- Withdrawing from a business card needs a business wallet first, so nothing is left on the bank side.

## Where Nan's fees go
Every Nan card fee goes to the Nan fee wallet before Proxim is called. Proxim's own charges (creation $1.25 and the load fee) are separate and are paid by the person from the same top-up, not collected by Nan.

## What broke cards after the new fees (28 Dec 2026)
The "3% on money received in another currency" fee runs on every Proxim `deposit.completed` event. USDC the person sends from their own wallet to the card account (to create or top up a card) arrives as a deposit too, so 3% was taken straight back out of it. The card account was then short of what the card needed: creation and top-ups failed with "Insufficient balance. Needed X, available Y", or the screen waited two minutes for the money to "arrive".
Fix: the received-money fee is not taken on a deposit that names a network or transaction, nor on dollars or euros arriving while the app has the account on hold for a card, payout or network send. The Nαn card fee itself is unchanged (3%, $0.10 to $50, plus $0.25 / $1 on creation, paid to the fee wallet first).

## Not confirmed (needs a live check)
- Whether Proxim's deposit event for money sent on a network carries a transaction or network field. The hold covers it either way, but a bank deposit of dollars in the ten minutes after a card is funded is not charged.
- Proxim's docs do not list the body of the top-up request; the code sends `userId`, `amountUsd` (and the owner PIN).
- Whether Proxim accepts `accountType` on card requests. The fallback covers a refusal.
- Which side (personal or business) of an owner account an on-chain deposit lands on. If it lands on the personal side, a business card cannot be paid from it; Proxim would need to confirm.
- What `marginUsd` in the card quote contains.
