# Proxim API: what changed, what Nαn has, what it does not (1 Jan 2027)

Read live on 1 Jan 2027: `developer/docs/full.md`, `llms.txt`, `developer/docs/webhooks.md`, and `api/v1/openapi.json` (OpenAPI 3.1.0, API version 1.2.0, 114 paths).
Nothing here was tried against live Proxim: this workspace has no Proxim key. Everything below comes from the docs and from reading Nαn's code.

## 1. One rule in the brief disagrees with the live docs

Rule 7 says the webhook signature is an HMAC over the raw body with no timestamp. The live webhooks page now says:

- `X-Proxim-Signature-V2: t=<unix_seconds>,v1=<hex>` is the current signature. `v1` is HMAC-SHA256 of `<t>.<exact raw body>`.
- The older `X-Proxim-Signature` (raw body only) still exists, but "must not be the only check in new integrations".
- Reject a timestamp more than 5 minutes from your clock, compare in constant time, and de-duplicate on `X-Proxim-Delivery`.
- Retries and manual replays are signed again with a fresh timestamp and a fresh delivery id.

Nαn now does what the docs say (changed today, see section 3). The body-only check is still accepted when a delivery has no V2 header. While a V2 header is present it is the only check, so a captured old signature cannot be paired with it.

The catalogue says "32 events" in its heading (the brief says 24). The table lists 31 event names once the capital group is expanded.

## 2. The seven rules, against the code

| # | Rule | Nαn today |
|---|---|---|
| 1 | No Web3 wallet needed; replies carry `success` | Proxim accounts are provisioned invisibly with `POST /wallets`. Nαn deliberately also gives every person its own Circle wallet on Arc, and money is swept there (by design). Every money POST is checked for `success: false`. |
| 2 | Hybrid balances | Read in full: `totalUsd`, `totalNgn`, `onchainUsdc`, `fiatHoldingUsd`, `nairaVaBalanceNgn`, `fiatBalances[]`, `byAccount`, `pendingConversions`. `GET /accounts/me` is used for the owner account. As of the last change, a fresh read also sends `?refresh=true`. |
| 3 | Smart Naira payouts | `POST /payouts/naira` is used for naira held in the person's naira account or held fiat, with the rail named (`preferRail`), never `auto`, so it cannot fall through to someone's USDC. USDC-balance payouts use `POST /offramp/bank-transfer` with `userId` and `autoConvert`. `customerId` is never sent (it is stripped). `POST /global/payouts` is used for other currencies. **This is a deliberate difference from "default to `/payouts/naira` with auto routing"**; see `docs/proxim-held-balances.md`. |
| 4 | No `USC` statements; patch missing fields | Statements are only asked for active fiat accounts. A 422 `validations[]` is read and the screen patches with `PATCH /global/kyc` or `/global/kyb` (`patchWith`). |
| 5 | 202 `bridge_settling`; 409 `identity_already_exists` | 202 is answered with "retry in about 20 seconds" and the app retries. 409 offers the email-code link (`/kyc/link/start` and verify). |
| 6 | PIN guarantee; explicit convert | A wrong PIN is refused (401) and shown as such. `POST /wallets/:id/convert` is used for fees and by the automatic move of held money to the wallet. |
| 7 | Bearer key, Idempotency-Key, signature check | Bearer and the base URL are right. An `Idempotency-Key` is attached to every money-moving POST (19 path patterns, one per attempt). Signature: see section 1. |

## 3. Changed today

- **Webhook signature V2** with the 5-minute window, plus the older signature only when there is no V2 header (`api/_proxim.ts`, `api/_proxim-webhook.ts`). Rotated `whsec_...` secrets and the default SHA-256(API key) both work, as before. De-duplication on `X-Proxim-Delivery` was already in place.
- **`409 idempotency_key_reused`** (Proxim now ties a key to the exact request): shown as "This attempt was already used with different details. Nothing was sent. Please start again."
- **`payout-corridor-status`**: a read-only action for `GET /global/corridors/status` (partner availability and retry-after per currency). No screen uses it yet.
- **Admin dashboard search box** showed a grey block inside the dark header: fixed with the bare-field class.
- Tests: 5 new (V2 signature window, tampering, downgrade, rotated secret; corridor status; reused key).

## 4. Events

All 31 documented event names are known to Nαn, plus the capital and checkout variants, so none is treated as unknown. Acted on: deposits (sweep to wallet, alerts, fees), payouts and off-ramp (order state), withdrawals, KYC/KYB (notices), RFI (alerts), `account.ready`, card events, and refunds. Only logged or used to mark an account as changed: `checkout.*`, `invoice.paid`, `capital.*`, `kyc.naira.liveness_updated`, `deposit.conversion_updated` (it re-reads the order), `developer.ping`.

