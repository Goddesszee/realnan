# Proxim docs check: held balances and enabling transactions (22 Dec 2026)

Read from https://proximfi.xyz/llms.txt, /developer/docs/full.md, the topic pages and /api/v1/docs.

## What the docs now say

| Topic | What Proxim documents | NAN before | NAN now |
|---|---|---|---|
| Where money sits | Three places. Global accounts (USD, GBP, EUR, CAD, AED, NGN, KES, GHS, TZS, MXN) and the dedicated naira account **hold fiat**. Dynamic on-ramp and crypto deposits settle as **on-chain USDC**. | Only the USDC on Arc was spendable. Held naira was shown but could not be paid out. | Held naira can be paid to a bank from Send to bank (switch below). |
| One-call balance | `GET /wallets/:id/balance` (also `me`) returns `fiatBalances`, `nairaVaBalanceNgn`, `onchainUsdc`, `totalUsd`, `totalNgn`. The per-endpoint reference still shows the older USDC-only shape. | Statements and account reads. | `nairaVaBalanceNgn` fills the naira figure when the account read gave none. `fiatBalances` is **not** used: its unit is not documented and statements are in minor units. |
| Spend held naira | `POST /naira/virtual-account/withdraw` with `userId`, `amountNgn`, `bankCode`, `accountNumber`, `pin` ("pin for owner accounts"). | Not used. | New `naira-withdraw` action, OFF by default. |
| Spend held global fiat | `POST /global/payouts` spends held fiat first. `POST /wallets/:id/convert` moves held fiat to USDC. | Payouts already work. | `convert` not built: Proxim gives no request body. |
| History | `GET /wallets/:id/transactions` (also `me`). | History comes from monthly statements. | Unchanged. Response shape not documented. |
| Deposits | Every deposit fires a signed `deposit.completed` webhook. | Verified, stored, order re-read. | Unchanged. |
| Already verified | `POST /naira/kyc/start`, `/global/kyc`, `/global/kyb` on a verified person return 200 with `alreadyVerified: true`. | The naira screen sat on the BVN form. | The naira screen now goes straight to the account. |
| PIN | Pass `pin` when creating a wallet if it will pay out or issue cards. Rotating is `POST /wallets/:id/pin`. | Already sends the PIN at setup. | Unchanged. |

## Held naira payouts: switch on only after this test

Proxim lists `pin` for this route only "for owner accounts". Nothing in the docs proves Proxim checks a **customer's** PIN here. NAN never stores PINs, so it cannot check one itself. Until the test passes, the route stays off.

1. Use a live key with a small funded naira account (for example ₦1,000 held).
2. Set `PROXIM_VA_WITHDRAW=on` on the server and redeploy.
3. Send ₦1,000 from Send to bank > Naira account with a **wrong** PIN. It must be refused and the balance must not change. If Proxim pays it, set the flag back to off and tell Proxim.
4. Send ₦1,000 with the right PIN. Check the bank is paid and the held balance fell by ₦1,000.
5. Open Admin > Proxim and read the balance outline for `nairaVaBalanceNgn` and `fiatBalances` so the unit of each is known before they are used further.

Safeguards in the code: one attempt reaches Proxim once (a repeat of an attempt that never answered is stopped with "check your balance"), daily cap `RAMP_DAILY_NGN` (default ₦100,000,000), single cap `RAMP_MAX_NGN` (default ₦50,000,000), minimum `RAMP_MIN_NGN`. Orders have no status route at Proxim, so they show "Sent to your bank" and stay in History as processing.

## Not built, and why

- `fiatBalances` as a balance source: unit not documented.
- `POST /wallets/:id/convert`: no body documented.
- `GET /wallets/:id/transactions`: no response shape documented.
