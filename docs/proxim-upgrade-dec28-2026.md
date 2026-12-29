# Proxim upgrade (28 Dec 2026)

Checked against full.md, llms.txt, webhooks.md and openapi.json.

## Money model
- Nαn wallets hold every USDC and EURC. Proxim only runs bank accounts (naira, USD, EUR, GBP and others) and cards.
- Held fiat is converted with `POST /wallets/:id/convert` and swept to the person's own wallet (`settle`). Proxim is only given USDC just before a card, payout or network send, and `settle-hold` stops it being swept back first.
- EURC is never sent to Proxim. When a payment needs USDC and the wallet holds too little of it but enough EURC, the shortfall is swapped from EURC first (`src/lib/stable-sources.ts`, used by `useWalletFunding`). Personal wallets only; the business wallet keeps its own USDC-first rule.

## PIN rule
Proxim verifies any `pin` it receives and answers 401 on a wrong one. Customer wallets are checked against Nαn's own PIN record, and the customer PIN is not forwarded: a wallet made without a PIN, or whose PIN was later changed in Nαn, has a different PIN at Proxim, so forwarding it would reject the right PIN. The business owner's own Proxim account (`me`) always sends its Proxim PIN, which Proxim verifies.

## Changes in this upgrade
- `/offramp/bank-transfer` never carries `customerId` (stripped before sending).
- Statements are never requested for `currency=USC`.
- A money-moving POST answered 2xx with `success: false` is a failure, never shown as done.
- A 422 naming missing identity fields now says which check to patch (`patchWith`: `kyc` or `kyb`), and the fix is a PATCH of just those fields.
- `403 account_frozen` on the customer screens gets a clear message instead of "not switched on yet".
- `202 bridge_settling` stays a retry-later answer (about 20s, same Idempotency-Key); `409 identity_already_exists` still offers the email-code link.
- `PROXIM_VA_WITHDRAW` is on by default (set `off` to disable): the PIN guarantee removed the reason it was off.

## Already in place and kept
Smart naira payouts through `POST /payouts/naira` (`preferRail` by where the naira sits), `/global/payouts` for other currencies, hybrid balances read from `/wallets/:id/balance`, Idempotency-Key on every money-moving POST, raw-body HMAC verification (`whsec_` or SHA-256 of the key), delivery-id dedupe, first-attempt freshness check, and all 24 webhook events marking the account as changed.

## Not possible
Proxim has no EURC. EUR exists only as held fiat, which converts to USDC. A single bundled signature for swap plus payment is not possible with the current wallet types (each signs one action), so a swap-first payment asks for one extra approval.

## Second pass (28 Dec 2026, live docs and openapi.json re-read)
- **Naira account to USDC:** `POST /wallets/:id/convert` with `{ currency: "NGN", accountRail: "naira_va", amountMajor?, accountType?, pin? }` + Idempotency-Key. A `status: "converting"` answer (`fundingRail`, `convertedNgn`, `feeNgn`, `totalUsd`, `orderId`, `withdrawalId`) is shown as in progress (about 30 to 60 seconds): nothing is sent on from it, and the USDC is moved to the person's wallet by itself once it lands. Deposits into the naira account cost ₦0; taking money out costs ₦15. The accountRail field is in the guide but not in the OpenAPI schema, so if Proxim ever refuses it, that is the cause.
- **Bank auto-detect:** one `POST /naira/banks/smart-resolve { accountNumber, maxProbe: 4 }` replaces the loop over banks. `matches[]` (holder name and `fraudCheck`) are used first; `candidates[]` are offered when nothing was verified. A caution or high risk shows a warning and a single risky match is never picked automatically. A failed guess is an empty answer. `POST /naira/banks/resolve` is only used once the person picks a bank.
- **Order status:** completed, failed, error, expired and cancelled, or `expired: true` on an order still waiting for money, end the order for good. A finished order is never asked about again. An order whose money has already arrived (processing) is not ended by the expired flag, so a payment in flight is never hidden.
- **KYC:** the ID expiry date is always asked for and sent. A 422 on opening an account that names a missing field (in `validations[]` or in the message) asks only for that field and sends it with `PATCH /global/kyc`, then opens the account again.
- **503 on opening an account:** "Partner bank temporarily busy, try again shortly." with a Retry button. Each try uses a fresh Idempotency-Key.

