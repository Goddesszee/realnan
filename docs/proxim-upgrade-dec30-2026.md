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