A payout status `cancelled_before_processing` is new in the docs (funds did not leave; do not auto-resubmit; do not treat as a debit). Nαn maps any "cancel" word to a failed payout. Nothing resubmits by itself, so it is safe, but the screen says "failed" and not "cancelled, nothing left your account".

## 5. Endpoints Proxim has that Nαn does not use (37 of 114)

| Area | Endpoints | Why it matters |
|---|---|---|
| Capital (yield) | `/capital/products`, `/products/{id}`, `/orders`, `/orders/{id}/confirm`, `/withdraw`, `/withdrawal-preview`, `/portfolio/{id}` | A whole product Nαn does not offer. |
| Savings vault | `/savings/rates`, `/deposit`, `/withdraw`, `/position/{id}` | Yield on USDC. Only its fee line is read. |
| Cross-chain intent deposits | `/intents/deposits/near`, `/solana`, `/starknet`, `/robinhood`, `/intents/deposits/{id}`, `/intents/tokens` | Deposit from those networks. Nαn takes Arc, Base, Gateway and Solana through the addresses list only. |
| Naira identity (newer paths) | `/naira/kyc/link` and `/link/{id}` (hosted check with liveness and lost-phone recovery), `/naira/kyc/liveness` and `/liveness/{id}` (Tier 2), `/naira/kyc/verify-direct` | The app still uses the BVN/NIN WhatsApp code flow. Tier 2 raises limits. |
| Risk | `/risk/report` | Nαn screens recipients (`/risk/check-recipient`) but cannot report a bad one. |
| Global | `/global/corridors/status` (now reachable, no screen), `/global/business-categories`, `/global/rfis/{id}` detail read | Category codes are needed for sole-trader business checks. |
| OTP link | `/kyc/link/status/{id}` | Link state is not polled. |
| Payment links | `/payment-links/{id}/checkout` | Public start of a link checkout. |
| Webhooks | `/webhooks/replay/{id}` from a screen | Only available to the admin. |
| Meta | `/docs`, `/docs/topics`, `/openapi.json` | Not needed at run time. |
| Wallet admin | `PATCH /wallets/{id}`, `/freeze`, `/unfreeze`, `/pin` | Exist in the admin tools; customers cannot rotate their own Proxim PIN from the app. |

## 6. Things to do outside the code

1. In the Proxim developer portal, confirm the webhook URL, and check that the key has an expiry and an IP allowlist if your server addresses are fixed.
2. After a signing-secret rotation set `PROXIM_WEBHOOK_SECRET` to the new `whsec_...`.
3. Send a `developer.ping` (admin tools) and a sandbox `deposit.completed` after the deploy, to see the V2 path work end to end on your real URL. The V2 check is new and untested against live Proxim.
4. Ask Proxim: where a refund of a wallet-funded (self-funded) bank payout goes; and whether the `markupBps` field on the naira on-ramp is supported (it is not in the published schema).

## 7. Suggested next builds

1. Hosted Naira verification link plus liveness (higher limits, fewer failed checks).
2. Show corridor availability before a foreign-currency payout.
3. Report-fraud button next to the recipient check.
4. Savings vault and Capital only if you want to offer yield.

## Update (1 Jan 2027, second pass): built

- **Account availability by currency and entity.** KES and GHS are paused for everyone. MXN is businesses only. USD is individuals only. The rule lives in `src/lib/account-currencies.ts` (`accountCurrencyOpen(code, entity)`), is enforced by the server before any fee is taken, and hides those options in the Accounts screen. Existing accounts stay visible.
- **Pending accounts show no coordinates.** An account the bank is still reviewing is treated as pending even if some details came back. Its details, the "Copy bank details" button and the receive-fee note stay hidden, and it is never published to pay pages.
- **Payments cancelled before processing** (`cancelled_before_processing`) are their own final state ("Cancelled"), in the bank-payout receipt and history, and in the other-currency payout screen. They are not counted as a failed payout or a bank failure, and nothing resubmits them.
- **Partner corridor status** is read on the Send abroad screen. When Proxim says a currency is paused, the screen says so with the wait time and the button is disabled. An answer that is not plainly up or down blocks nothing.
- **Report a recipient** (`risk-report`), **business categories** and **email-link status** are available as server actions with client helpers. There is no button for the report yet.

## Still not on Nαn, and why

Capital yield orders, the savings vault, cross-chain deposits from NEAR, Solana, Starknet and Robinhood, the hosted Naira verification link, Tier-2 liveness and direct verify, the public payment-link checkout, and customer PIN rotation. Each is a product or compliance decision (a regulated yield product, a new verification flow), and Proxim's reply shapes for them are not documented, so none could be built safely without a sandbox key to test against.