## Third pass (28 Dec 2026): two NAN BOT alerts
- **503 `http_503` on `POST /global/accounts`** ("One of our partner services is temporarily unavailable"): opening an account is now tried again up to two more times, a few seconds apart, each with a fresh Idempotency-Key (Proxim rolls a failed account back). The owner is alerted only if all three tries fail; the person sees "Partner bank temporarily busy" with a Retry button. `PROXIM_BUSY_RETRY_MS` (optional) sets the first wait; default 1500 ms.
- **`naira_convert_refused`** ("This bank account isn't in the account holder's name"): this comes from Proxim's own naira account to USDC step (its payout leg is refused by the partner bank), so it cannot be fixed from our side. What NAN now does: the refusal pauses naira account conversion for that person for 15 minutes (no repeated asks on every tap or sweep, so no repeated alerts), nothing is taken, and the message says the naira is safe and can still be sent to their own bank account (`POST /payouts/naira`). Naira held in a global NGN pocket is not affected. **Needs Proxim:** ask them to fix or whitelist the `accountRail: "naira_va"` conversion on our key; once they do, no NAN change is needed.

## Fourth pass (28 Dec 2026): full re-check
- All 57 Proxim paths the code calls were compared with the live openapi.json: every one exists. The only non-matches were local routes in `server/proxim.ts`.
- Rules 1 to 7 re-read against full.md, naira.md, wallets.md and webhooks.md: no code change needed (success field, hybrid balances, `/payouts/naira`, no `customerId` on offramp, no `USC` statements, 422 PATCH, 202 retry, 409 OTP link, PIN pass-through, Idempotency-Key, raw-body HMAC).
- Naira account to USDC is still refused by Proxim itself ("not in the account holder's name"). The convert sheet now offers "Send my naira to my bank" next to that message, so the person has a working way to use the money. The fix on Proxim's side is still needed.

## Fifth pass (28 Dec 2026): money lands as USDC by itself, Convert removed
- **Automatic move, app closed.** On `deposit.completed` and `payout.failed` (a refund), the webhook finds the person's wallet from the Proxim id, converts every held currency to USDC and sends it to the person's OWN wallet (`sweepHeld`, `autoSweepForEvent` in `api/_proxim-customer.ts`). The destination is never taken from a request. One sweep per account at a time, and every step uses an Idempotency-Key that repeats inside a five-minute window, so the app and the webhook reaching the same money cannot send it twice. `settle-hold` still keeps it from sweeping money a card, payout or network send has just funded.
- **Queue.** A sweep that does not finish (a conversion still settling, a busy account, a failure) stays in `proxim:sweepq`. `GET /api/misc?route=proxim-sweep` (Vercel Cron, daily at 06:30 in `vercel.json`, `CRON_SECRET` checked) tries each one again. The app still sweeps while it is open. On a plan that allows it, change the schedule to every 5 to 10 minutes.
- **Who is covered.** The Proxim id to wallet link is saved (`proxim:uid:*`) the first time a person's app talks to the server after this release, so people who never open the app again before this deploy are covered only once they do. The owner's own linked account (needs its Proxim PIN) and a business with no wallet saved yet are skipped.
- **Naira.** The naira account is included, through the same route as before. While Proxim refuses that route ("not in the account holder's name") it is skipped, paused for 15 minutes and the naira stays put (Send to bank still pays from it).
- **Convert removed.** The Convert to USDC sheet, the Trade page Convert tab, the Accounts button, `convert-held` and `fiat-to-wallet` are gone. Sending out in the same currency later (for example euros) is Send abroad, which funds the payout from the wallet's USDC just before it runs, so a euro in and a euro out passes through USDC (a spread each way) and Send abroad's 3%.

## Sixth pass (28 Dec 2026): deposit notifications and older deposits in History
- **Notification.** The app tells the person about each bank deposit once (Notifications page, with amount in its own currency, sender and account), per account and per workspace. The first time an account is seen, what is already there is only remembered, so old deposits never arrive as a flood. A deposit still pending is told when it lands. Bank deposits were never turned into notifications before, only chain payments were.
- **Phone alert, app closed.** `deposit.completed` also sends a web push to the wallet's subscribed devices (`pushDeposit` in `api/_proxim-webhook.ts`, `pushToWallet` in `api/_pushscan.ts`), once per reference. It needs the same VAPID keys as the USDC alerts, and the person's phone must have allowed notifications.
- **Older deposits.** History read only this month's statement for each currency. It now reads the five months before as well (finished months are saved for a month, so Proxim is asked once), and the naira account history is asked for 100 rows instead of the default.

