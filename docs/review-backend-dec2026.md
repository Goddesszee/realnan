# Backend review, December 2026

Scope: `api/*.ts` (Vercel handlers), `server/*.ts` (Express), `vercel.json`. Read-only review; no source files were changed. `.env` was not read. Existing audit docs were skimmed only to avoid repeating fixed items, and their claims were re-checked against current code.

Legend: severity is Critical / High / Medium / Low / Info. "Verified" means I read the code path. "Unverified" means it depends on deployment or partner behaviour I could not see.

## Already fixed (re-verified in code, not repeated below)

- Admin password no longer falls back to `VITE_ADMIN_PASSWORD` in code (only a stale comment remains at `api/community.ts:104`).
- Express admin secret is header-only (`server/index.ts:265`); the `?secret=` form is gone.
- Express CORS is `false` when `ALLOWED_ORIGIN` is unset (`server/index.ts:60`).
- Wallet-scoped routes check `owns(caller, wallet)` (payments-data, misc referral/rewards/activity, onramp-session, circle-services, Express `walletGuard`).
- `cron-recurring` and `push-scan` fail closed without `CRON_SECRET` and use timing-safe compare.

## Summary table

| ID | Sev | Area | One line |
|----|-----|------|----------|
| F1 | Critical (conditional) | Express rewards | Unlimited referral inflation plus racy auto-payout from a server wallet |
| F2 | High | Reliability | 240 per 10 min IP limit is lower than the 2 s `changes` poll; one tab locks the user out of every Proxim action |
| F3 | High | Agent limits | Server spending ledger is bypassed or neutralised for every real send path |
| F4 | High | Agent wallet | Unauthenticated, unmetered CLI spawns plus weak SSRF filter |
| F5 | High | Compliance | KYC is not enforced by NAN before payouts (`kycNeeded` and `loadKyc` are unused) |
| F6 | High | Spending guard | Ledger rewrite is non-atomic and can exceed `maxDuration` |
| F7 | Medium | Reliability | Internal service-to-service fetches carry no session, so they always fail |
| F8 | Medium | Chat | x402 gate accepts any `x-payment` header value |
| F9 | Medium | Community | `tx-track` lets anonymous callers write into any involved wallet's history |
| F10 | Medium | Admin | Login limiter fails open; one shared password; stateless 8 h token |
| F11 | Medium | Referral (Vercel) | Self-referral farming is free; no per-referrer cap |
| F12 | Medium | Express | Second backend with weaker, different auth and in-memory state |
| F13 | Medium | Offramp | Daily allowance read-check-write race |
| F14 | Medium | Agent wallet | Bridge amount floor error and unvalidated recipient or domain |
| F15 | Medium | Fees | Several fail-open or crash-window gaps in fee collection |
| F16 | Medium | Scheduler | `cron-recurring` is never scheduled and cannot work as written |
| F17 | Medium | Webhook | Replay and dedupe controls come from unsigned headers; raw body depends on re-serialising |
| F18 | Medium | Wallet | Fire-and-forget `kit.swap` after the response is sent |
| F19 | Medium | Express | Client IP is spoofable and `req.ip` is shared behind a proxy |
| F20 | Low/Medium | Spending guard | First-come ownership of a `walletId` |
| F21 | Low | Auth | OTP details (preview code leak, post-compare try counter, case split) |
| F22 | Low | Misc | Smaller items (list at the end) |

Counts: Critical 1 (conditional), High 5, Medium 13, Low 2 grouped, Info several.

---

## F1. Express referral and rewards: unlimited inflation and double payout (Critical if the Railway server is live with rewards configured)

