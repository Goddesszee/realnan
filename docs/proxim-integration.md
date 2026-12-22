# Proxim integration: playbook coverage

Checked against https://proximfi.xyz/developer/docs/full.md (10 steps). Base URL `https://proximfi.xyz/api/v1`, key from `PROXIM_API_KEY` on the server only.

| Step | What the playbook asks | In NAN |
|---|---|---|
| 1 | No Web3 wallet needed | Customers get a Proxim account on activation (`POST /wallets`) |
| 2 | Naira-only vs Global, never two NGN accounts | Naira track uses `/naira/*`; the global NGN fallback now checks for an existing NGN account first |
| 3 | `/auth/me`, `/accounts/me`, OTP linking | Admin > Proxim (key test, pull accounts), `kyc/link` for existing Proxim users |
| 4 | Customer account and balance | `/wallets`, `/wallets/:id/balance`, shown in Home and the Stablecoin tab |
| 5 | Naira: banks, resolve, KYC, virtual account, on-ramp, payouts | All present (Add money, Send to bank, naira account) |
| 6 | Global KYC, accounts, statements, 27-currency payouts | All present (Accounts, Send abroad) |
| 7 | Virtual USD cards | Quote, issue, top up, reveal, freeze, close. One idempotency key per attempt |
| 8 | Checkout, payment links, receipts | Admin > Proxim: list and cancel sessions, list and deactivate links, open PNG receipts |
| 9 | Savings and Capital | New: Savings (deposit, withdraw all) and Capital (products, reserve, confirm, withdraw) on the Cards page |
| 10 | Webhooks, HMAC, go-live | Raw-body HMAC with constant-time compare, repeat deliveries ignored, money events re-read the matching order |

Idempotency-Key is sent on every money-moving POST in Proxim's list (transfers, offramp, global accounts, global payouts, card issue and top-up, capital confirm and withdraw, savings, bridge, checkout, invoices, naira virtual account).

Not built because Proxim's docs give no request body: creating payment links and the sole-trader business category lookup.
Not built on purpose: rotating a customer PIN (`/wallets/:id/pin`), because NAN cannot prove who is asking without the old PIN.

## One flow for money in and out (22 Dec 2026)

The NAN account (a Proxim customer account) is the only place money is held for naira in and out. Every screen reads the same balance.

- **Balance:** `NanBalanceCard` shows the naira, dollar and euro-coin balance on Add money and Send to bank. Home shows the same figure in `NanAccountStrip` with Add money and Send to bank buttons.
- **Money in:** your own naira account number (any bank, any time), or a one-time bank transfer for an exact amount (`POST /onramp/bank-transfer` with `userId`, so Proxim credits the account balance), or USDC sent from your wallet.
- **Money out:** bank and account, name check, amount, PIN. Proxim pays the bank from the balance (`POST /offramp/bank-transfer` with `userId` and `pin`). Nothing is converted and no wallet signs.
- **Retired:** the open on-ramp and off-ramp routes that took only a wallet address. `create` on `/api/proxim-onramp` and `/api/naira-ramp` now answers 410 `use_account`.
- **Sign-in step:** a person with no NAN account is taken through creating the PIN on the same screen (`AccountGate`).