## Seventh pass (29 Dec 2026): live docs re-read (full.md, llms.txt, webhooks.md, openapi.json)
- **Rules 1 to 7 re-checked, no change needed:** `success` (never `ok`), hybrid balances, `/payouts/naira`, `/global/payouts`, no `customerId` on `/offramp/bank-transfer`, no `USC` statements, 422 patched with `PATCH /global/kyc|kyb`, 202 `bridge_settling` retried after about 20s, 409 `identity_already_exists` linked by emailed code, PIN verification, `POST /wallets/:id/convert`. The Idempotency-Key list in `api/_proxim.ts` matches the 21 money-moving POSTs openapi.json marks. The signature check (raw bytes, no timestamp prefix, `whsec_` secret or SHA-256 of the key, `sha256=` prefix tolerated, constant time) matches webhooks.md.
- **Deposit rail.** `deposit.completed` now carries `rail`: `global_fiat` (a bank deposit into a global account), `global_fiat_sweep`, `naira_virtual_account`, `naira_onramp`. The 3% received-money fee is taken only on `global_fiat`. A sweep (for example USDC the person sent over to fund a card) is never charged. Events without a `rail` still use the sender check.
- **`deposit.conversion_updated`** (naira account auto-conversion to Arc USDC) now moves the money on to the person's wallet like `deposit.completed` does.
- **Compliance requests (RFIs).** The catalogue now has 32 events, including `rfi.created`, `rfi.updated`, `rfi.completed`, `rfi.rejected`, `rfi.cancelled`, `rfi.expired`. New: the webhook marks the account changed, a phone alert goes to the person on `rfi.created`, the owner gets a NAN BOT alert on `rfi.created` and `rfi.expired`, and the Accounts screen lists open requests with their deadline and lets the person answer in text or say they cannot (`rfi-list`, `rfi-reply`, `GET`/`PATCH /global/rfis`). A person can only list or answer their own requests. Documents are not uploaded from this screen yet.
- **Not used on purpose:** Capital, savings, intents, naira liveness and `risk/*` (not part of the Nαn product, or covered by `smart-resolve`'s fraud check).

## Eighth pass (29 Dec 2026): naira account missing after full verification
- **Cause.** The dedicated naira account is a separate step (`POST /naira/virtual-account`) that only ran when the person tapped "Get my account number" on the Naira screen. A person who was verified some other way (the global photo-ID check, a returning check, or a naira check finished on another device) had no account number, so Home showed "Not set up", and a person verified only by the global check was asked for a BVN again.
- **Fix.** `naira-status` now treats an approved global check as verified, and makes the account at once for any verified person who has no number (once or twice at most per hour; Proxim returns the same account after the first). `kyc.naira.verified` does the same from the webhook while the app is closed. If Proxim's naira side refuses (no naira record), the existing fallback opens the NGN account through the global route when the global check is approved, and never a second NGN account.
- The owner's own account and linked owner wallets are left alone.

## Ninth pass (29 Dec 2026): two naira accounts from two providers
- There are two separate naira accounts from two different providers: the dedicated naira account (BVN or NIN only, `POST /naira/virtual-account`) and the global NGN account a fully verified person (photo ID) gets with the other currencies (`POST /global/accounts`, `currency: "NGN"`, no fee). A person can hold both.
- **Why the global one disappeared.** Since 22 Dec the Accounts model kept only one entry per currency and the dedicated account always won, so the global NGN account was hidden whenever the dedicated one existed. Both are now listed: the dedicated one as NGN, the global one as "Naira (full verification)" (`NGN2` inside the app, shown as NGN). If it is the only naira account it is listed as NGN as before.
- The International account list now ends with the full-verification naira account. Opening it uses the global route; asking for it again returns the one that exists. Opening one never blocks the other.
- The dedicated account is still made automatically once a BVN or NIN check passes. The full check alone does not make it, and does not count as the BVN check.

## Tenth pass (29 Dec 2026): African accounts are free, naira first
- Naira, Kenyan shilling, Ghana cedi and Tanzanian shilling accounts open with no agreement, no opening fee and no monthly fee (`FREE_ACCOUNT_CURRENCIES`). The monthly run skips any of them that had a fee set up before. USD, GBP, EUR, CAD, AED and MXN keep the $1 opening fee and the monthly fee.
- Naira is the first account in every list (International account, Accounts, open-an-account buttons), followed by the other African accounts.
- Asking for an account the bank has not shown details for yet now says so on the screen instead of showing nothing.

## Eleventh pass (29 Dec 2026): audit against all.md, webhooks.md and llms.txt
- **Naira in the dedicated account** is now paid with `POST /naira/virtual-account/withdraw` (`userId, amountNgn >= 100, bankCode, accountNumber, accountName, bankName, narration, pin`), which debits only that account and can never fall through to the person's USDC. `POST /payouts/naira` (rail named) is kept for naira held as global fiat, and for the case where the fee has to ride on the payout as a markup, because only that route carries one. `/offramp/bank-transfer` is only for on-chain USDC (never a naira account balance), and never carries `customerId`.
- **Webhook signature: the live docs differ from the brief, so the code follows the live docs.** webhooks.md says the signature is HMAC-SHA256 of the exact raw body with NO timestamp prefix, there is no `X-Proxim-Timestamp` header, and the delivery id header is `X-Proxim-Delivery` (`wh_...`). The signed `body.timestamp` is checked for first-attempt deliveries (older than 5 minutes is refused; retries and replays are exempt because they arrive late by design). Signing `"{timestamp}.{body}"` would reject every real delivery. Dedupe is by `X-Proxim-Delivery`; the reply is sent within the delivery's 10 second limit.
- **Event names:** the live catalogue is 32 events. Capital events are `capital.order_reserved|order_confirmed|order_updated|order_failed|account_active|account_updated|payout_completed` (not `capital.order.completed`); all of them, and every `deposit`, `withdrawal`, `payout`, `offramp`, `kyc`, `kyb`, `rfi`, `account`, `card`, `checkout`, `invoice` event, mark the account changed so screens refresh.
- **New:** `account.ready`, `kyc.*`, `kyb.*` and `kyc.naira.*` results now send a phone alert (`pushAccountEvent`).
- **Not built, on purpose:** Savings and Capital are not part of the Nαn product (`/savings/deposit` with `autoConvert`, `/capital/orders`).
- **Checked, no change needed:** hybrid balances (`/wallets/:id/balance`, `/accounts/me` for linked accounts, `portfolio` with totals, on-chain coins, `fiatBalances[]` with rail and pending, `byAccount`), read-only linked identities, `GET/PATCH /wallets`, freeze and unfreeze, card unload, no `USC` statements, 422 `validations[]`, 202 `bridge_settling` retry, 409 `identity_already_exists` with `/kyc/link/start` and `/verify`, and an Idempotency-Key on all 21 money-moving POSTs.

## Twelfth pass (29 Dec 2026): a naira deposit left as USDC on the Proxim account
- **Cause.** A deposit into the dedicated naira account is held as naira. The webhook turns it into USDC (Proxim settles that in about a minute), and the USDC then has to be sent on to the person's own wallet. The webhook only has about 8 seconds, and the only scheduled follow-up was the daily run (Hobby plan: once a day), so the USDC could sit on the person's Proxim account until the next day or the next time the app was opened. Naira under N1,000, or USDC under $0.50, was never moved at all.
- **Fix.** While the move to the wallet is not finished, the webhook answers `503 sweep_pending` for a deposit event, and Proxim's own retries (+1.5s, +4s, +30s, +2m, +10m, six attempts) run the move again. The first pass's other work (alerts, receive fee, reconcile) is marked done, so a retry only repeats the move. The smallest naira conversion is now N500 (Proxim's own minimum) and the smallest USDC move $0.25.
- **History.** A naira deposit that Proxim has already converted (`sourceCurrency: NGN`, `sourceAmount`) is kept in History as naira.
- **One-time naira transfers** already send the USDC straight to the person's wallet (`recipientAddress`); only the dedicated account has to be swept.
- **Still needs a PIN:** a wallet linked to the developer's own Proxim account (the owner) is never swept by the server, because that account's PIN is never stored. Its money is moved from Held money with the PIN.