- Where: `server/index.ts:1775` (`/api/referral/use`), `:1811` (balance), `:1821` (`/api/rewards/claim`), payout block `:1830-1905`.
- What: `POST /api/referral/use` adds `uses + 1` to whichever entry owns the given code. There is no per-wallet "joined once" record, no self-referral check, and no on-chain qualification. `/api/rewards/claim` then pays `uses * 1 USDC` from `REWARDS_PRIVATE_KEY` or a Circle developer wallet. The `walletGuard(anyWallet)` guard at `:114-115` only proves the caller owns the wallet named in the body or query, so an attacker names their own wallet. Claim also has no lock: `prev` is read at `:1824`, the transfer is awaited, and `claimed` is written afterwards, so two parallel claims both pay (verified by reading).
- Impact: any signed-in user can mint and withdraw rewards without limit and drain the rewards wallet. The Vercel version (`api/misc.ts:336-540`) is much stricter (on-chain $ minimum, `ref:joined` nx, admin approval), so the two backends disagree.
- Fix: disable these routes on Express (return 404 unless `ENABLE_EXPRESS_REWARDS=1`) or delete them. If they must stay: port the Vercel logic, make claim atomic (SETNX lock before reading, write `claimed` before sending, restore on failure), and cap per day.
- Also: the default chain id here is `1478` (`:1881`) while the rest of the code uses 5042, so a signed payout would be wrong unless the env var overrides it.

## F2. IP rate limit 240 per 10 minutes is lower than the app's own polling (High, verified)

- Where: `api/_proxim-customer.ts:402` (`allow('ip:'+ip, 240, 600)`), bucket helper `:137-143`.
- Client drivers: `src/hooks/useProximAccounts.ts:111` polls action `changes` every 2 s while the tab is visible (300 calls per 10 min per tab) and `:112` does a full read every 90 s. Other hooks (`useWorkspace`, `useIdentityStatus`, `useBusinessMode`, cards screens) add `status` and read calls. `fetchCustomerStatus` is cached 30 s, but `changes` is not.
- What: the IP limiter runs before authentication and counts every action including `changes`. One visible tab passes 240 in about 8 minutes. Two tabs, or several people behind one NAT or office, pass it much sooner.
- Impact: after the limit trips, `changes` returns null (swallowed), balances stop refreshing, and `naira-payout`, `move`, `fiat-to-wallet`, `device-unlock` and everything else return 429 for the rest of the 10-minute window. The user sees "Too many requests" in the middle of a payment. `ip()` returns the string `unknown` when `x-forwarded-for` is missing, which puts all such callers in one bucket.
- Fix: (1) apply the IP limit only to unauthenticated or expensive actions, and exempt `changes`; give `changes` its own per-user bucket of about 1,200 per 10 min after `authenticate`; (2) raise the global IP bucket to at least 1,500 per 10 min; (3) slow the poll to 5-10 s with back-off on 429, or push changes over SSE or a long poll; (4) make `ip()` use the platform value and not the raw first header.
- Related: `allow()` at `:137` fails open when Redis is absent, while `limit()` in `api/_caller.ts` fails closed. Pick one policy per route class (money moving should fail closed).

## F3. Agent spending limits are not enforced where money moves (High, verified)

- Where: `src/lib/agent-actions.ts:1165-1209`, `api/agent-wallet.ts:735` (`send`), `:795` (`bridge`), `:884` (`spend`), `:933` (`send-usdc`), `api/spending-guard.ts`.
- What:
  1. The server ledger is only consulted by `execute-service` (`agent-wallet.ts:631`). `send`, `send-usdc`, `spend`, `bridge` and `bridge-burn` never call it, so a direct call to `/api/agent-wallet` skips every limit.
  2. The browser does call `/api/spending-guard` `reserve` first, but if that fetch fails it substitutes `{allowed:true}` (`agent-actions.ts:1181`, `.catch(() => ({ success:true, allowed:true }))`).
  3. When `send-usdc` returns a `challengeId` (it always does, the PIN is needed), the browser immediately sends `cancel` for the reservation (`:1203`) and nothing records the spend later. No code path calls the guard's `record` action (searched `src`). So the daily, weekly, monthly and overall totals on the server never grow for sends.
  4. When no limits are stored, the guard uses limits supplied in the request body (`spending-guard.ts`, `reserve` policy fallback; `agent-wallet.ts:597-610` also takes `dailyLimit` and `perServiceLimit` from the body).
- Impact: the "authoritative, Redis-backed" limits are effectively advisory. The owner's PIN is still required for each send, so this is not theft by a third party, but it breaks the documented protection against an AI agent or buggy client overspending. `docs/security-review.md` already admits limits come from the page; the ledger side is worse than described.
- Fix: enforce in `send`, `send-usdc`, `spend`, `bridge-approve` inside the handler (reserve before creating the challenge; confirm or cancel from a verified `poll-tx` result, not from the client). Make a missing or failing guard fail closed. Ignore body limits when `getStoredLimits` has a record, and refuse to run without stored limits for amounts above a default.

