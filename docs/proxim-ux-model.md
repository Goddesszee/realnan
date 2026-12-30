# Balances, pending money and refunds: how Nαn compares with Proxim, and the UX model (30 Dec 2026)

Docs re-read today: `full.md` and `llms.txt` unchanged since this morning; `webhooks.md` changed only on `deposit.completed` (the `fee_absorbed` fields, already handled); `openapi.json` has the same 114 operations (version 1.2.0).

## What Proxim sends for a balance (`GET /wallets/:userId/balance`, `GET /accounts/me`)
`totalUsd`, `totalNgn`, `onchainUsdc`, `fiatHoldingUsd`, `nairaVaBalanceNgn`, `fiatBalances[]` (per currency: `available`, `pending`), `pendingFiatToOnchainUsd`, `pendingConversions[]` (with `inReview`, `actionNeeded`, `rfiId`), `byAccount`.

## Comparison with the current integration
| Proxim concept | Before today | Now |
|---|---|---|
| Held fiat per currency (`fiatBalances[].available`) | In the Unified total and on every account row | Same |
| Pending bank money (`fiatBalances[].pending`) | Only a number inside "Arriving" and a line in "Why isn't my money here?" | Also a "+€5.00 clearing" line on that account's row, and an item in "On the way" |
| Conversions (`pendingConversions[]`) | Total in "Arriving", reasons in the footer | Each one listed in "On the way": converting, being checked, or needs your reply |
| Payout in flight | Only in History | "On the way" item: it left the account, not confirmed, comes back if it fails |
| Refunds (`payout.failed` + `refunded`, `withdrawal.updated` REVERSED, `card.transaction` refunded) | Not shown anywhere | Kept for 90 days, phone alert once, and a "Recent refunds" card (14 days) |
| Global accounts not opened yet | Listed with 0 | Listed under "Open another account" ("Not opened yet"), apart from "Your accounts" |

The Unified total did not change: clearing and converting money was already counted as "Arriving", and a refund is already back in the balance. The new cards explain the total, they never add to it.

## Recommended UX model: one number, three layers
1. **Unified balance** on top (one figure, USD or the person's currency). Right under it, **On the way (n)**: only what is still moving and anything that needs the person, then **Recent refunds**.
2. **Accounts**, always all of them: stablecoins, then "Your accounts" (naira and every global account, each in its own currency with the dollar value beside it and a "+ clearing" line when money is arriving), then "Open another account".
3. **One account page**: balance, what is on the way to this account, its refunds, then Account details (bank details, with the receiving-bank fee warning) and the chart.

Rules that keep it honest: never show pending as spendable; every pending line says what happens next and what, if anything, to do; a refund says where it went and that it is already in the balance; amounts are always in the account's own currency first.

## Files
`api/_proxim-refunds.ts` (new), `api/_proxim-webhook.ts`, `api/_proxim-customer.ts` (`credit-notes` now returns `refunds`), `src/lib/money-motion.ts` (new), `src/components/home/BalanceOverview.tsx`, `src/components/pages/HomePage.tsx`, `tests/money-motion.test.ts`.

## Not done
- `offramp.failed` carries no amount in Proxim's payload, so it is not turned into a refund line (the order still moves to failed as before).
- The "On the way" list shows payouts in flight from the bank history Nαn already reads; it does not call Proxim for each payout.
