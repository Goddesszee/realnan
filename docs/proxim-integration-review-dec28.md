# Proxim integration review (28 Dec 2026)

Checked against the live Proxim docs: `full.md` (10-step guide), `llms.txt`, `webhooks.md` (24 events), `quickstart.md`, `cards.md`, `/api/v1/fees` and `/api/v1/openapi.json`.
No Proxim key is set in the build sandbox, so this is a code and docs review. No live calls were made.

## Your 7 rules

| # | Rule | Result |
|---|---|---|
| 1 | Managed accounts via `POST /wallets`; answers carry `success`, never `ok` | Met. Customer accounts are made with `POST /wallets`. Our own replies use `success`. Fixed: the webhook receiver answered `{ received: true }` with no `success`; it now sends `{ success: true, received: true }` (Vercel and local server). |
| 2 | Hybrid balance fields from `/wallets/:userId/balance` | Met. We read `totalUsd`, `totalNgn`, `onchainUsdc` (and `arcUsdc`), `fiatHoldingUsd`, `nairaVaBalanceNgn`, `fiatBalances[]`, `byAccount`. |
| 3 | `POST /payouts/naira` as default Naira route; `/global/payouts` for 27 currencies; never `customerId` on `/offramp/bank-transfer` | Partly. `/payouts/naira` is used for money held in the Naira account or in held fiat. `/global/payouts` is used for other currencies. `customerId` is stripped from every `/offramp/bank-transfer` body in `api/_proxim.ts`. NOT changed: customer payouts funded from on-chain USDC still use `/offramp/bank-transfer` (with `autoConvert`). See "Needs your decision". |
| 4 | Never `currency=USC` statements; fix 422 with PATCH | Met. A USC statement request is refused before it is sent. A 422 with `validations[]` is mapped to `PATCH /global/kyc` or `PATCH /global/kyb` and the missing fields are sent, not the whole check. |
| 5 | 202 `bridge_settling` retry about 20s; 409 `identity_already_exists` via OTP link | Fixed. The server already turned 202 into a "converting" answer, but the app did not try again; the person had to tap again. The app now waits about 20 seconds (5 to 30) and repeats the same request, up to 2 times, with the same attempt id so it cannot be done twice. 409 goes through `POST /kyc/link/start` and `/kyc/link/verify` (already in place). |
| 6 | PIN guarantee; explicit `POST /wallets/:userId/convert` | Met. A PIN is sent only for the developer's own account; customer wallets send none, so there is no wrong-PIN 401 path. Conversion uses `/wallets/:id/convert` with `currency`, `amountMajor`, `accountType` and `pin`. |
| 7 | Bearer auth, Idempotency-Key, `X-Proxim-Signature` | Met. All money-moving POST paths are on the idempotency list, and a key is generated when none is passed. The signature is HMAC-SHA256 over the exact raw body with no timestamp, keyed by the rotated `whsec_` secret (`PROXIM_WEBHOOK_SECRET`) or SHA-256 of the API key, compared in constant time. Repeats are dropped by `X-Proxim-Delivery`; only first, non-replayed deliveries face the 5 minute freshness check. |

## Webhooks

The receiver handles the event families in the catalog (`deposit`, `withdrawal`, `payout`, `offramp`, `kyc`, `kyb`, `account`, `card`, `checkout`, `invoice`, `capital`) and ignores `developer.ping`. Money events re-read the order from Proxim with our own key instead of trusting the body.

## Cards (earlier today)

Proxim publishes $1.25 (reusable) / $0 (single use) plus 0.75% load, minimum $0.25. The New card form and the top-up sheet now show that charge. Nan's own fee is separate and goes to the Nan fee wallet.

## Needs your decision

1. Default Naira route. Switching custodial customer payouts from `/offramp/bank-transfer` to `/payouts/naira` changes how funds are drawn (Naira account first, then held fiat, then USDC) and how Nan's fee is taken first. It needs its own plan and a sandbox test with a real `prx_test_` key.
2. Markup. The docs let a developer add `markupBps` (0 to 5%) to card requests, settled to the Proxim developer account. Cards do not use it; Nan's card fee is paid in USDC to the fee wallet.
3. Quote field `marginUsd` on card quotes is not described in the docs. Ask Proxim what it contains.
