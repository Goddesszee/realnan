# Is Nαn ready for consumers? (26 Dec 2026)

## Verdict
**Ready for a limited, supervised launch (a closed beta or small invited group with low limits). Not ready for a broad public launch yet.**

The code is in good shape and the money paths have been hardened over the last weeks. What is missing is mostly outside the code: proof from real use, an independent contract audit, a fallback for the single payment partner, and the legal and support set-up that goes with holding other people's money.

## What I checked this time

| Check | Result |
| --- | --- |
| Typecheck | Clean |
| Lint | 0 errors, 0 warnings |
| Unit tests | 436 pass, 0 fail (56 files) |
| Contract tests (escrow, name registry, invariants) | All passing in the runs I saw (35 escrow tests, 2 invariant checks over 128,000 calls each); the full run was still finishing when I wrote this |
| Production build | Ran out of memory in the 4 GB sandbox. I could not confirm a clean build here, so run it on your own machine or host before release |
| Earlier December audits | Top 10 findings fixed (one partly: the security policy is report-only) |
| October mainnet review | Both critical escrow issues and the dispute lock-up are fixed in the current contract |

Not checked: no real sign-in, payment, bank payout, card purchase or bridge was run. This sandbox has no live partner keys, and Arc Studio does not transact on mainnet. Everything about partner behaviour is judged from code, docs and your screenshots.

## What is solid
- Money safety logic: fees taken first and refunded if a payout is refused, one attempt cannot pay twice, agent spending limits enforced on the server, passkey users can use escrow.
- Sign-in: Google, passkey, email code and wallet, with rate limits and Redis-backed sessions.
- Escrow contract and name registry: accounting for locked funds, a dispute deadline so funds cannot be stuck forever, and commit-reveal name registration.
- Breadth: send, pay by name, invoices, payroll, recurring payments, cards, bank accounts in many currencies, business accounts, and an admin area with fees and funds checks.

## What blocks a broad launch

1. **Real-world proof is missing.** Naira payouts failed for a normal-looking account this week because of an upstream lookup problem. Run a test script with real small amounts across every route: add naira, send to bank, send abroad (naira, EUR, GBP, USD), card top-up and purchase, business flows. Do it on at least two different phones and two normal accounts, not the owner account (which skips fees).
2. **Payout reliability depends on one partner.** If they have an outage or change a rule, naira and cards stop. Add a fallback route for naira at least, and a status page or banner for known outages.
3. **No independent contract audit yet.** The December and October reviews are internal. Before real user funds sit in escrow at scale, get an outside audit of the escrow contract and the name registry.
4. **Security hardening still open.** Enforce the content security policy (now report-only), review the 112 dependency advisories (2 critical, mostly in the toolchain), and fix the open medium findings in `docs/review-frontend-dec2026.md` (Send Max leaving no gas reserve, Send to bank confirming without a receipt, Send abroad identity gate that can fail open).
5. **Fees on small payments feel unfair.** A flat transfer fee of $5.99 on a EUR 1 payment looks like a rip-off even though it is the partner's fee. Set minimum send amounts per route and show the fee before people type an amount.
6. **Too much on screen for a newcomer.** About 70 screens, including bridge, gateway and agent tools. First-time users should only see get paid, send, hold and spend, and reach their first transaction in two minutes.
7. **Legal, compliance and support.** Confirm the licence or partner arrangement for each country you serve, a terms and privacy page reviewed by a lawyer, a dispute and refund process, and a real support channel with response times. I can't verify any of this from the code.
8. **Speed on slow phones.** One very large script file (about 7 MB) and several screens polling on their own timers. Split the app and share one poll per account.

## Suggested launch gates

| Gate | What must be true |
| --- | --- |
| Closed beta (now) | 20 to 100 invited users, low daily limits, a person watching the admin Fees and Funds check screens daily |
| Open beta | Items 1, 2, 4 and 5 done; support channel live; monitoring and alerts on payout failures |
| Public launch | Items 3, 6, 7 and 8 done; outside audit complete; two weeks of beta with no money stuck |

## Daily checks during the beta
- Admin Funds check and Fees tab (money in and out agree).
- Payout failures and refunds, with the reason for each.
- Support messages: the top three complaints decide the next week's work.
