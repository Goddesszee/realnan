# Personal and Business accounts on NAN: how to build it

Checked against Proxim's docs on 22 Dec 2026. **Built on 22 Dec 2026** (see "What was built" at the end).

## What Proxim actually supports

| Fact from the docs | Meaning for NAN |
|---|---|
| Every customer is an API-provisioned wallet with its own numeric `userId`, its own PIN, its own KYC status and its own accounts (`POST /wallets`). | The natural unit for "an account" is one Proxim customer. |
| Individuals use `POST /global/kyc` (optional sole-trader `business: { categoryCode, subCategoryCode }`). Companies use `POST /global/kyb`, `/global/kyb/documents` and `/global/kyb/submit`, polled with `GET /global/kyb/:userId`. The KYB route is described as "developer **or business customer**". | A business customer is a second customer that passes KYB. |
| `GET /wallets/me/balance` and `/accounts/me` are described as covering "both Personal and Business scopes", and `?accountType=business` is mentioned. Both appear only in the lookups for the **developer's own** account. | Proxim does not document a second (business) scope on one customer. Do not rely on one `userId` having two scopes. |
| Naira track (`/naira/kyc/*`, BVN or NIN) is for individuals. Global track (KYC or KYB, then `POST /global/accounts`) is for USD/GBP/EUR/CAD/AED and for NGN, cards and 27-currency payouts. One person never gets two NGN accounts. | A company gets its NGN account through the global track (KYB then `currency: "NGN"`), not through BVN. |
| Banking partners reject a repeated BVN, NIN, ID or registration number. | A director who is also the personal account holder may be refused on the business check. This is not documented either way and must be tested. |
| Each non-NGN account is billed monthly to **your** developer wallet. | A business account adds cost per user. Decide whether to charge for it. |
| Each customer has its own Arc deposit address and gasless `POST /transfers` (PIN, min 0.01 USDC). | Moving money between a person's personal and business accounts is an internal USDC transfer. |

## Recommended model: two Proxim customers under one NAN wallet

```
NAN wallet 0xabc...  (one sign-in, one device token)
 ├─ Personal  -> Proxim customer A  (externalId nan_<hash>)   PIN A, KYC / BVN, naira + USD..AED accounts, cards
 └─ Business  -> Proxim customer B  (externalId nanb_<hash>)  PIN B, KYB, NGN + USD..AED accounts, cards
```

Why: it is the only shape the docs support end to end. Balances, PINs, cards, payouts, statements and limits stay separate with no shared state, and a business can be closed or frozen without touching the person.

### What changes in the code

| Area | Change |
|---|---|
| `api/_proxim-customer.ts` | Add `kind: 'personal' \| 'business'` to the saved record. Personal keeps today's key (no migration). Business uses `proxim:cust:<env>:<address>:business`. `activate` for business needs the personal device token first, then creates the second wallet with its own PIN. Every action takes `accountKind` and uses that record's `userId` for `uid` / `gid`. |
| Same file, new actions | `business-kyb-submit` (`POST /global/kyb`), `business-kyb-doc` (`/global/kyb/documents`, keys `certificate_of_incorporation`, `memorandum_of_association`, `proof_of_address`, `identity`), `business-kyb-status` (`GET /global/kyb/:userId`). Account opening reuses `global-account-open`, and NGN is allowed for business only. |
| Per-account storage | Anything keyed by wallet address must also carry the kind: payout list `proxim:payout:wallet:<address>`, daily limits `ramp:day:<address>`, onramp orders, capital order owner. Otherwise the two accounts share history and limits. |
| `src/lib/proxim-customer.ts` | `callCustomer` sends `accountKind` from one place. A `getActiveKind` / `setActiveKind` pair is kept on the device. |
| State | `activeAccount: 'personal' \| 'business'` in `appStore`, persisted. `useProximAccounts(address, kind)`, `useCustomer`, `useNanBalance` and `AccountGate` take the kind. |
| Screens | A Personal / Business switch in the Home header and the Accounts page. Business shows "Open a business account" (business name, registration number, director, documents, PIN) until KYB is approved. Send to bank, Add money, Cards and Savings follow the active account with no other change. |
| Between accounts | "Move money" between Personal and Business: `POST /transfers` from the source customer to the other's Arc address, source PIN. |

