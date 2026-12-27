# Nαn full review, 27 Dec 2026

Overall: **7.3 / 10**. A serious, well-tested product with strong money safety, held back by structure (two backends, very large files) and by what could not be proven live from this review.

## What was checked, and what was not

Checked this session (run, not assumed):

| Check | Result |
| --- | --- |
| Typecheck (`tsc --noEmit`) | Pass, 0 errors |
| Lint (oxlint, 431 files) | Pass, 0 warnings, 0 errors |
| App tests (`bun test`) | 436 pass, 0 fail, 56 files |
| Contract tests (`forge test`) | 43 pass, 0 fail, including 2 invariant suites (256 runs, 128,000 calls each) |
| Preview server | Serving (HTTP 200) |

Could not be checked here:

- **Backend running live.** The Express server and the Redis, Circle and Proxim keys are not in this sandbox, so no real sign-in, payment, card or bank call was made. The backend rating comes from its tests and from reading the code.
- **Production build.** `vite build` stopped at the memory limit (10,077 modules, about 2.3 GB) twice. It builds on the real host, but it is a warning about bundle size.
- **UI in a browser.** No click-through of every screen. Screens were verified one change at a time through types, lint and your screenshots.

## Ratings

| Area | Score | Why |
| --- | --- | --- |
| Smart contracts | 8.5 | 43 passing tests with invariants (funds locked plus claimable always covered). Not externally audited. |
| Money logic (fees, escrow, ledger) | 8.5 | Fee ledger, one-time fee claims, 1% fee rules and double-pay protection are all tested. |
| Backend | 7.0 | Auth, rate limits, session lock and device keys are solid and tested. Weak point is structure (below). |
| Security | 7.5 | HttpOnly sessions, rate limits, nosniff, frame and HSTS headers, no `dangerouslySetInnerHTML`, no `eval`. The strict CSP is still report-only. |
| UI and design | 7.5 | Now consistent: blue and white, same rows, fields and buttons. Older pages (Gateway, Wallet, Invoice) still carry the old look. |
| UX flow | 7.5 | Log in and Create account are separate, history is split by account, sessions restore. Agent Wallet still depends on Circle's session lifetime. |
| Testing | 8.0 | Strong logic tests. No browser or end-to-end tests. |
| Code quality and maintainability | 6.0 | 1,400 to 1,700 line files, inline styles everywhere, 126 lint-disable comments, 26 `console.log` calls. |

## Backend findings

1. **Two backends.** `server/index.ts` (2,963 lines, Express) and `api/*.ts` (Vercel functions, Redis) both exist. Auth is shared, but the Express file keeps notifications, profiles, referrals, invoices, recurring tasks and payment requests in in-memory maps saved to JSON files. That works for one server and one volume. It breaks with two servers, a lost volume, or a crash between the 2-second saves.
2. **Data safety.** Anything held only in those JSON files (invoices, referrals, rewards claimed) has no database transactions and no backup shown in the code.
3. **Strengths.** Rate limiting on auth, one-time proofs for wallet signing, a lock that ends the server session, fee claims that cannot be reused, and tests for account switching and wallet ownership.
4. **Logging.** 26 `console.log` calls reach production. Check none print wallet addresses or tokens.

## UI findings

1. **Largest files:** `agent-actions.ts` (1,738), `BridgePage` (1,572), `WalletPage` (1,514), `GatewayPage` (1,464), `AgentWalletExperience` (1,435). Each is hard to change safely.
2. **Inline styles** make theming and consistency hard. Spacing and colours are repeated by hand.
3. **Bundle size:** 10,077 modules in one build suggests icon or SDK packages are imported whole. Worth splitting.
4. **Console noise** in the preview: Vite's websocket error is a preview-only issue, not an app bug.
5. **Not yet tested by a person on a phone:** the new sign-in switch, Agent Wallet restore after logout, the split histories and the exchange rate cards.

## Top fixes, in order

1. Move the Express in-memory stores to Redis (or a database) and retire the JSON files.
2. Decide on one backend (Vercel functions or Express) and remove the other's duplicates.
3. Turn the report-only CSP into an enforced one after a week of clean reports.
4. Add a small end-to-end suite for sign-in, send, swap and Agent Wallet restore.
5. Split the five largest files by feature.
6. Get the contracts independently audited before any mainnet money.
7. Restyle Gateway, Wallet and Invoice pages to the new design.
