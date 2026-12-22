# NAN funds in and out: full review (22 Dec 2026)

Scope: naira on-ramp, bank off-ramp, customer wallets, cards, balances and history, the escrow contract and the name registry.
Method: code read against Proxim's published docs, two contract reviews, local runs of the Express routes, 149 automated tests.
Not covered: live Proxim data (the build sandbox has no key or login), the deployed nanarc.xyz environment settings.

## Summary
- Contracts: 5 findings, all fixed in source and tested; they take effect only after a new deployment.
- App: the money paths are sound where Proxim behaves as documented; the weak points are account setup, balance and history reads, and missing push of deposits.
- Provider: 2 problems only Proxim can fix.

## Contracts (reviewed on Arc Testnet rules)

| # | Severity | Finding | Status |
|---|---|---|---|
| C1 | Critical | `cctpBurnAndTransfer` used the V1 five-argument call; Circle V2 needs `maxFee` and `minFinalityThreshold`. | Fixed in source. Seven-argument V2 call, `maxFee < amount`, approvals kept. |
| C2 | High | Name commitments were global, so anyone could reset another person's. | Fixed in source. Commitments are per caller. |
| C3 | High | Refund fallback counted from order creation, so a late dispute could refund at once. | Fixed in source. `disputedAt` recorded, timeout counts from it, disputes close at the release deadline. |
| C4 | High | A blocked merchant address stalled every merchant settlement. | Fixed in source. Merchant and fee amounts are credited, then collected with `claim()` or `claimTo(address)`. Credits are reserved against bridging and emergency withdrawal. |
| C5 | High | Expired names kept using the 20-name limit, so an address could be locked out of registering. | Fixed in source. Expired entries are pruned before the cap check; `pruneExpired()` added. |

Tests: all 145 contract tests pass (35 existing escrow tests plus new ones for the CCTP call, dispute timing, credits, invariants, name commitments and expired-name pruning).
Review: the first review found C1 to C4. The second review found no issues in the escrow and none in the registry except C5, fixed afterwards. The review round limit was reached, so the final registry change was tested but not reviewed a third time.
Not deployed: the live escrow and registry still run the old code. Deploying the fixed code gives new addresses, and the app must then be pointed at them (`VITE_ESCROW_ADDRESS`, `VITE_NAME_REGISTRY`).
App changes for the new escrow: sellers see a "ready to collect" card with a one-tap claim (or send to another address), and the treasury panel no longer counts credits as withdrawable. Both work against the old contract too (the card stays hidden).

## App: money in (naira on-ramp, deposits)

Works as designed:
- The order is created at Proxim, and its state is always re-read from Proxim, never taken from the browser or a webhook body.
- Amount limits, per-wallet and per-address rate limits, and the live rate with a fallback.
- Live limits now refuse to run without storage.

Open:
1. Webhook events (`deposit.naira.completed` and others) are stored but do not update orders or balances. A deposit shows only when a screen checks.
2. The Naira screen shows the dedicated account number but, before this review, read a different account's balance. Fixed.
3. History reads statements of global accounts only. Credits on the dedicated naira account have no source, so received money can read as "sent" for a wallet linked to the business account.
4. Deposits carry a Proxim fee (₦50 on a ₦2,500 deposit in your statement). It is not shown before the person pays.

## App: money out (bank payouts, transfers, cards)

Works as designed:
- Self-funded payouts refuse a burn address, a wrong chain, a different amount or an unexpected mode before any wallet is asked to sign.
- The account holder name comes from the bank, not from what was typed.
- Payout and transfer taps use a stable Idempotency-Key per attempt. Card issue and top-up now do too (fixed).
- Send to bank counts wallet and NAN balance together, and converts EURC inside the pay step (fixed).

Open:
5. A wallet linked to the business account needs that account's own Proxim PIN for cards, payouts and transfers. NAN cannot set it. Wrong-PIN text now says so.
6. Send abroad pays only from the NAN balance and asks the person to fund it first.
7. The payout rate shown may not include the key's markup (1.55% on this key). Confirm against a real payout.
8. The order-create route is open to anyone and uses up a wallet's limits. The order list now shows initials only.
9. Daily payout allowance is charged at creation. A payout that dies unfunded now gives it back (fixed).

## App: balances and accounts
- Fixed: the Naira balance reads the dedicated account; the Stablecoin tab lists the NAN balance beside the wallet's tokens.
- Open: there are two global NGN accounts plus the dedicated naira account. Proxim says one NGN account per customer. NAN cannot close them. The fallback that opens a second one is now guarded.
- Open: the USD account is pending at the bank with no number.
- Open: the unified total takes the larger of the dollar balance and per-account figures, not their sum, because they can describe the same money. This is correct only while Proxim settles bank deposits into the dollar balance.

## Deployment and hygiene
- The Express server now serves the ramp and customer routes (fixed). Vercel was already fine.
- `console.jsonl` and `traces.jsonl` held wallet addresses and requests. They are now in `.gitignore` and removed from git tracking (fixed; the files stay on disk).
- `.env` is ignored and not tracked.
- Status words such as "unpaid" and "partially_paid" no longer count as paid (fixed, tested).

## Provider issues (Proxim)
- A payout was rejected with `property customerId should not exist`. NAN sends no such field.
- A Business to naira transfer (₦4,850, reference 01MAEHNS2H...GZQHX1WG) shows completed, but the receiving account and the dollar balance both report zero.
- No way to convert a held naira balance to USDC; the off-ramp takes USDC only.
- No transaction list for the dedicated naira account.
- The naira verification code is sent by WhatsApp with a very short life; NAN cannot see delivery.

## UI added
Admin > Proxim now opens with a "Money in and out check" card. One tap checks the payout service, on-ramp, live rate, bank list and customer wallet service, shows pass, warning or fail for each, and lists the open findings above.

## Audit Provenance
| Subagent | Dispatched | Files audited | Corpus rules cited |
|---|---|---|---|
| solidity-auditor | yes | 5 | none |
| functional-auditor | yes | 8 | — |
| solidity-auditor (re-review after fixes) | yes | 5 | none |
| functional-auditor (re-review after fixes) | yes | 7 | — |
