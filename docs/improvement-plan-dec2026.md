# Nαn improvement plan (26 Dec 2026)

How this was checked: ran the typecheck, linter and all unit tests; tried a production build; re-read the December audits in `docs/` and checked which findings are still open; read the code behind the screens changed this week. No real payment, card or sign-in was run (the sandbox has no live partner keys), so anything about partner behaviour is judged from code and the partner's docs.

## Health today

| Check | Result |
| --- | --- |
| Typecheck | Clean |
| Lint | 0 errors, 0 warnings |
| Unit tests | 436 pass, 0 fail (56 files) |
| Production build | Ran out of memory in the 4 GB sandbox after 10,075 modules. Not proof of a real problem, but the app is big (see "Speed") |
| Earlier audit, top 10 findings | 9 fixed, 1 partly (security policy is report-only) |

## Do first (these protect money and trust)

1. **Make Send to bank dependable.** Most support pain will come from payouts. Naira payouts depend on one partner, and the account lookup inside their payout can fail even when our own name check passes (seen this week). Add a second payout route for naira, keep the plain-language errors and automatic fee refund, and show clear states: sent, processing, failed and refunded.
2. **Close the open money-path findings** in `docs/review-frontend-dec2026.md`: F-08 (Send Max leaves no gas reserve, float math), F-09 (Send to bank marks a transfer confirmed without a receipt), F-13 (Send abroad identity gate can fail open, payout poll can silently stop), F-05 (swap Max depends on the phone's number format), F-06 (fixed gateway fee).
3. **Turn the security policy on.** It is sent as report-only. Review the reports for a week, then enforce it. Also review the 112 dependency advisories (2 critical), starting with the two critical ones.
4. **Server-side checks before money moves.** Identity check for wallet-funded bank payouts is now enforced by Nαn. Do the same for every payout path, and keep the agent spending limits failing closed.

## Make the core feel simple (this decides whether people stay)

The app has about 70 screens, including bridge, swap, gateway, agent tools and admin. A normal user needs four jobs: get paid, send, hold money, spend.

1. **Home shows only those four.** Move bridge, swap, gateway and agent tools under "More" so a new user is never asked to understand them.
2. **A first-run path to the first transaction in under two minutes:** sign in, claim a Nαn name, add money, send a small test payment. Show progress and what is next.
3. **Say what each balance is.** Unified balance, wallet, bank accounts and card balance are separate pools. The Cards tab now shows "Available to spend"; do the same everywhere money is shown, with one line explaining where it sits.
4. **Convert is one-way** (held currency to USDC). Make cash-out obvious: "Send to bank" for naira, "Send abroad" for other currencies. The Convert tab now links to it.
5. **Receipts and history:** every payment gets a receipt people can share, with a status that never says "confirmed" without proof.

## Speed and reliability

- The app ships one very large vendor file (about 7 MB) and builds more than 10,000 modules. Split it by screen so Home loads fast on a slow phone, and keep the heavy pages (bridge, gateway, agent) loaded only when opened.
- Several screens poll the server on their own timers. Share one poll per account and pause when the tab is hidden (F-28, F-29). A new version of the service worker should wait for a safe moment instead of reloading the page (F-23).
- Add tests for the critical screens. The tests today cover logic well, but little of the send, bank and card screens.

## Quality and access

- Dialogs and sheets need keyboard focus handling (F-34); brand blue text on dark backgrounds fails contrast (F-35).
- Language support translates the page after it renders while the English text stays in the code (F-37). Move text into language files for the top languages (English, Pidgin, Yoruba, Hausa, Igbo, French).

## Features to add, in order

1. **Dollar savings** with goals and a lock option. The payment partner already supports a USDC savings vault. Fastest win, and gives people a reason to keep money in the app.
2. **Payment links and checkout** for shops and freelancers (the partner supports hosted checkout, links, invoices and receipts). Put "Get paid" on Home.
3. **Airtime, data, electricity and cable.** The payment partner does not offer these, so it needs a separate bills provider and a second partner relationship. Highest daily use, but more work and more risk.
4. **Business:** accountant-friendly exports, approvals for payroll, and receipts with the company name.
5. **Growth:** pay out referral rewards only after the invited person completes a real transaction; request money and split-bill flows.

## Needs a decision from you

- Which licence or partner arrangement covers holding and moving customer money in each country you serve.
- Whether to keep one payment partner for naira or add a second.
- Whether to choose bills or savings first.

## Suggested order for the next four weeks

| Week | Work |
| --- | --- |
| 1 | Close F-08, F-09, F-13, F-05 and F-06; clearer payout states and statuses |
| 2 | Simplify Home and first-run path; enforce the security policy |
| 3 | Speed: split the large file, one shared poll; tests for send, bank and card screens |
| 4 | Dollar savings, then payment links |
