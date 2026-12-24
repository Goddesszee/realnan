# Nαn general audit (24 Dec 2026)

Scope: whole repository (React frontend, Express server, Vercel API functions, Solidity contracts, tests, deploy config).
Method: ran the typecheck, linter, unit tests and contract tests; started the backend; read the server entry, auth, fee, deploy and config files, plus the earlier audit docs in `docs/`.

Not done: no real login, payment, card, bridge or swap was run. This sandbox has no Circle, Proxim, Redis, SMTP or AI keys, and Arc Studio does not transact on mainnet. Anything below that touches those services is judged from code and earlier docs, not from a live run.

## Verdict
The app builds, typechecks, and its tests and contracts are healthy. The main risks are not broken features. They are (1) two parallel backends that must be kept in step, (2) a large Express server that keeps user data in memory and local files, (3) secrets-style env names that are exposed to the browser or have a browser fallback, and (4) a few fees that are shown but not collected. Live features that need partner keys could not be tested here.

## What I checked, and the result

| Check | Result |
| --- | --- |
| TypeScript (`tsc --noEmit`) | Pass, 0 errors |
| Unit tests (`bun test tests`) | 260 pass, 0 fail, 33 files |
| Contract tests (`forge test`) | 145 pass, 0 fail, 9 suites (escrow, name registry, invariants, fuzz) |
| Lint (`oxlint --type-aware`) | 126 errors, 0 warnings (see Code quality) |
| Backend boot (`bun run server/index.ts`) | Starts and answers `/health` with ok. Without keys it falls back to mock wallets, mock AI replies, and OTP codes printed to the console |
| Frontend dev server | Serving (HTTP 200) |

## What is working

Frontend
- Large, complete product surface: home, send and pay by name, payment requests, invoices, recurring payments, bridge, swap, gateway, cards, business accounts, naira ramp, onramp, agent wallet and agent chat, rewards and referrals, admin dashboard, support, FAQ, legal.
- Sign-in options: Google, passkey, email code, and connected wallet.
- Light and dark theme through one theme hook; the welcome card and Me page now follow it.
- Offline queue, push notifications, a service worker, and an error boundary are in place.

Backend
- Auth on the Vercel side is solid: Redis-backed sessions, per-IP and per-email rate limits on every sign-in route, 5-try limit on email codes, same-origin checks.
- Admin routes need a secret, compared in constant time, and refuse to open if it is not set.
- The production start-up guard stops the server if Circle, email, or Redis keys are missing, so it never runs on mocks with real users.
- The 2% card fee is enforced by the server by reading the payment on Arc, with each transaction claimable once (11 tests).
- Naira, swap and bridge fees on Circle wallets are set by the server, not the browser.
- Spending limits for the agent wallet (daily, weekly, monthly, overall) are enforced with an atomic lock.

Contracts
- Escrow: locked-funds accounting, 14-day dispute timeout, cancellation window, 1% fee fixed in the contract. Deployed on Arc mainnet; the earlier critical and high findings are marked fixed and the tests cover them, including invariants.
- Name registry: commit-reveal registration, a cap of 20 names per address, expiry and pruning, with invariant tests.

## What is not working or is risky

High
1. Two backends to keep in sync. The same features exist in `server/index.ts` (2,787 lines, Express, Railway) and in `api/*.ts` (Vercel functions, 14.5k lines in total). They already differ: Vercel auth uses Redis sessions, while the Express server keeps sessions in an in-memory map saved to a local JSON file. A fix made in one place will not reach the other. Pick one as the source of truth.
2. Express server state is in memory. Sessions, OTP rate limits, activity, support tickets, notifications, profiles, referrals, reward claims, payment requests, recurring tasks, and invoices are all in maps backed by local files. On a redeploy or a second instance they are lost or split. Earlier docs flagged this (BLOCK-1) and it is still true in the current file. With 5 OTP sends per email per hour kept in memory, the limit resets on each restart.
3. Browser-exposed secrets by name. `VITE_ADMIN_PASSWORD` is accepted by the server as an admin password fallback. Anything prefixed `VITE_` is shipped to every visitor, so if that variable is set, the admin password is public. Remove the fallback and delete the variable. `VITE_GROQ_API_KEY` (only checked for presence) and `VITE_KIT_KEY` (read by the swap code) have the same exposure if they hold real keys; check what is set in your hosts.
4. Open CORS by default. The Express server uses `ALLOWED_ORIGIN ?? '*'` together with credentials. Earlier docs call this fixed, but it only is when the variable is set. Make the server refuse to start in production without it.
5. Admin secret in the URL. The Express admin check accepts `?secret=` in the query string, which ends up in logs and browser history. Header only.