## F4. Unauthenticated, unmetered actions in `agent-wallet` (High, verified)

- Where: `api/agent-wallet.ts:324` (`marketplace`), `:347` (`marketplace-search`), `:361` (`marketplace-inspect`), `:376` (`policy-read`), `:402` (`policy-budget`).
- What: these run before any auth and before the Circle key check. The last four spawn the Circle CLI with `execFile` (15 s or 12 s timeouts, 60 s function limit) and there is no rate limit and no session check (only `sameSiteOnly`, which lets requests without an `Origin` header through). `marketplace-inspect` and `execute-service` pass a caller URL to the CLI after `isPublicHttps` (`:302`), which checks the hostname string only: DNS names that resolve to private or link-local addresses (for example `127.0.0.1.nip.io`), `100.64.0.0/10` and IPv4-mapped names pass. `cliInspect` passes `{...process.env}` to the child.
- Impact: cheap CPU and process-count exhaustion of a 1 GB function, quota burn with Circle, and a blind SSRF probe from the server network. `policy-read` also accepts any address, so it is an open lookup.
- Fix: require `getCaller` and a per-user `limit()` for these four actions; cache `marketplace` results; resolve the host with DNS and reject private ranges before calling the CLI (or drop caller-supplied URLs and use the discovery API only); pass a minimal env to the child.

## F5. KYC is not enforced by NAN before payouts (High, verified)

- Where: `api/_kyc.ts:49` (`kycNeeded`), `:55` (`loadKyc`), `:41` (`kycFreeUsdc`).
- What: `kycNeeded` and `loadKyc` are only referenced by `_kyc.ts` and `tests/kyc.test.ts`. `community.ts` imports `listKyc` and `decideKyc` for the admin pages only. None of `_proxim-offramp.ts` (`create`), `_proxim-customer.ts` (`naira-payout`, `net-withdraw`, `account-withdraw`, `fiat-to-wallet`) or `server/index.ts` checks it. The only server-side identity gate is mapping Proxim's `user_naira_kyc_required` 403 (`_proxim-customer.ts:109`) and Proxim's own card gate (`:1245`). `RAMP_KYC_FREE_USDC` therefore does nothing, although the file header says "everyone who sends naira to a bank must be verified first".
- Impact: if Proxim ever accepts an order for an unverified user, NAN sends it. Compliance claims in the code comments are wrong. Admins can also approve a record that nothing reads.
- Fix: either call `loadKyc` plus `kycNeeded(usedToday, amount)` in `handleProximOfframp` `create` and the payout cases (fail closed), or delete `_kyc.ts`, the admin routes and the env var, and document that identity is the partner's responsibility.

## F6. Spending ledger rewrite is non-atomic and can time out (High, verified for logic; timing unverified)

- Where: `api/spending-guard.ts:99` (`updateRecord`), called from `confirmSpend` `:302` and `cancelSpend` `:308`.
- What: to change one record it reads the whole list (up to 1,000), `del`s the key, then `lpush`es every record one by one over the REST API. `confirm`/`cancel` do not take the per-wallet lock that `reserveSpend` uses (`:264-296`). Between the `del` and the last `lpush` the ledger is empty or partial.
- Impact: a concurrent `reserve` sees a near-empty ledger and allows spending beyond the limits. A crash or timeout (the guard runs inside `community.ts`, `maxDuration` 20 s) leaves records permanently lost. With around 1,000 records and a few ms per call, the loop can approach the limit.
- Fix: store each reservation as its own key or a Redis hash (`HSET spend:<w> <id>`), update one field, and sum with `HGETALL`; or use a Lua script. At minimum take the same lock in `updateRecord`.
- Smaller items in the same file: lock release is get-then-del (small race); `reserveSpend` returns allowed when `kv` is missing (`:258`, degraded mode, fail-open); `Infinity` limits are returned as `null` in JSON.

## F7. Internal fetches carry no session, so the AI live services never run (Medium, verified)

