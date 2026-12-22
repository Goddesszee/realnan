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

## Fixed in this change
- Naira balance now comes from the dedicated naira account when it exists.
- The Stablecoin tab lists the NAN (Proxim) USDC and EURC balance next to the wallet's on-chain tokens, so on-chain and bank-held balances are both visible.
- Earlier in the same thread: Send to bank counts wallet + NAN balance, converts EURC inside the pay step, a clear message for a wrong business PIN,
  faster confirmation polling, name lookup timeout.

## Issues on Proxim's side (not fixable in NAN)
- **Payout rejected with `property customerId should not exist`.** NAN sends none of those fields; Proxim's own validator rejected the request.
- **Internal transfer marked COMPLETED but not credited.** Receipt for a Business -> naira account transfer (NGN 4,850, reference 01MAEHNS2H...GZQHX1WG)
  shows completed, while the receiving naira account reports 0 and the unified USD balance reports 0.
- **No API to convert a held NGN balance to USDC, and the off-ramp only takes USDC.** Paying from a held NGN balance needs Proxim to add it.
- **No transaction list for the dedicated naira account**, only statements for global accounts.
- **Naira verification code** is sent by Proxim over WhatsApp with a very short life. NAN cannot see delivery.
- **USD account stays "pending"** at the bank with no account number.