Estimated size: about a dozen existing files plus one new KYB screen. Because it changes how every Proxim call picks its customer, build it as one planned change, not piecemeal.

## Alternatives considered

- **One customer, tag the account in NAN only.** Cheapest, but Proxim sees one KYC identity, so a company cannot pass KYB and money, limits and statements mix. Not suitable for real business use.
- **Use the owner's business account for everyone** (the existing "owner link"). That is NAN's own Proxim account, meant for the NAN operator, not for users. Do not reuse it for customers.

## Verify with Proxim in the sandbox before building

1. `POST /global/kyb` with a `userId` created by `POST /wallets` (a customer, not the developer): is it accepted, and what is the exact body?
2. Does a director whose ID is already on a personal KYC record get refused on KYB?
3. Does `GET /wallets/:businessUserId/balance` return `fiatBalances` and `nairaVaBalanceNgn` for that customer alone?
4. Can a business customer open NGN through `POST /global/accounts` without a BVN?
5. Is the monthly account charge the same for a business customer?

If any answer is no, the recommended model still holds but the business flow narrows (for example, USD/GBP/EUR only).

## What was built

- One NAN wallet, two Proxim customers. Personal keeps its old record. Business is `proxim:cust:<env>:<address>:business`, created with externalId `nanb_<hash>`, its own PIN, and the personal device token (one unlock opens both).
- Every Proxim call carries `accountKind`. The open account is kept on the device (`useAccountKind`). A call for an unopened business account answers `business_not_set_up`, never the personal account.
- Business check: `business-kyb-submit`, `business-kyb-doc`, `business-kyb-finalize` (Proxim `/global/kyb`, `/global/kyb/documents`, `/global/kyb/submit`); status is read from `/global/kyb/:userId` into the same shape the person's check uses. Screen: `BusinessKyb`.
- A business gets NGN through `global-account-open` after the check. BVN, NIN and the naira-account steps are refused for it.
- `move` sends USDC between the person's two accounts (`POST /transfers`, source PIN, one idempotency key per attempt). Screen: `MoveMoney`, the "Move" button on Accounts.
- Switch (`AccountSwitch`) on Accounts, Add money, Send to bank, Cards, Send abroad and Other networks. Home stays on the personal account.
- Transfer history is kept per account (orders carry `kind: "business"`). Linked and owner accounts never apply to a business account.
- Daily payout limits are still counted per wallet address, so both accounts share one daily allowance.
- Still to confirm with Proxim (the questions above): the exact KYB body for a customer, whether a director already on a personal check is refused, and the monthly account charge.

## Update (22 Dec 2026): business account lives in the Business section

- The Personal | Business switch is removed from every screen. Add money, Send to bank, Accounts, Cards, Send abroad and Other networks are personal only.
- The business account is opened and run in More > Business account: open with its own PIN, company check (KYB), bank accounts, balance, and moving money between the two accounts (either direction).
- The open account is kept in memory only. It is business only while that page is open.
- Not available for the business account for now: sending to a bank, cards and sending abroad (they were only reachable through the switch).


## Update (24 Dec 2026): Switch workspace on Home

- Tapping the profile at the top of Home opens **Switch workspace** (Personal, Business, and a Switch button). The open workspace is saved on this device per wallet, so a reload stays where the person was. `src/lib/proxim-customer.ts` (`getKind` / `setKind`) holds it, and every Proxim call already sends it as `accountKind`.
- While Business is open, the header shows the company name and "Business", and Home shows only the business account: its USDC balance, its bank accounts, its activity. The personal wallet's balance, activity, chains and rewards are not shown or counted.
- What works in Business: Transfer (USDC to a Nαn name or Arc address with the business PIN, send abroad, send to bank), Top up (bank transfer in every currency, receive to the business Arc address, move money from personal), Cards, Accounts, Move money (either direction), company check and its bank accounts.
- Not in Business, on purpose: Buy with card (the card purchase lands in the personal wallet, so it is hidden; top up personal and move it across), BVN and NIN naira steps, Exchange and Convert to USDC in my wallet, Rewards, Other chains, Scan to pay, My code and Nαn name (they belong to the personal wallet).
- Still tied to the personal NAN wallet even while Business is open: Invoices, Batch payroll and Statements (they sign from the wallet), the 2% card fee and the 1% buy-USDC fee (paid from the wallet), and the daily bank-payout allowance (shared per wallet).
- The company's registered name is saved when the company check is submitted and returned by the `kinds` call for the switch to show.


