# Proxim integration check against the live docs (30 Dec 2026)

Read: full.md (10-step guide), llms.txt, webhooks.md, openapi.json (114 paths, version 1.2.0) and the live `GET /fees` and `GET /features`. `bun run proxim:check` could not run here (no PROXIM_API_KEY in the build sandbox), so everything below is a read of the code against the docs plus tests.

| # | Rule | Result |
|---|---|---|
| 1 | Managed accounts on `POST /wallets`; replies carry `success`, never `ok` | Met. Customer wallets are made with an externalId; every reply is read by `success`. |
| 2 | Hybrid balance fields | Met, and extended: `pendingFiatToOnchainUsd` and `pendingConversions[]` (new in the guide) are now read and shown. |
| 3 | `POST /payouts/naira` default, `/global/payouts` for 27 currencies, no `customerId` on `/offramp/bank-transfer` | Met (the field is stripped in `proximRequest`). |
| 4 | No `currency=USC` statements; 422 `validations[]` fixed with PATCH | Met. Statements are asked only for currencies `GET /global/accounts` lists as active. |
| 5 | 202 `bridge_settling` retried after about 20s; 409 `identity_already_exists` linked by emailed code | Met. 503 on `POST /global/accounts` honours `Retry-After` and `partner_rail_temporarily_unavailable`. |
| 6 | PIN guarantee; `POST /wallets/:id/convert` | Met. Customer wallets send no PIN (Nαn checks it itself); a PIN that is sent is checked by Proxim and a 401 is shown as a wrong PIN. |
| 7 | Bearer key, Idempotency-Key, X-Proxim-Signature | Met. All 21 POST paths that take an Idempotency-Key are in the money-moving list. Signature: raw body, no timestamp prefix, `whsec_` secret or SHA-256(key), constant time, deduped by `X-Proxim-Delivery`. |

## Earlier passes (30 Dec)
- Conversion replies carry `inReview`, `actionNeeded`, `settlementRoute`; a conversion in review or waiting for an RFI answer counts as "converting".
- `pendingConversions[]` and `pendingFiatToOnchainUsd` are shown (Home "Arriving", Accounts pointer).
- Receiving-bank fee table (`src/lib/inbound-fees.ts`, live from `GET /fees`), "was not credited" alert for `fee_absorbed` deposits, `credit-notes`, "Why isn't my money here?" card.

## Third pass: partner fees read live, fraud shield, webhook catalog
- **Partner fees (new `api/_proxim-fees.ts`).** Proxim's own rail prices are now read from `GET /fees` (kept six hours; last good copy, then a built-in copy). Live values on 30 Dec: naira payout 0.50% (₦50 to ₦500), other-currency payout rail fee + 0.60% (min $0.50), cards $1.25 reusable / $0 single use + 0.75% load (min $0.25), checkout 0.75% (cap ₦1,500 / $15), bridge $0.35 + 0.15%, savings 10% of realized yield, developer markup 0 to 500 bps. The admin Fees screen text (`proximOwn`) is built from it instead of a hand-typed sentence, and it also returns `proximOwnLive` and `markupWarning`. The warning fires if Proxim ever lowers the allowed markup below what Nαn adds (3%), because a payment that cannot carry Nαn's fee is stopped. New `partner-fees` action returns the same table to the app.
- **Fraud shield (new `api/_proxim-risk.ts`).** `risk-check` action calls `POST /risk/check-recipient` for a bank, crypto, email or Proxim-user recipient. It is advisory and fails open: if Proxim cannot answer, or answers in an unknown shape, the result is "not checked", never "safe", and nothing is blocked. No screen shows it yet.
- **Webhook catalog.** `PROXIM_EVENTS` lists every event on the webhooks page (39 names in the 32 table rows). A name outside the list is still acknowledged and handled by its prefix, and is logged so a new event is noticed. The guide still says "24 events" in places; the page itself lists more.
- Checked and left alone: `PATCH /global/kyc` keeps the guide's `idDocument.expiryDate` form (the spec's flat `idExpiryDate` is an alias).

## Not used by Nαn (in the spec, no feature here)
Savings vaults (`/savings/*`), Capital (`/capital/*`), NEAR/Solana/Starknet/Robinhood intents (`/intents/*`), hosted Naira KYC link, liveness and verify-direct (`/naira/kyc/link`, `/liveness`, `/verify-direct`), `/global/business-categories`, `/global/kyc/submit` (documents are sent with `submit: true` instead). Their webhook events are accepted and refresh the account.

## Notes
- Partner minimum (30 Dec): converting held money to USDC needs $5 or more.
- The monthly schedule lists no rate for KES, GHS, TZS or MXN; those are billed at least the standard $2 here, as before. Confirm with Proxim.
- Nαn's own fees (0.6% naira capped at ₦15,000, 3% other currencies) are unchanged and separate from everything above.
