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

## Held fiat and global funds: what Proxim documents vs what Nαn did (30 Dec, second pass)

Proxim: one call (`GET /wallets/:userId/balance`, or `GET /accounts/me` for our own account) returns every held pocket in `fiatBalances[]` (`currency`, `available`, `pending`, `accountRail`, `accountType`), the dedicated naira account in `nairaVaBalanceNgn`, the on-chain coins (`onchainUsdc`, `arcUsdc`, `baseUsdc`, `gatewayUsdc`, `solanaSplUsdc`), and Proxim's own totals (`totalUsd`, `totalNgn`, `fiatHoldingUsd`, `usdToNgnRate`).

| Nαn did | Effect | Now |
|---|---|---|
| Naira: took the larger of the pockets and `nairaVaBalanceNgn` | A global naira account beside the dedicated one was hidden behind the larger figure | Dedicated naira account counted once, global naira account added (`ngnHeld`) |
| One row per currency, rail and account type thrown away | No way to see the naira account vs a global one, or a company pocket | "Where it is held" list on the account page when more than one account holds a currency |
| Total used Nαn's own exchange rates; a currency with no rate was skipped | Money could vanish from the total with no message | Currency named in a note; naira falls back to Proxim's `usdToNgnRate` |
| `baseUsdc` and `gatewayUsdc` were read but never shown | USDC Proxim holds on Base or Gateway was missing from the total | Counted, listed as "USDC on other networks", marked not spendable on Arc |
| Proxim's `totalUsd` never compared with Nαn's sum (an older note here said it was used) | A gap cannot be noticed | Not changed: `totalUsd` also covers business and personal for the owner account, so it is unsafe as a plain cross-check until tested with a live key |

Best way forward: keep one balance call per account as the source of truth, show every pocket (never merge by currency alone), name anything that cannot be valued, and, once a live key is available, compare Nαn's sum with `totalUsd` for customer wallets and log the gap. `bun run proxim:check` with the live key prints the balance field names to confirm the rail values (`global`, `naira_only`, `naira_va`).

## Cards: pay from held money (31 Dec 2026)

- A card can be made or topped up from **My wallet** (USDC) or **Held money**: USDC at the bank plus global accounts in USD, EUR, GBP, CAD, AED and NGN, valued at Proxim's own dollar figure. Proxim converts them when the card is loaded. The dedicated naira account is not a card source.
- Nαn's fee (3%, at least $0.10, plus $0.25 for a new reusable card or $1 for a single-use one) is always taken FIRST. From the wallet it is paid on chain to the fee wallet. From held money it is a transfer from the person's account to the fee wallet, and the card is only loaded after it succeeds. A card Proxim refuses outright gives the fee back as credit.
- Card withdrawal can take part of the balance (`amountUsd`) and can go to the person's own dollar account (`destination: "usd_account"`, instant, $0). Held dollars still move on to the wallet by themselves from $5, with the 3% only on money received from a bank.