- Where: `api/chat.ts:121` (`callExecute` to `/api/agent-execute`), `api/agent-wallet.ts:669` (`execute-service` to `/api/agent-execute`), `api/agent-execute.ts:123` (Path B payment to `/api/agent-wallet`, no `x-user-token`).
- What: `agent-execute` requires a signed-in caller (`:257`, 401 otherwise). The callers do not forward the `cookie` header, so every call returns 401. `callExecute` returns null and the chat falls back silently. `execute-service` reserves spend, gets HTTP 401, cancels, and reports "Service returned HTTP 401". `agent-execute` Path B posts `spend` without `userToken`, which `agent-wallet` rejects with 401; Path A (`service_url`) is never reached because no caller passes it.
- Impact: live search, flight, FX and paid agent services are dead in production; the nanopayment code is unreachable. Money is not at risk, but the feature looks configured and returns estimates.
- Fix: call the shared function in-process (export a `runService(service_id, query)`), or forward `cookie` and `x-user-token`. Delete the dead Path A, or wire it.
- Also: `host` for these fetches comes from the `Host` header. On Vercel the platform validates it; on Express (`server/index.ts`) it is attacker-chosen, so the call can be pointed at another host (Low).

## F8. Chat paywall accepts any `x-payment` value (Medium, verified)

- Where: `api/chat.ts:620-632`. If `SELLER_ADDRESS` is set, any non-empty `x-payment` header passes; the payment is never verified or settled. Fix: verify with the Gateway middleware (as Express does through `_paywall`) or remove the gate. Today it gives a false sense of monetisation; callers still need sign-in and the 30 per 10 min limit (`:582`).

## F9. `tx-track` lets anyone write into a wallet's history and the stats (Medium, verified)

- Where: `api/community.ts:752-840`; Express twin `server/index.ts:1646`.
- What: the route needs no session. With a real on-chain hash that involves `walletAddress`, the first reporter wins both `txcounted:<hash>` and `txw:<wallet>:<hash>` (SETNX). That reporter supplies `type`, `description` (300 chars), `counterparty` (stored unvalidated, any JSON value) and `walletType`. The record lands in the wallet's `activity:` list and in the global ledger and volume counters (`countTx`).
- Impact: (1) a third party can pre-empt the owner's own report for any public transaction and set misleading text (for example a phishing line) in the victim's activity feed; (2) volume and type statistics can be inflated or mislabelled with unrelated real transactions; (3) `counterparty` can be a large object (body limit is 4.5 MB), which gets pushed to Redis.
- Fix: require `caller` and `owns(caller, walletAddress)` for the history write; keep an anonymous path only for the counters, with fixed type names; clamp `counterparty` to an address string; derive the description from the chain when absent.

## F10. Admin login and token (Medium, verified)

- Where: `api/community.ts:281-318`, `api/_admin-token.ts`.
- What: (1) the failure counter is read, compared and incremented separately; the read is inside `try {...} catch {}`, so a Redis error disables the limit (fail open); (2) 5 tries per 15 minutes per `x-forwarded-for` value, and each failure resets the 15-minute expiry; (3) one shared password, no second factor; (4) the token is `{exp}` signed with a secret, with no id, no IP or UA binding, no revocation, 8 h lifetime; (5) when neither `ADMIN_SESSION_SECRET` nor `AUTH_SECRET` is set the secret is derived from the Circle API key, so a leak of that key lets anyone forge an admin token.
- Impact: slow online guessing is still possible from many IPs; a stolen token cannot be revoked; the admin area can move user-linked data and approve reward claims.
- Fix: fail closed when Redis errors; count by IP and globally; add a token id stored in Redis for logout and revocation; require `ADMIN_SESSION_SECRET` explicitly (refuse to start without it); consider a second factor or IP allow-list.

## F11. Referral reward farming on Vercel (Medium, verified)

- Where: `api/misc.ts:420-470` (`referral-use`, `referral-qualify`), `:545-580` (`rewards-claim`).
- What: a person with two NAN accounts joins their own code, then sends at least `REFERRAL_MIN_TX_USD` USDC from the second wallet to anything except itself (`to !== from`, `:476`). The cost is gas; the funds can go to the first wallet. There is no cap per referrer, no device or email check, and payout only waits for admin approval.
- Fix: require the qualifying transfer to go to a different NAN user or to a fee-bearing action; cap qualified referrals per referrer per month; add velocity and wallet-age rules; show the admin a "same IP or same funding source" flag.
- Smaller: the `ref:code:` mapping is written without `nx` (`:412`), so a vanity wallet with a colliding derived code can take over another referrer's code; read-modify-write of the referral entry (`:437-443`, `:482-488`) loses concurrent updates; `rewards:requested` is set from a value read before the work (guarded by a 10 s lock only).