## Update (24 Dec 2026, later): business tools follow the workspace

- The Business and Rewards tabs are gone from the bottom bar (Home, Cards, Agent Wallet remain). Business tools are reached from the business Home shortcuts and from Me > Tools > Business tools. Rewards moved to Me > Tools.
- Cards show only the open workspace's cards (titled "Business cards" in business). Business Home has no Cards button; Move money opens the move-money sheet directly.
- Invoices: made in business, they pay into the business account's own Arc address, are tagged `workspace: business` and are listed only in business. Personal invoices are listed only in personal. A Nαn name is not used in business (it points at the personal wallet).
- Payroll: in business each person is paid from the business account with the business PIN (`net-withdraw` on Arc, one attempt id per person, nobody is paid twice on retry). The server allows 100 business withdrawals an hour (10 for personal). Smallest payment 0.50 USDC.
- Recurring: business schedules are kept on this device only, are never sent to the server (so the cron cannot run them) and are never run automatically, because the PIN is never stored. They show as due and are paid with a PIN each time.
- The USDC in the personal Nαn wallet (on chain) is not the business account's balance. To use it in business, send it on chain to the business Arc address (Top up, Receive crypto), or use Move money for dollars held in the personal Proxim account.


## Update (24 Dec 2026): separation pass
- Statements and the Activity page show only the open account: in business, the business account's own records (`useBusinessActivity`); the agent wallet, personal schedules and the personal wallet's activity are left out.
- Every account has its own statement (Profile > Statements, `useStatementAccounts`): personal can print the wallet or any bank account; business can print only its own bank accounts. A PDF is one account in its own currency, with that holder's name and that account's balance. The "all accounts" view is CSV and JSON only.
- A business has its own Nαn name, registered to the business wallet (Profile > Business Nαn name). It never changes the person's own name.
- The daily bank-payout allowance is counted separately for the business account.
- Still shared on purpose: the card fee and the buy-USDC fee are paid on chain from the personal NAN wallet; the account's sign-in and device token (one unlock opens both); the Nαn name (personal only).

## Update (24 Dec 2026): business USDC and EURC wallet
- For people signed in with a Circle account (email or Google), the business account gets its own Circle wallet on Arc (EOA, made with the reference `nan-business`), approved with the person's own PIN. Nαn holds no key. It is created from Home > Accounts > Stablecoins ("Create your business wallet").
- That wallet holds the business's USDC and EURC. Transfers, payroll and recurring payments in business are sent from it. Invoices and "Receive crypto" pay into it. Home's business balance is the wallet plus the Proxim side.
- Proxim keeps only the fiat side for business: bank accounts, cards, payouts. "Move money" has a "Wallet and bank side" section to move USDC between them (wallet to bank side is an on-chain transfer, bank side to wallet uses the business PIN).
- Browser-wallet and passkey sign-ins have no Circle user, so they keep the Proxim-held business balance exactly as before.
- Not yet covered: the business wallet's own transaction history on Home, and the card and buy-USDC fees (still paid from the personal wallet).
- Untested against live Circle in the sandbox (no keys): wallet creation, listing by reference, and PIN-approved transfers need a testnet run before mainnet.

## Update (24 Dec 2026): paid from the person's own wallet
- Cards: a top-up or new card adds only the shortfall from the person's wallet (the business wallet in business) just before it is used.
- Card fee: paid from the business wallet in business. The server only accepts that wallet after Circle confirms, with the person's own session, that it is theirs (`register-biz-wallet`); the quote, amount and time checks still apply.
- Send abroad: the shortfall for a payout is sent from the wallet just before the payout.
- Send to bank (USDC): leaves the business wallet in business, never the personal wallet. A business with no wallet pays from its naira account only.
- USDC the bank side still holds can be moved to the wallet from Accounts > Stablecoins ("held on the bank side").
- Still on the old model: browser-wallet and passkey sign-ins have no business wallet (no Circle user), so their business money stays on the bank side; EURC is not swapped to USDC automatically; the buy-USDC fee is paid from the personal wallet.