Medium
6. Revenue gaps (from the 24 Dec fee audit): buy-USDC 1% is shown but never collected; marketplace fee in the app says 2% while the deployed escrow takes 1% and cannot change; swap and bridge fees on a browser wallet can be removed by modified client code (cannot be enforced by any server).
7. No tests for the Express server. The 260 tests cover helper libraries and API helpers, but nothing exercises `server/index.ts` routes, the admin router, or the frontend components. The card and fee flows were never run against the real partner or a funded wallet.
8. Lint is red: 126 type-aware errors, mostly `no-base-to-string` (52), `no-unsafe-assignment` (24) and `no-unnecessary-type-assertion` (20). None block the build, but `bun run lint` fails, and `no-base-to-string` can print `[object Object]` to users. There are also 13 `any` usages.
9. Very large files make changes risky: `server/index.ts` 2,787 lines, `agent-actions.ts` 1,752, `BridgePage.tsx` 1,641, `WalletPage.tsx` 1,511, `GatewayPage.tsx` 1,446, `AgentWalletExperience.tsx` 1,391, `AgentPage.tsx` 1,363. They should be split.
10. Request body limit is 5 MB on every route in Express, including unauthenticated ones, and one OTP rate limit is the only one I found in Express. On the Vercel side, rate limiting appears in the auth, wallet, Proxim and misc handlers; I did not find it in the payments-data, community, agent-wallet, agent-execute or chat handlers.
11. Address records disagree. `AGENTS.md` lists the name registry as `0x7b83...83b2`, while the imported source in `contracts/imported/` is under `0x043d...f2836f`. Confirm which one the app uses.

Low
12. No `README.md` at the project root.
13. `vite.config.ts` has a hardcoded preview hostname for hot reload that is not this session's, so live reload can fail here. In production it does no harm.
14. Personal photo files (`john photo`, `zichi photo.jpeg`) are committed at the repo root, and `/lib` holds only forge-std. Move or remove them.
15. Contract compiler warnings for `block.timestamp` comparisons are expected for time windows and acceptable.
16. In this sandbox the backend was not running, so the preview's `/api` calls would fail until it is started with `bun run server`.

## Environment and configuration
The code reads about 120 server variables. For a working production deploy these are the essentials, by name only: a Circle API key and entity secret, Redis (`KV_REST_API_URL` and token, or Upstash), email (`RESEND_API_KEY` or SMTP), `AUTH_SECRET`, `ADMIN_SECRET` or `ADMIN_PASSWORD`, `ALLOWED_ORIGIN`, Proxim keys and `PROXIM_WEBHOOK_SECRET`, `VAPID_*` for push, and `GROQ_API_KEY` or `OPENAI_API_KEY` for the agent. Without the optional ones the app degrades: no push, mock AI replies, x402 paid endpoints off.

## Recommended order
1. Remove the `VITE_ADMIN_PASSWORD` fallback and check no `VITE_` variable holds a secret.
2. Require `ALLOWED_ORIGIN` in production and drop `?secret=` from admin.
3. Decide on one backend; move Express sessions, OTP limits and user data to Redis or a database before any multi-instance deploy.
4. Decide on the two uncollected fees and the marketplace fee mismatch.
5. Add route tests for the Express server and a funded end-to-end test on testnet for the card, bridge and swap flows.
6. Clear the 126 lint errors, then split the largest files.
7. Add a README.