## F12. Two backends with different security models (Medium, verified)

- `server/index.ts` (2,883 lines, Railway `railway.toml`) re-implements about 60 routes with in-memory maps saved to JSON files, and mounts only a few shared handlers (`auth`, `naira-ramp`, `proxim-onramp`, `proxim-customer`, `onramp-fee`) from `api/`. Differences found:
  - Admin: static `x-admin-secret` compared in constant time with no failure counter (`:265`) versus the Vercel signed token with a limiter.
  - Sessions: Bearer tokens in an in-memory map (`:171`) versus Redis hashes and a sealed cookie. `/api/otp` assigns a deterministic fake wallet (`deterministicAddress`, `:1011`) in production.
  - OTP verify uses the client-supplied `expiresAt` (`:405`, `Date.now() > (expiresAt ?? stored.expiresAt)`), so a caller can keep an expired code alive; tries are counted in memory only.
  - Body limit 5 MB on every route (`:63`).
  - Rewards logic (F1), no rate limit on most routes, `/api/chat` paywall via the Gateway middleware but no sign-in check.
  - Invoice claim limiter keys on `req.ip` (`:142`) with no `trust proxy` setting, so behind Railway all callers may share one bucket of 10 per hour (unverified, depends on Railway).
- Impact: any security fix on the Vercel side is missing on Railway, and state is lost on redeploy or split across instances.
- Fix: pick one runtime. If Railway must stay, mount the real `api/` handlers for everything and delete the duplicates; otherwise remove `railway.toml` and the Express routes from the production path.

## F13. Offramp daily allowance is checked, then incremented later (Medium, verified)

- Where: `api/_proxim-offramp.ts:316-318` (quote path), `:444-446` (create), `:580` (NGN day key); the increment happens after Proxim accepts the order.
- What: `usedToday` is read, compared, then the order is created, then the counter is updated. N parallel `create` calls with different idempotency keys all pass the check. Same pattern for the NGN daily cap.
- Impact: the per-day cap can be exceeded by the number of parallel requests, bounded by the per-user hourly limits and Proxim's own limits.
- Fix: reserve first with an atomic `INCRBYFLOAT` (or Lua), compare the result to the cap, roll back on failure.
- Note: the key is per wallet address, so two NAN accounts get two allowances.

## F14. Bridge amount rounding and unvalidated recipient (Medium, verified)

- Where: `api/agent-wallet.ts:800`, `:823-825`, `:855-870` (`bridge-burn`).
- What: `Math.floor(parseFloat(bridgeAmt) * 1e6)` loses one micro-unit for many values (for example `0.29` gives 289999). `recipientAddress` is not validated and is concatenated into a bytes32 (`recipient.replace('0x','')`), a malformed or 64-hex value produces a wrong mint recipient. `bridge-burn` takes `amountMicro`, `destDomain`, `recipientBytes32` straight from the body (including NaN, unknown domains or a zero recipient).
- Impact: dust loss on every affected amount; a user (or a compromised page) can create a burn to an unsupported domain or a bad recipient, which can strand funds. The PIN is the last gate.
- Fix: parse amounts as decimal strings to BigInt (6 decimals); validate recipient with the address regex and build the bytes32 server-side; restrict `destDomain` to the map; make `bridge-burn` re-derive the values from a server-stored approve step.
- Related precision notes: other handlers use JS `Number` for money (`Number(b.amountNgn)`, `parseFloat`). USDC at 6 decimals is fine up to about 9e9, but fee math should still be BigInt. Arc native gas is 18 decimals and ERC-20 USDC is 6: `_txverify.ts` uses `max(erc20, native)` for the amount, which is correct only if the native value is scaled to 6 decimals first (I did not find a bug, but the unit handling is easy to break; add a unit test).

## F15. Fee collection gaps (Medium, mostly verified)

