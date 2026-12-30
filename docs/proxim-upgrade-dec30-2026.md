# Proxim integration check against the live docs (30 Dec 2026)

Read: full.md (10-step guide), llms.txt, webhooks.md, openapi.json (114 paths). `bun run proxim:check` could not run here (no PROXIM_API_KEY in the build sandbox), so everything below is a read of the code against the docs plus tests.

| # | Rule | Result |
|---|---|---|
| 1 | Managed accounts on `POST /wallets`; replies carry `success`, never `ok` | Met. Customer wallets are made with an externalId; every reply is read by `success`. |
| 2 | Hybrid balance fields | Met, and extended: `pendingFiatToOnchainUsd` and `pendingConversions[]` (new in the guide) are now read and shown. |
| 3 | `POST /payouts/naira` default, `/global/payouts` for 27 currencies, no `customerId` on `/offramp/bank-transfer` | Met (the field is stripped in `proximRequest`). |
| 4 | No `currency=USC` statements; 422 `validations[]` fixed with PATCH | Met. Statements are now asked only for currencies `GET /global/accounts` lists as active. |
| 5 | 202 `bridge_settling` retried after about 20s; 409 `identity_already_exists` linked by emailed code | Met. 503 on `POST /global/accounts` now honours `Retry-After` and `partner_rail_temporarily_unavailable`. |
| 6 | PIN guarantee; `POST /wallets/:id/convert` | Met. Customer wallets send no PIN (Nαn checks it itself); a PIN that is sent is checked by Proxim and a 401 is shown as a wrong PIN. Convert sends `currency`, `amountMajor`, `accountType` and `accountRail`. |
| 7 | Bearer key, Idempotency-Key, X-Proxim-Signature | Met. All 21 POST paths in the OpenAPI spec that take an Idempotency-Key are in the money-moving list. Signature: raw body, no timestamp prefix, `whsec_` secret or SHA-256(key), constant time, deduped by `X-Proxim-Delivery`. |

## Changes made
- Conversion replies now carry `inReview`, `actionNeeded` and `settlementRoute`. A conversion under review, or waiting for the person's answer to a compliance request (RFI), counts as "converting" (kept and retried), never as done or failed.
- The balance reply's `pendingConversions[]` is cleaned (`readPendingConversions`) and sent to the screens; `pendingFiatToOnchainUsd` counts in the Unified balance as "Arriving".
- Home shows what is held in other currencies (`GlobalBalances`): each currency in its own money with the dollar value beside it, and an "Arriving" line, with a pointer to Accounts when a conversion waits for a reply. It is part of the Unified balance, not added to it.

## Notes
- The webhook page lists 32 events (not 24). Events that touch an account (`deposit.*`, `withdrawal.updated`, `payout.*`, `offramp.*`, `kyc.*`, `kyb.*`, `rfi.*`, `account.ready`, `card.*`, `checkout.*`, `invoice.*`, `capital.*`) all mark the account as changed so screens refresh; `deposit.completed`, `deposit.conversion_updated` and `payout.failed` also start the move to the wallet.
- Partner minimum (30 Dec): converting held money to USDC needs $5 or more.

## Partner fees check and "why am I not credited" (30 Dec, second pass)

Compared with the live `GET /fees` schedule and the guide:
- Bridge (crypto withdrawal): $0.35 + 0.15%. Matches `partnerBridgeFee`.
- Monthly account fee: read live from `monthlyGlobalVaBilling.rates` (USD $2, EUR €2, GBP £2, CAD CA$2, AED 10, NGN 0). Matches. The schedule lists no rate for KES, GHS, TZS or MXN; the built-in fallbacks for GHS (5) and MXN (35) are not confirmed by Proxim.
- Virtual cards: $1.25 reusable issue, 0.75% load (min $0.25), paid to Proxim; Nαn's own fee is on top. Matches the notes in `api/_card-fee.ts`.
- Naira payout: Proxim 0.50% (₦50 to ₦500); global payouts: partner rail fee + 0.60% (min $0.50). Nαn's own fees are separate and unchanged.
- **Missing before:** the receiving bank's fee on every inbound transfer (USD $2, EUR €5, GBP £5, CAD CA$2, AED 10, MXN 20, NGN 0.20% min ₦50, KES/GHS/TZS 0.5% with a minimum). A transfer that is not more than the fee is absorbed whole: Proxim sends `deposit.completed` with `status: "fee_absorbed"`, `netAmount: 0`. This is why a €2 deposit was never credited.

Added: `src/lib/inbound-fees.ts` (table, parser, absorbed check), a live read of the table (`inbound-fees` action, six-hour cache), the receiving-fee warning under account details and in the copy message, a recorded and pushed "was not credited" alert for absorbed deposits, `credit-notes`, and a "Why isn't my money here?" card on Accounts (`creditReasons`) that also explains the $5 conversion minimum, conversions in review or waiting for an answer, pending bank clearing, Nαn's waiting fee and view-only accounts.
