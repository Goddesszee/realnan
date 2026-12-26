# Business account audit (26 Dec 2026)

Read-only. Nothing in the code was changed. Three reviews covered the Proxim server code, the other server code, and the browser. I opened the code for the critical and high findings myself and confirmed them (C1, H1, H2, H3, H4 below).

## Verdict
The design is right: one wallet, two separate Proxim customers (personal and business), each with its own id, PIN, KYC or KYB, cards and bank accounts. Most storage is split by account, and the fees apply the same way to both. The build does not yet match that design in about a dozen places. **It is not safe to call the business account done.** One gap lets a business account pay a Nigerian bank without any identity check, and two let a stolen device token redirect business money.

Tests: all pass (24 + 23 + 40 in the related files), but none cover the findings below.

## Must fix before real money (critical and high)

| # | Finding | Where | Fix |
|---|---|---|---|
| C1 | A business account that never passed KYB can pay a Nigerian bank from its wallet. The identity check answers "verified" for any business record, and a business record is created with only the personal device token and a 4-digit PIN. | `api/_proxim-customer.ts` (`nairaIdentity`), `api/_proxim-offramp.ts` (create) | For business, read the KYB status and require "approved". Fail closed. |
| H1 | Business money can be redirected without a PIN. `register-biz-wallet` accepts any Circle user's business wallet and overwrites the saved sweep address. `settle` then moves the whole business balance there with no PIN. | `api/_proxim-customer.ts` (`register-biz-wallet`, `settle`) | Require the signed-in session to own the wallet. Set it once. Changing it needs the business PIN. |
| H2 | An invoice can be marked paid by any unrelated USDC transfer of about the same amount (within 1%). A transfer hash can pay several invoices. | `api/payments-data.ts` (`findMatchingTransfer`) | Record each transaction hash once. Require at least the amount due. Never mark paid on an amount match alone. |
| H3 | A business wallet-funded payout counts against the personal daily limit and lands in the personal payout history. | `api/_proxim-offramp.ts` (create) | Add the account kind to the day key and to the order. |
| H4 | The card fee credit is keyed by wallet address only, so a fee paid for a personal card is used by a business card, and the reverse. | `api/_card-fee.ts` | Key it by address and account kind. |
| H5 | On sign-in, the "main wallet" can become the business wallet, because the picker only skips the agent wallet and both are Arc wallets. A returning email or Google user could get a new account holding only the business wallet. | `api/_auth.ts` (`primaryWallet`) | Sort the business wallet last, or exclude it. Add a test. |
| H6 | The business card fee can be paid from the personal wallet when the business wallet is not loaded yet, or a lookup failed. | `src/components/cards/useCardFee.ts` | Stop with "Create your business wallet first" when in business and there is no wallet. |
| H7 | Scan to pay and My code appear in Business and use the personal wallet and name. | `src/components/home/HomeHeader.tsx`, `src/components/pages/HomePage.tsx` | Hide both in Business. |
| H8 | There is no KYB check on the other business actions on our side (move, withdraw, payout, cards, open account). Proxim may refuse them, but that is not confirmed. | `api/_proxim-customer.ts` | One shared KYB check for money-out actions. Confirm with Proxim. |

## Medium

- Buy with card and Fiat to wallet in Business send money to the personal wallet (`onramp-create`, `fiat-to-wallet`). Refuse them for business.
- `link-remove` in Business deletes the personal linked-account record. Refuse it for business.
- The company check can be given personal KYC steps (`global-kyc-submit`, `-doc`, `-patch`). Block them for business.
- Card issue, top-up, close and freeze need no PIN for customer wallets. Same for both accounts. Decide whether to add a PIN.
- PIN lockout is counted after the check, not before, so parallel guesses can pass the limit. Count first.
- Business invoice notifications carry no workspace, so they appear in the personal feed (and the reverse). Invoices can show the personal login email as the business email.
- The server does not enforce the personal and business split for invoices, payment requests or recurring tasks. Only the screens filter. Business recurring tasks can still be saved on the server (agent path), which the design says must not happen.
- Invoices page counts, the headline and the income statement use both workspaces. Business customers are added to personal contacts. Invoice Autopay creates a personal schedule.
- The More page shows Gateway and Sell safely in Business. They use the personal wallet. Many other views are reachable in Business by link.
- Bank recents, the pending card fee and a few caches are not split by account. Logging out leaves the workspace, cached balances and bank history on the device.
- The business wallet of an email or Google user is not in the server's list of the person's wallets, so its bank details are never published and its activity and push are refused.
- Business swaps pass the wrong wallet type (`SCA`, but the business wallet is `EOA`). Not tested live.
- Admin cannot see business accounts. Business volume is counted inside the person's volume.
- The Express server has no business wallet actions (Vercel does).
- The business statement leaves out the business wallet's payments and balance.