- `api/_nan-fees.ts` `withMarkup`: on a 4xx that mentions "markup" the call is retried without the NAN fee under a new idempotency suffix (`_nm`). The payment goes through, only a console error and a daily counter record it. Alert on the counter.
- `api/_onramp-fee.ts`: `onrampFeeBlock` fails open on any error and when Redis is absent; the debt is only recorded when the browser reports the deposit, so a user who closes the tab owes nothing (documented). Dust under 10,000 micro never blocks.
- `api/_card-fee.ts`: a crash between `SET NX` and `DECRBY` (or `INCRBY`) loses or double-spends credit; `spendFee` can briefly drive credit negative and refuse parallel spends. `claimFee` and the onramp `claimPayment` check each other's used-key separately, so one transaction can be claimed by both under a race.
- `api/_txverify.ts`: `findRecentPaymentTo` proves arrival, not who paid; the RPC proxy token travels in the URL query; non-JSON RPC bodies throw and are mapped to `rpc_error`.
- Swap and bridge fees on browser wallets cannot be enforced server-side (docs already say so). For Circle UCW flows the fee comes from `swapFeeCfg()`, which is server-set, so a client cannot change it (verified).
- Fix: move fee debt to be created from the webhook or a chain scan, not from a browser report; wrap claim and credit changes in Lua so they are atomic.

## F16. `cron-recurring` never runs and could not pay if it did (Medium, verified)

- `vercel.json` has no `crons` key (searched), so nothing schedules `/api/cron-recurring` or `/api/push-scan`. `payments-data.ts` stores recurring tasks without a `userToken` field (`:271-300`), so the job marks every due task `needs_auth` (`cron-recurring.ts:96`). The file header says "If CRON_SECRET is not set we allow the request" but the code returns 503 (the code is right, the comment is stale).
- It also loops wallets serially, reads and rewrites the whole `rt:<wallet>` array (lost update against a user edit), and calls its own `/api/agent-wallet` over the public URL (`nanarc.xyz` fallback).
- Impact: users who set up recurring payments get nothing; push scans only happen through `scanSoon()`.
- Fix: add `crons` for both (and `CRON_SECRET`), or remove the feature. If kept: store only a task definition, create a challenge per due task in-process, and notify the user to approve.

## F17. Webhook replay and body handling (Medium to Low)

- Where: `api/_proxim-webhook.ts:84-125`.
- What: signature is verified over the body (good), but `x-proxim-attempt`, `x-proxim-replay` and `x-proxim-delivery` are unsigned headers. A captured valid body can be replayed with `x-proxim-attempt: 2` (skips the 5 minute check) and a fresh delivery id (skips `proxim:seen`). `docs/security-review.md` lists this as "low impact"; I agree, because `reconcile` re-reads Proxim, but `applyHeldPayoutEvent` sets order state from the event itself. Also `candidateIds` probes every id-like string in the payload with our API key.
- Body: the route is served through `api/misc.ts` with no `bodyParser` opt-out, so the platform has usually parsed the body already and the code falls back to re-serialised candidates (`bodyCandidates`, `:32-42`). If Proxim's serialisation differs from `JSON.stringify` (key order, spacing, unicode escapes), valid deliveries get 401 (unverified; test with a real delivery). Move the webhook to its own function file with `config = { api: { bodyParser: false } }`.
- Fix: derive the dedupe key from the signed envelope id only; apply the timestamp check regardless of headers; bound `candidateIds`.

## F18. `kit.swap` runs after the response (Medium, unverified)

- Where: `api/wallet.ts:441`. `void kit.swap(...)` keeps running after the handler sends the first challenge. On Vercel a function may be frozen once the response is sent, and an approve-then-swap flow needs a second `onChallenge`. Use `waitUntil`, or return the challenges through the stream route like `ucw-bridge-stream`. Test with a fresh SCA wallet that needs an allowance.
- `wallet.ts` also: `maxDuration: 300` (valid only on plans that allow it); `GET ?action=health` is unauthenticated and reveals the key env name and whether it is test or live (`:91-101`); `GET ?action=list` writes `session:<circleUserToken>` for 7 days, which gives that token a community identity keyed by the raw token in Redis; `create-transfer` and `create-contract-exec` have no per-user rate limit (Circle checks the token).

## F19. Client IP trust (Medium on Express, Low on Vercel)

