# How Proxim's own app does it (read from the public web app, 22 Dec 2026)

Source: the web app Proxim serves at proximfi.xyz/app (its public JavaScript bundle). Proxim's Telegram bot source (github igboze/PayIt) is no longer public, so it could not be read.

## Verified in Proxim's own app

| Topic | What its app does |
|---|---|
| Sign-in | Passkey, Google or email code, then a PIN to unlock. The app uses its own session API (`/auth/*`, `/accounts`, `/balances` ...). That is **not** the developer API NAN uses (`/api/v1` with a key). |
| Personal and Business | One login, two accounts. `GET /accounts` lists them and `POST /accounts/switch { accountType }` changes the open one. Balances, transactions, deposits and global accounts all take `accountType`. Business adds `/kyb/submit` and `/business/*` (invoices, payroll, bills, cards). |
| Balance reply | `totalUsdc`, `onchainUsdc` (number) and `fiatBalances` as a **list** of `{ currency, available }`. Held fiat is shown in its own currency with a "Move On-Chain" button (action `fiat.to_onchain` with `currency`). Its text: "Bank deposits stay in their received currency and can be spent directly across currencies." |
| Add money | `POST /deposits/ngn { amountNgn, accountType, rail }`, a card link `GET /deposits/card`, crypto `POST /deposits/crypto/intent` and `/deposits/crypto/sweep`. |
| Naira identity | `/kyc/paj/start`, `/verify`, `/resend`, then `/kyc/paj/virtual-account`. Global identity is `/kyc/submit`, company is `/kyb/submit`. |
| Withdraw | `/withdrawals/chains`, `/withdrawals/tokens`, `/bridge/moves`, bank payouts through confirmed "actions" (PIN or passkey). |

## What NAN now matches

- Held balances: NAN reads `fiatBalances` in the list form above (and a map form), in each currency's own units, and uses it for currencies where the account and statement reads gave nothing. `onchainUsdc` is read as the on-chain dollars.
- Naira identity, global identity, company check and crypto deposits already follow the same steps through the developer API.

## What cannot be copied exactly, and why

- **One login, two accounts with `accountType`:** this is Proxim's session API. The developer API documents no `accountType` on a customer (only on the developer's own account). NAN keeps two Proxim customers under one NAN wallet. Not proven either way until a business customer is tried with a live key.
- **"Move On-Chain" for held fiat (`/wallets/:id/convert`):** the developer API gives no request body. Not built.
- **Card deposit link:** exists in Proxim's app. The developer docs do not list it.
- **Whether a customer's PIN is checked on `/naira/virtual-account/withdraw`:** not shown by either source. The route stays off until tested.

## Still unproven without a live key

Run `bun run proxim:check` with the live key (it now prints the field names of a balance reply) and compare with the list above before trusting any balance screen.
