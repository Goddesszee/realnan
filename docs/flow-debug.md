# NAN x Proxim flow review (22 Dec 2026)

Checked against Proxim's published docs (llms.txt, naira, wallets, cards, quickstart, full guide, API reference).
Nothing here was tested against live Proxim data from the build sandbox, so each item says how it was established.

## What the app gets wrong or leaves weak (our side)

1. **The owner's business account is used as a customer wallet.** When a wallet is linked to the business account, cards, payouts and
   transfers need the business account's own PIN (Proxim: "outbound movements from a developer's own account always require the explicit wallet PIN").
   NAN has no way to set or reset that PIN, so a NAN PIN is rejected. Customers should each be their own provisioned wallet. Seen in code + docs.
2. **Two NGN accounts for one owner.** The data shows a dedicated naira account plus two global NGN accounts. Proxim's docs say never to issue two NGN
   accounts to one customer. The "naira-account" fallback that opens a global NGN account when the naira partner returns "customer not found" can cause this.
3. **Naira balance came from the wrong account.** The Naira screen shows the dedicated account's number but its balance came from the global NGN statement first.
   Fixed: the dedicated account's own figure is used when it exists.
4. **Bank history only reads global account statements.** Credits on the dedicated naira account are never read, and for a wallet linked to the business account
   an internal transfer shows only as a debit ("sent") from the sending account. Proxim documents no statement for the dedicated account (see provider issues).
5. **Webhook events are stored, never used.** Deposits are only found when a screen polls, so a deposit does not trigger a balance refresh or a notification.
6. **Card issue and top-up use a new Idempotency-Key on every tap.** Proxim says to send a stable key per operation. After a timeout a retry can issue or charge twice.
   Send-to-bank and transfers already use a stable per-attempt key.
7. **Unauthenticated order list.** `naira-ramp?action=orders&address=` returns a wallet's recent payouts (account holder name, last 4 digits) to anyone who knows the
   address. The create route is also unauthenticated, so anyone can use up another wallet's hourly and daily limits.
8. **Rate limits and the daily payout cap are skipped when Redis is down** (fail open). The on-ramp refuses to work without Redis.
9. **Daily payout allowance is charged when a self-funded order is created**, not when it is funded, so abandoned orders use it up.
10. **The Express server (`server/index.ts`, started by Railway) does not serve** `/api/naira-ramp`, `/api/proxim-onramp` or `/api/proxim-customer`.
    They only exist on Vercel through `vercel.json`. Fine on Vercel, broken on Railway or local `bun run server`.
11. **Loose status matching.** `phaseOf` treats "unpaid", "partially_paid" and "incomplete" as paid in both ramp files.
12. **Name lookup used the default network retries** and could spin for a long time. Capped at 8 seconds.
13. **Statement amounts are in the smallest unit (kobo/cents).** The app divides by 100 correctly. Reading them raw overstates amounts 100 times.

## Fixed
- Naira balance now comes from the dedicated naira account when it exists.
- The Stablecoin tab lists the NAN (Proxim) USDC and EURC balance next to the wallet's on-chain tokens.
- Card issue and top-up send one stable Idempotency-Key per attempt (the screen keeps it across timeouts), so a retry cannot charge twice.
- The "naira account" fallback no longer opens a global NGN account when one already exists.
- The payout order list shows only initials of the account holder; the receipt loads the full order by its own id.
- Rate limits and the daily payout cap now refuse to run without storage when the key is live (they stay open in test and local use).
- A self-funded payout that is never funded and dies gives its daily allowance back.
- The Express server now serves `/api/naira-ramp`, `/api/proxim-onramp` and `/api/proxim-customer` (checked locally).
- Status words "unpaid", "partially_paid", "incomplete" and "not_paid" are no longer treated as paid (tests added).
- Name lookup is capped at 8 seconds, send confirmation polls every second, Send to bank counts wallet + NAN balance and converts EURC inside the pay step,
  and a wrong PIN on a business-linked wallet explains which PIN to use.

## Not fixed (needs your decision or Proxim)
- **Business account used as a customer wallet.** NAN cannot set that account's PIN. Unlink it in Admin > Proxim to use a normal NAN wallet, or use the Proxim account PIN.
- **Duplicate NGN accounts that already exist.** Ask Proxim which to keep. NAN cannot close them.
- **Webhook events** are verified and stored but do not update orders: Proxim's event bodies are not documented, so wiring them would be a guess.
- **Order create route is still open to anyone** (it moves no money, only rate limits). A full fix needs a signed message from the wallet.

## Issues on Proxim's side (not fixable in NAN)
- **Payout rejected with `property customerId should not exist`.** NAN sends none of those fields; Proxim's own validator rejected the request.
- **Internal transfer marked COMPLETED but not credited.** Receipt for a Business -> naira account transfer (NGN 4,850, reference 01MAEHNS2H...GZQHX1WG)
  shows completed, while the receiving naira account reports 0 and the unified USD balance reports 0.
- **No API to convert a held NGN balance to USDC, and the off-ramp only takes USDC.** Paying from a held NGN balance needs Proxim to add it.
- **No transaction list for the dedicated naira account**, only statements for global accounts.
- **Naira verification code** is sent by Proxim over WhatsApp with a very short life. NAN cannot see delivery.
- **USD account stays "pending"** at the bank with no account number.