## Update (24 Dec 2026): business wallet for passkey and browser-wallet sign-ins
- These sign-ins have no Circle account, so the business wallet is a separate Circle account of its own (email code and a PIN), set up from Home > Accounts > Stablecoins > "Create your business wallet". The person holds the keys; Nαn holds none.
- The server keeps that Circle session sealed beside the account (`auth:circlebiz:<uid>`), refreshes it (`circle-biz-session`) and saves it only after Circle confirms it (`circle-biz-bind`). The wallet may not be the account's main wallet or another account's wallet. It is dropped on "sign out everywhere", kept on a normal sign-out so the email code is not needed again.
- A browser-wallet user must be signed in to a Nαn account (a server session) to have one. Payments from this wallet use its own session (`bizSession` in the Circle transaction hook), never the main one.
- The card fee accepts this wallet as payer after the server confirms it from the saved session (`register-biz-wallet` with no token).
- Untested against live Circle (no keys in the sandbox): the email code, PIN setup and PIN-approved transfers for this second Circle account need a testnet run.

## Update (24 Dec 2026): notifications per workspace, Google sign-in
- Notifications are tagged with the workspace they were made in (`workspace`), and the bell, its unread count and the Notifications page show only the open workspace's. Payment notices from the personal wallet are personal; support replies belong to the person and show in both. "Mark all read" marks only the open workspace's.
- The Agent Wallet is one wallet per sign-in and is the same in both workspaces (not split).
- Google: right after the Google account sign-in, Circle's own Google step now first asks Google quietly (no prompt). If Google cannot answer quietly it asks the normal way once, automatically.

## Update (24 Dec 2026): business Exchange, card withdraw straight to the wallet
- Business Home shows Exchange once the business wallet exists. It opens a swap-only Trade page made from the business wallet (its own Circle session; bridge and convert stay personal). Business swaps are not written to the personal activity list.
- Withdrawing from a card takes the dollars off the card and sends them on to the person's own wallet in the same step (business: the business wallet). If the second step fails, the dollars are safe in the card wallet and the "held on the bank side" row under Accounts moves them.
- A card top-up is one step from the wallet: the amount goes from the wallet to the card wallet and onto the card in the same tap. The hop through the card wallet is Proxim's: a card can only be loaded from the balance at its own Arc address.


## App lock (24 Dec 2026)

- Settings > App lock: the person chooses how long they can be away before they must sign in again (as soon as they leave, 1 minute, 5 minutes (default), 15 minutes, 1 hour, never = the 7-day limit).
- The choice is saved on the account (`auth:idle:<uid>`) and follows the person to other devices. The server enforces it: a session carries an idle limit (never under 2 minutes) and ends when the person is not seen for that long. While the app is open and being used, the page sends a ping about every 45 seconds. See `api/_auth-core.ts` (`getSession`, `touchSession`, `saveLockChoice`) and `src/lib/app-lock.ts`.
- When the time passes, the app is covered by "Welcome back" and the server session is ended. Passkey accounts unlock with one passkey or fingerprint prompt (a fresh sign-in). Email and Google accounts go to the normal sign-in screen. Data on the device is kept.
- Sessions made before this change get their limit the next time the person opens Settings or signs in.
- Phone unlock (email and Google accounts): Settings > App lock > "Unlock with phone lock" adds a key kept in the phone's secure hardware (WebAuthn, `api/_device-key.ts`, `src/lib/device-unlock.ts`). Using it needs the phone's own fingerprint, face, PIN or pattern. With it on, locking marks the server session locked (it serves nothing, and `session` only says `locked`) instead of ending it, and the phone's signature over a one-time challenge unlocks it. A locked session is not cleaned up by the idle limit, only by the 7-day limit. Signing out everywhere removes all phone keys. Without a phone key, locking ends the session and the person signs in again.