- Many places take the first `x-forwarded-for` value: `_caller.ts clientIpOf`, `_auth-core.ts clientIp`, `misc.ts`, `community.ts`, `wallet.ts`, `_proxim-customer.ts:152`, `_proxim-offramp.ts`. Vercel overwrites the header, so that is fine. On Railway or any other proxy the first value is client-controlled: an attacker can rotate it to bypass every IP limiter (verify oracle, OTP, admin login, `pay-proof`). Use a platform-provided header (`x-real-ip`, `x-vercel-forwarded-for`) or the last trusted hop, and set `app.set('trust proxy', 1)` on Express.

## F20. Spending-guard ownership (Low/Medium, verified)

- `api/spending-guard.ts:348` sets `spendowner:<walletId>` with `nx`, first signed-in account wins, and does not check that the account owns that Circle wallet. Anyone who learns a `walletId` before its owner first uses the guard can lock the owner out (403) or make their limits meaningless. Bind ownership to `getCaller` plus a wallet check (Circle `listWallets` through the user token, or the stored `agentWallet` of the user).

## F21. OTP route details (`api/misc.ts:592-650`) (Low)

- On a Vercel preview deployment (`VERCEL_ENV` is `preview`) with no `SMTP_HOST`, the response includes the code (`:617`). If preview shares production Redis, any email can be verified there. Return the code only for `NODE_ENV === 'development'`.
- Wrong-guess count is incremented after the comparison (`:629-634`), so a burst of parallel guesses all compare against the same code before the first delete. Increment first, then compare.
- Without Redis the route uses the in-memory `fallbackOtpStore` (per instance, so it fails across cold starts). Return 503 instead.
- The OTP store key is lowercased but the stored session `email` is not (`:643`), so `User@x.com` and `user@x.com` become two community identities (tickets, notifications).
- Anyone can trigger up to 5 codes per hour to any address and 20 per hour per IP (email flooding, bounded).

## F22. Other findings

Low:
- `api/payments-data.ts:209`: when Redis is missing the wallet comes from a header with no session (everything returns empty or "storage_not_configured", so low risk). Invoice POST stores the whole body with `...body` (`:350`), unbounded per user, 180-day TTL: add a field allow-list, size cap and per-user count. `:193` sets `Access-Control-Allow-Origin: *` on the public invoice read and claim (intended; the limits are per IP 120 per 10 min and 10 per hour). Invoice ids from `rand()` are time plus 4 base-36 characters if the client does not supply one, which is guessable only with heavy enumeration.
- Recurring task `recipient` and `amount` are not validated (`payments-data.ts:281`).
- Rate-limit helper pattern `INCR` then `EXPIRE` (`_proxim-customer.ts:137`, `misc.ts:360`, `community.ts:384-397`, `wallet.ts`) can leave a counter with no TTL if the process dies between the two calls, which permanently blocks that key. Use `SET NX EX` first or a Lua script.
- `api/_proxim-offramp.ts` `quote`, `banks`, `verify` are unauthenticated; `verify` is an account-name lookup oracle limited to 40 per hour per IP (spoofable, F19).
- `api/_faucet.ts` has no default export and an in-memory cooldown; it is dead code (`misc.ts` header mentions a faucet route that does not exist).
- `api/misc.ts:344` and others read `ARC_RPC_URL`/`ARC_MAINNET_RPC_URL` while `_txverify.ts` and `_proxim-device.ts` read `RPC_URL_Arc` or the RPC proxy; different providers and failure modes for the same chain.
- `pay-proof` calls `scanSoon()` on every verified hit (rate limited 30 per minute per IP), an amplification of the push scan.
- Vercel CSP has no `script-src` (documented as not fixed).
- `escrow/issue` read-modify-write on the case can lose a statement under concurrency; statement photos are stored after a prefix check only.

Info:
- `agent-wallet.ts` `limits-set` and similar handlers use the Circle user token as the only proof of identity, with no NAN session, as documented. A leaked token (60 minute lifetime) works until it expires.
- `function` configuration: `api/misc.ts` (hosts Proxim customer, offramp, onramp, webhook, referral, OTP) and `api/agent-execute.ts` have no `maxDuration` or memory entry in `vercel.json`, so they use the project default. Proxim calls time out at 20 s (`_proxim.ts:155`) and `createAccountWithdrawal` can retry, so give `misc.ts` an explicit 60 s.
- Cold start: `fallbackOtpStore` (misc), the faucet cooldown, Express claim limiter and all Express maps are per instance.

