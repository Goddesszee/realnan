# Proxim: held balances, payouts and webhooks (22 Dec 2026)

Read from https://proximfi.xyz/developer/docs/full.md, /wallets.md, /naira.md, /webhooks.md and /api/v1/openapi.json.

## Where money sits and how NAN uses it

| Topic | What Proxim documents | What NAN does now |
|---|---|---|
| Balance | `GET /wallets/:id/balance` returns `fiatBalances`, `nairaVaBalanceNgn`, `onchainUsdc`, `totalUsd`, `totalNgn`. Linked accounts (`customerWalletBalance`, `linkedBalance`) are merged into the top-level totals by Proxim. | `fiatBalances` is the held balance per currency and wins over statements. The Home total never falls below what the held currencies add up to. |
| Pay a Nigerian bank from held naira | `POST /payouts/naira` (`userId`, `amountNgn`, `bankCode`, `accountNumber`, `accountName`, `narration`, `preferRail`, `pin`). Rails: `naira_virtual_account`, `global_held_fiat`, `onchain_usdc`, `auto`. | One route. NAN names the rail from where the naira sits (dedicated naira account or held NGN) and never uses `auto`, so it cannot fall through to the person's USDC. Same idempotency key per attempt. |
| Pay a bank from USDC | `POST /offramp/bank-transfer` (`autoConvert` converts held fiat first). | Unchanged. |
| Convert held fiat to USDC | `POST /wallets/:id/convert` with `{ currency?, amountMajor?, accountType?, pin? }`. | New `convert-held` action and `convertHeld()` in `src/lib/proxim-customer.ts`. No screen uses it yet. |
| Fix a rejected identity check | `PATCH /global/kyc` and `PATCH /global/kyb`, optional `resubmit: true`. | New `global-kyc-patch` and `business-kyb-patch` actions. Only the fields given are sent. |
| PIN | Any `pin` sent to an outbound route is verified and a wrong one is refused with 401. | A wrong PIN shows "That PIN is not right." |
| Webhook signature | HMAC-SHA256 of the raw body, keyed by the key's signing secret: a `whsec_...` secret if one was rotated in, otherwise SHA-256(API key). | Both are accepted. Set `PROXIM_WEBHOOK_SECRET` to the `whsec_...` secret after rotating. |

## Switching on payouts from held naira

Payouts from held naira are on by default. Set `PROXIM_VA_WITHDRAW=off` on the server to switch them off. Proxim says it verifies every PIN it receives. Check it once with a small amount:

1. Send ₦1,000 from Send to bank > Naira account with a **wrong** PIN. It must be refused and the balance must not move.
2. Send ₦1,000 with the right PIN. The bank must be paid and the held balance must fall by ₦1,000.

Safeguards in the code: one attempt reaches Proxim once, daily cap `RAMP_DAILY_NGN` (default ₦100,000,000), single cap `RAMP_MAX_NGN` (default ₦50,000,000), minimum `RAMP_MIN_NGN`.

## Environment

- `PROXIM_WEBHOOK_SECRET` (optional): the `whsec_...` webhook signing secret from the Proxim developer portal. Without it the default key-derived secret is used.
- `PROXIM_VA_WITHDRAW` (optional): `off` stops paying a bank from held naira. Unset means on.
