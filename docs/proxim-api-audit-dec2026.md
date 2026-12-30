# Proxim API audit and upgrade (22 Dec 2026)

Checked against the live docs: `llms.txt`, `developer/docs/full.md` (all.md), `wallets.md`, `naira.md`, `global.md`, `quickstart.md`, `cards.md`, `webhooks.md` and `/api/v1/docs`.

## Where your brief and Proxim's docs disagree (docs followed)

| Your brief | What Proxim documents | What NAN does |
|---|---|---|
| Webhook signature `HMAC(secret, "{X-Proxim-Timestamp}.{body}")`, header `X-Proxim-Delivery-Id` | `HMAC-SHA256(SHA-256(API_KEY.trim()), rawBody)`, no timestamp header, delivery id in `X-Proxim-Delivery` (envelope `id` too) | Docs followed. The >5 minute check uses the envelope `timestamp` (it is inside the signed body) on a first delivery only. Retries (up to ~13 min later) and replays keep their original time, so they are exempt. |
| `accountType: "business"` on `/offramp/bank-transfer` | Not listed for that route | Not sent. NAN's business account is its own customer wallet. |
| `narration` on `/naira/virtual-account/withdraw` | Route lists `userId, amountNgn, bankCode, accountNumber, pin (owner accounts)` | Not sent (Proxim's validator rejects unknown fields). |
| `railKey: "ngn_nip"` | Not in the docs; rails come from `GET /global/corridors` | Rail and required fields are read from corridors at run time. A required field we cannot fill stops the payout with a clear message. |
| `POST /wallets/:id/convert` | No request body documented | Not built (would be a guess). |
| `usdToNgnRate`, `byAccount`, `baseUsdc`, `gatewayUsdc`, `sourceCurrency`/`sourceAmount`, `linkedIdentity`, `bridge_settling`, 422 `validations[]` | Not in the docs read | Read defensively: used when present, left out when absent, never invented. |
| Customer wallets need no PIN | Documented: customer wallets (userId < 0) are spent server-to-server with no PIN; only the developer's own account needs one | NAN still sends the PIN the person typed. See the security note. |

## Security note (superseded 28 Dec 2026: see docs/proxim-upgrade-dec28-2026.md)
Because Proxim no longer promises to check a customer PIN, a PIN typed in NAN may not be verified by anyone for the new held-naira routes. Those routes (`naira-withdraw`) therefore stay OFF until `PROXIM_VA_WITHDRAW=on`, which should be set only after a wrong-PIN test on a small amount, or once NAN checks PINs itself.

## What changed
- Balance: unified portfolio (`totalUsd`, `totalNgn`, `usdToNgnRate`, on-chain coins, `fiatHoldingUsd`, `nairaVaBalanceNgn`, every `fiatBalances` pocket with `pending`, `accountRail`, `accountType`, `byAccount`). Correction (30 Dec): Home does NOT use Proxim's `totalUsd`; it adds the pieces itself (wallet + USDC at the bank + each held currency at Nαn's own exchange rates). Proxim's `totalUsd` is not yet used as a cross-check (see docs/proxim-ux-model.md).
- Routing of held naira by pocket: naira account -> `/naira/virtual-account/withdraw`; held global NGN -> `/global/payouts/quote` then `/global/payouts`; USDC -> `/offramp/bank-transfer` (optional `autoConvert`).
- `/transfers` between a person's own accounts uses `toUserId` + `autoConvert`.
- `202 bridge_settling`: "converting" state, retried after the stated wait with a fresh reference. `422`: names the missing field, never retried. `409 identity_already_exists`: offers the email-code link.
- Linked read-only accounts: balances shown, every outbound action refused.
- Statements only for real fiat currencies. Transactions merged from `/wallets/:id/transactions`.
- Idempotency-Key on every money-moving POST in Proxim's list, including convert, unload, onramp, savings, capital, payment links.
- Webhooks: dedupe by delivery id (marked after handling), stale first deliveries refused, all 24 events mark the account changed, payout and withdrawal events update held-naira orders. Screens poll one cheap `changes` value instead of Proxim.
- New: card unload; admin customer list, rename, freeze / unfreeze, webhook address, replay, sandbox simulator.

## Deploy checklist
- Vercel environment (Production): `PROXIM_API_KEY`, the Redis variables, and `PROXIM_VA_WITHDRAW` (leave off until the wrong-PIN test).
- Webhook address at Proxim: `https://<your-domain>/api/proxim/webhook`. Live events only reach a `prx_live_` key.
- After deploying, send one `developer.ping` (Admin > Proxim > Customers and webhooks) and check the event appears in the events list.