---

## Money correctness notes

- USDC amounts are handled as JS numbers with 6-decimal formatting in Proxim calls (`Number(rawAmt)` to `amountUsdc`). Safe for expected sizes but do all fee and cap math in micro-units (BigInt) to avoid `0.1 + 0.2` effects. The worst verified case is F14.
- Arc native balance is 18 decimals and ERC-20 USDC 6. `_txverify.ts` handles both; keep a unit test for the native path.
- Idempotency: Proxim POSTs on `MONEY_MOVING` paths carry an `Idempotency-Key` derived from the client attempt id (`ngn_nan_<user>_<attempt>`), and `createAccountWithdrawal` holds a 24 h attempt lock that is released on 4xx and kept on timeouts. Good. Card and onramp fee claims use per-tx NX keys (see F15 for the crash windows). Agent-wallet Circle calls use `randomUUID()` for the idempotency key, so a client retry creates a second challenge (the PIN step prevents double spend).
- `autoConvert` and `markupBps` for payouts: `autoConvert` is client-controlled (`_proxim-customer.ts:1118`); markup comes from `_nan-fees.ts` (server). A client cannot change the fee amount in the Proxim routes (verified).

## Differences between `server/index.ts` and `api/`

See F12. Additional drift: Express keeps its own `requireAdmin`, OTP, sessions, tickets, referrals, rewards, tx-track, notifications, recurring tasks and invoices; Vercel keeps them in Redis. Shared files imported by Express (`_proxim-*`, `_txverify`, `_fee-config`, `_onramp-fee`, `_auth`, `_caller`) behave the same on both, but they depend on Redis, so Express without Redis returns 503 for them. Dead or unmounted code: `api/_faucet.ts`, `api/cron-recurring.ts` (not scheduled), the Path A branch of `agent-execute.ts`, `kycNeeded`/`loadKyc`.

## Test coverage gaps (tests/ has 40 files, about 260 tests per the earlier audit)

Covered: auth core and handler, access control (a single file touching admin, referral, spending-guard, payments-data, misc, community, agent-execute), Proxim modules, fees (card, onramp, nan-fees, fee-config), escrow, KYC helper, ramp limits.

Not covered (searched `tests/` by name):
- `api/agent-wallet.ts` (no test at all: send, spend, bridge, marketplace, `isPublicHttps`).
- `api/wallet.ts` (all Circle UCW actions, rate limits, session write).
- `api/cron-recurring.ts`.
- `api/_txverify.ts` (native versus ERC-20 units, log parsing).
- `api/_proxim-webhook.ts` replay and stale-timestamp rules (only indirect through three Proxim test files).
- `api/spending-guard.ts` concurrency and the ledger rewrite (F6) beyond one access-control test.
- `api/community.ts` routes: admin login limiter, `tx-track`, escrow issue, admin gate for each `admin/*` route.
- `server/index.ts`: nothing (rewards, OTP, tickets, admin router).
- Rate-limit behaviour versus client polling (F2). A test that simulates 10 minutes of 2 s polling against `allow('ip:...', 240, 600)` would have caught it.
- Race tests for the offramp daily cap and the rewards claim.

## Ranked top 10

1. F1 Express rewards: unlimited referral inflation and racy payout (Critical if live).
2. F3 Agent spending limits not enforced on real send paths (High).
3. F2 240 per 10 min IP limit vs 2 s `changes` polling, locking users out of payouts (High).
4. F5 KYC not enforced by NAN; `kycNeeded` and `loadKyc` unused (High).
5. F4 Unauthenticated CLI spawns and weak SSRF filter in `agent-wallet` (High).
6. F6 Non-atomic spending-ledger rewrite (High).
7. F12 Second backend (Express) with weaker auth and in-memory state (Medium).
8. F9 Anonymous `tx-track` poisoning of histories and stats (Medium).
9. F10 Admin login limiter fails open; shared password; unrevocable token (Medium).
10. F7 and F16 together: internal fetches without session and an unscheduled cron leave AI services and recurring payments non-functional (Medium).
