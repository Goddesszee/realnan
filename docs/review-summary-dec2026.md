# Full review summary, December 24, 2026

Detailed findings (severity, file and line, impact, fix):
- Backend: `docs/review-backend-dec2026.md`
- Frontend: `docs/review-frontend-dec2026.md`

## Health checks
- Lint: 0 warnings, 0 errors. Typecheck: clean. Tests: 323 pass, 0 fail. Production build: succeeds.
- Contracts: `forge build` compiles and all 8 Foundry suites passed when the project was imported.
- Dependency audit: 112 advisories (2 critical, 57 high). Most are inside Circle, wagmi and Vite packages. The two critical ones are the Vite dev server (development only) and `websocket-driver`.

## Counts
| Area | Critical | High | Medium | Low |
|------|----------|------|--------|-----|
| Backend | 1 (conditional) | 5 | 13 | 2 groups |
| Frontend | 0 | 5 | 23 | 12 |

## Fix first
1. Rate limit vs polling: IP limit of 240 per 10 minutes is lower than the 2 second `changes` poll in `useProximAccounts`. Users get "Too many requests" after about 8 minutes (this is the error seen on Send to bank).
2. Send to bank can create a second order and pay twice after a timeout (`SendToBank.tsx`).
3. Agent spending limits are not enforced where money moves (`agent-actions.ts`, `spending-guard.ts`).
4. NAN does not enforce KYC on the server before payouts; only the partner does (`_kyc.ts` is unused).
5. Escrow (protected payments) has no passkey path (`useEscrow.ts`).
6. Gateway transfers for email/Google and passkey users send to the Arc address on the destination chain, which may not be controllable there (unverified).
7. Agent wallet routes that spawn the Circle CLI are unauthenticated (`agent-wallet.ts`).
8. Identity-check drafts (BVN, NIN, ID images, date of birth) stay on the device after sign-out.
9. Express server (`server/index.ts`) has a self-referral and auto-payout flaw and weaker auth, if it is deployed.
10. Content-Security-Policy has no `script-src` or `connect-src`.

## Status after fixes (December 24, 2026)
| # | Item | Status |
|---|------|--------|
| 1 | Rate limit vs polling | Fixed: one shared 10 second check per account (was every 2 seconds per screen); "changes" has its own allowance; other actions allow 400 per 10 minutes |
| 2 | Send to bank paid twice | Fixed: one order per review, reused on retry; after the send starts, only a clear cancel allows a retry |
| 3 | Agent spending limits | Fixed on the server for send, send-usdc, spend and bridge; the ledger is updated in place; reservations expire after 15 minutes; limits check fails closed |
| 4 | Server-side identity check | Fixed: wallet-funded bank payouts need a verified identity (checked by NAN, fails closed) |
| 5 | Escrow for passkey users | Fixed: passkey wallets can now pay, confirm, dispute, cancel and claim |
| 6 | Gateway to other chains | Passkey transfers to another chain are blocked (not safe to send); email/Google keep working with a clear note; passkey deposit now checks the receipt and the wallet |
| 7 | Agent wallet command routes | Fixed: sign-in required, per-person limit, and a lookup that refuses names pointing inside the network |
| 8 | Identity-check drafts | Fixed: wiped on sign-out and account switch; documents without a draft are deleted |
| 9 | Express referral and rewards | Fixed: one referral per wallet, no own code, one claim at a time |
| 10 | CSP | Partly done: a strict policy is sent as report-only; switch to enforcing after a clean session |

Not changed: the dependency advisories, and the lower-severity findings in the two detailed reports.