## Low
- One device token opens both accounts and never expires. Anyone holding it can run every action that has no PIN.
- A missing or odd account kind falls back to personal. Money actions should require it.
- Move money: the attempt id is not tied to the amount.
- Shared attempt keys across users for naira account withdrawals. Same Redis name used for two meanings.
- The recurring-payments cron cannot pay anything today (no stored user token). Its header comment is wrong.
- Several lines in `docs/personal-business-accounts.md` are out of date: owner and linked accounts do apply to business for an admin-linked wallet, the card fee is 3% not 2%, and passkey accounts do have a business wallet.

## Checked and fine
- A call for an unopened business account answers "business not set up" and never uses the personal account.
- Customer ids come from the saved record of the chosen account. A browser cannot choose the destination for Move money or Settle.
- Owner exemptions (no fee) cannot be reached from a business account or a normal user.
- Naira 0.6%, international 3% and card 3% apply to business exactly as to personal. Fee marks and credit are separate per account.
- PIN: salted hash, 5-try lockout per account, never logged, never returned.
- Rate limits are per customer, so the two accounts do not share them.
- Fees shown on screen match what the server charges.

## Suggested order
1. C1, H1, H5, H6, H7 (money and wrong-wallet risks).
2. H2, H3, H4, H8 and the medium Proxim items.
3. Workspace separation on invoices, notifications, logout cleanup, More page.
4. Update the design doc.

## Not tested
Nothing was run against live Proxim or Circle. Whether Proxim itself refuses money-out for an unverified business is unconfirmed.

## Status after fixes (26 Dec 2026)

Fixed (with tests): C1 and H8 (a business must pass its company check before sending money out, paying a bank, opening accounts or making cards), H1 (business wallet registration needs the signed-in owner and is set once; changing it needs the business PIN), H2 (an invoice is paid only by a payment of at least the amount due, and one payment settles one invoice), H3 (business bank payouts have their own daily limit and history), H4 (card fee credit is kept per account), H5 (the main wallet is never the business or agent wallet), H6 (a business card fee is never paid from the personal wallet), H7 (Scan to pay and My code hidden in Business), PIN tries are counted before the check, and the personal-only actions (card to wallet, convert to wallet, link, personal ID steps) are refused for a business.
Also fixed: Gateway and Sell safely hidden in Business, invoices page counts and income statement use the open workspace only, no personal email on business invoices, no business customers in personal contacts, no Autopay in Business, business invoice notifications go to the business bell, bank recents and the pending card fee are kept per workspace, and signing out or switching account clears the workspace, business wallet cache, bank recents and saved balances.

Second round (26 Dec 2026, later), all with tests unless noted:
- Card issue, top-up, withdraw from a card and close now need the wallet PIN (the business account PIN for an owner account). Without it, nothing reaches the card partner and no fee is taken.
- The device token alone opens nothing: the signed-in session must own the wallet too. This covers the business account, which shares the token.
- The business wallet an email or Google sign-in registered is now one of the person's wallets for the server (bank details, activity, push). Only a wallet registered by the signed-in owner counts.
- Swaps are built for the wallet's real account type (the business wallet is a plain account, not a smart one). Not tested against live Circle.
- Admin: Users & Wallets now lists business accounts (owner, name, company check, wallet). It reads NAN's own records, and shows "Check not confirmed" until the person next uses the account. Vercel only (the Express mirror has no admin route for it).
- The business statement now includes the business wallet (USDC and EURC) with its payments, balances and address. Not tested live.
- Business schedules are never sent to the server, from the page or from the agent, and the server refuses them.
- Move money and Send are tied to their amount and destination: the same attempt id with something else is refused.

Still open:
- Whether Proxim itself refuses money-out for an unverified business. NAN now blocks it first. The questions to ask are in `docs/proxim-questions-business.md`.
